"""Hesaplar, oturumlar ve roller — panelin kapısı.

NEDEN. Panel bugüne kadar TEK paylaşılan bir parolayla korunuyordu ve o
parola URL'de taşınıyordu (`?jeton=...`). Tailscale'in dar ağında bu
yetiyordu; internete açılan bir makinede yetmiyor. İki ayrı sorun var ve
ikisi de burada çözülüyor:

  1. KİM olduğu bilinmiyordu. Günlükte yalnız IP vardı; 7 Ekim'de
     "makine kendi kendine suladı" denildiğinde komutu kimin verdiği
     ancak IP'den tahmin edilebildi.
  2. NE YAPABİLECEĞİ ayrılmıyordu. Paneli açan herkes pompayı açabiliyor
     ve ekseni sürebiliyordu.

ROLLER
------
  izleyici  — bakar. Ölçüm, kamera, bitki kartları, geçmiş.
  operator  — makineyi sürer. PLC, pompa, servo, diziler.
  yonetici  — operatörün yaptıklarına ek olarak hesapları yönetir.

DURDURMA HERKESTE. `dur` ve `acil` bilerek izleyiciye de açık: tehlikeli
bir şey gören kişi makineyi durdurabilmeli. Durdurmayı yetkiye bağlamak
güvenliği artırmıyor, azaltıyor. Mandalı TEMİZLEMEK (`acil_temizle`)
operatöre ait — o, "tehlike geçti" demek.

PAROLA SAKLANMIYOR, ÖZETİ SAKLANIYOR. `hashlib.scrypt` kullanılıyor:
standart kütüphanede var, yeni bağımlılık gerekmiyor ve bellek-zor bir
türetme olduğu için kaba kuvvete pahalı. Her hesabın kendi tuzu var.

JETON ÇEREZDE, URL'DE DEĞİL. URL'deki jeton tarayıcı geçmişine, sunucu
günlüğüne ve paylaşılan her ekran görüntüsüne yazılıyordu — nitekim
yazdı. Çerez HttpOnly: sayfadaki betikler okuyamıyor, yani bir XSS açığı
oturumu çalamıyor.

OTURUMLAR TABLODA, İMZALI ÇEREZDE DEĞİL. Tabloda durunca bir oturum
ANINDA iptal edilebiliyor; imzalı çerezde süresi dolana kadar geçerli
kalırdı. Çalınmış bir oturumu kapatabilmek, kapatamamaktan iyi.
"""
from __future__ import annotations

import hashlib
import logging
import os
import re
import secrets
import time
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response

import depo

logger = logging.getLogger(__name__)

#: Çerez adı. Alan adına bağlı değil; aynı Pi'de başka bir şey çalışırsa
#: çakışmasın diye öneki var.
CEREZ_ADI = "filiz_oturum"

#: Oturum ömrü. 30 gün: panel günlük kullanılan bir araç ve her açılışta
#: parola sormak kimsenin güvenliğini artırmıyor, yalnız parolayı
#: tarayıcıya kaydettiriyor. Çalınma riskine karşı koruma, oturumu iptal
#: edebilmek (bkz. dosya başı).
OTURUM_OMRU_SN = 30 * 24 * 3600.0

#: Art arda başarısız giriş sınırı ve ceza süresi. Kaba kuvvet denemesi
#: internete açık bir makinede saatler içinde başlıyor.
AZAMI_DENEME = 5
CEZA_SN = 300.0

ROLLER = ("izleyici", "operator", "yonetici")

#: Rol sırası: büyük olan küçüğün yapabildiğini de yapar.
_DUZEY = {"izleyici": 1, "operator": 2, "yonetici": 3}

# scrypt parametreleri. n=2**14 Pi 5'te ~50 ms sürüyor: kullanıcı fark
# etmiyor, saldırgan için pahalı. Değerler ÖZETLE BİRLİKTE saklanıyor
# (aşağıdaki biçim) ki ileride artırıldığında eski özetler doğrulanmaya
# devam etsin.
_N, _R, _P, _UZUNLUK = 2 ** 14, 8, 1, 32

_eposta_deseni = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

#: Başarısız denemeler: e-posta -> (sayı, son deneme). Bellekte; sunucu
#: yeniden başlayınca sıfırlanıyor ve bu kabul edilebilir — kalıcı olsaydı
#: bir saldırgan hesabı kilitli tutmak için bilerek yanlış deneyebilirdi.
_denemeler: dict[str, tuple[int, float]] = {}


class KimlikHatasi(Exception):
    """Girdi hatası — kullanıcıya gösterilebilir."""


# --- tablolar ---------------------------------------------------------

def hazirla() -> None:
    """Tabloları kurar. `depo.baglan()` ile AYNI dosyayı kullanıyor:
    ikinci bir veritabanı, ikinci bir yedekleme derdi demekti."""
    b = depo.baglan()
    with depo.kilit():
        b.execute("""
            CREATE TABLE IF NOT EXISTS kullanici (
                id        INTEGER PRIMARY KEY,
                eposta    TEXT NOT NULL UNIQUE,
                ozet      TEXT NOT NULL,
                rol       TEXT NOT NULL,
                aktif     INTEGER NOT NULL DEFAULT 1,
                olusturma REAL NOT NULL,
                son_giris REAL
            )""")
        b.execute("""
            CREATE TABLE IF NOT EXISTS oturum (
                jeton_ozeti TEXT PRIMARY KEY,
                kullanici   INTEGER NOT NULL,
                olusturma   REAL NOT NULL,
                son_kullanim REAL NOT NULL,
                adres       TEXT
            )""")
        b.execute("CREATE INDEX IF NOT EXISTS oturum_kullanici "
                  "ON oturum(kullanici)")
        b.commit()


# --- parola -----------------------------------------------------------

def _ozetle(parola: str, tuz: bytes) -> str:
    ham = hashlib.scrypt(parola.encode("utf-8"), salt=tuz,
                         n=_N, r=_R, p=_P, dklen=_UZUNLUK)
    return f"scrypt${_N}${_R}${_P}${tuz.hex()}${ham.hex()}"


def _dogrula(parola: str, ozet: str) -> bool:
    """Saklanan özetle karşılaştırır. Parametreler özetin İÇİNDEN
    okunuyor: ileride `_N` artırılırsa eski hesaplar bozulmasın."""
    try:
        tur, n, r, p, tuz_hex, ham_hex = ozet.split("$")
        if tur != "scrypt":
            return False
        yeni = hashlib.scrypt(parola.encode("utf-8"), salt=bytes.fromhex(tuz_hex),
                              n=int(n), r=int(r), p=int(p),
                              dklen=len(ham_hex) // 2)
    except (ValueError, TypeError):
        return False
    return secrets.compare_digest(yeni.hex(), ham_hex)


def parola_denetle(parola: str) -> None:
    """En az 12 karakter. Karmaşıklık kuralı YOK ve bu bilerek: büyük
    harf/rakam/işaret zorunluluğu insanları `Parola1!` gibi tahmin
    edilebilir kalıplara itiyor. Uzunluk daha çok koruyor."""
    if len(parola or "") < 12:
        raise KimlikHatasi("Parola en az 12 karakter olmalı")


# --- hesaplar ---------------------------------------------------------

def _eposta_duzelt(eposta: str) -> str:
    e = (eposta or "").strip().lower()
    if not _eposta_deseni.match(e):
        raise KimlikHatasi("Geçerli bir e-posta adresi girin")
    return e


def kullanici_ekle(eposta: str, parola: str, rol: str = "izleyici") -> dict[str, Any]:
    e = _eposta_duzelt(eposta)
    if rol not in ROLLER:
        raise KimlikHatasi(f"Rol şunlardan biri olmalı: {', '.join(ROLLER)}")
    parola_denetle(parola)
    hazirla()
    b = depo.baglan()
    with depo.kilit():
        if b.execute("SELECT 1 FROM kullanici WHERE eposta=?", (e,)).fetchone():
            raise KimlikHatasi("Bu e-posta zaten kayıtlı")
        b.execute("INSERT INTO kullanici (eposta, ozet, rol, olusturma) "
                  "VALUES (?,?,?,?)",
                  (e, _ozetle(parola, secrets.token_bytes(16)), rol, time.time()))
        b.commit()
    logger.info("Kullanıcı eklendi: %s (%s)", e, rol)
    return {"eposta": e, "rol": rol}


def parola_degistir(eposta: str, yeni: str) -> None:
    e = _eposta_duzelt(eposta)
    parola_denetle(yeni)
    hazirla()
    b = depo.baglan()
    with depo.kilit():
        imlec = b.execute("UPDATE kullanici SET ozet=? WHERE eposta=?",
                          (_ozetle(yeni, secrets.token_bytes(16)), e))
        if not imlec.rowcount:
            raise KimlikHatasi("Kullanıcı bulunamadı")
        # PAROLA DEĞİŞİNCE OTURUMLAR DÜŞÜYOR. Parolayı değiştirmenin en
        # sık sebebi "başkası biliyor olabilir"; eski oturumlar açık
        # kalırsa değiştirmenin bir anlamı kalmaz.
        b.execute("DELETE FROM oturum WHERE kullanici="
                  "(SELECT id FROM kullanici WHERE eposta=?)", (e,))
        b.commit()
    logger.info("Parola değişti: %s (oturumları kapatıldı)", e)


def rol_degistir(eposta: str, rol: str) -> None:
    if rol not in ROLLER:
        raise KimlikHatasi(f"Rol şunlardan biri olmalı: {', '.join(ROLLER)}")
    e = _eposta_duzelt(eposta)
    hazirla()
    b = depo.baglan()
    with depo.kilit():
        if not b.execute("UPDATE kullanici SET rol=? WHERE eposta=?",
                         (rol, e)).rowcount:
            raise KimlikHatasi("Kullanıcı bulunamadı")
        b.commit()
    logger.info("Rol değişti: %s -> %s", e, rol)


def aktiflik_degistir(eposta: str, aktif: bool) -> None:
    e = _eposta_duzelt(eposta)
    hazirla()
    b = depo.baglan()
    with depo.kilit():
        if not b.execute("UPDATE kullanici SET aktif=? WHERE eposta=?",
                         (1 if aktif else 0, e)).rowcount:
            raise KimlikHatasi("Kullanıcı bulunamadı")
        if not aktif:
            b.execute("DELETE FROM oturum WHERE kullanici="
                      "(SELECT id FROM kullanici WHERE eposta=?)", (e,))
        b.commit()
    logger.info("Hesap %s: %s", "açıldı" if aktif else "kapatıldı", e)


def kullanicilar() -> list[dict[str, Any]]:
    hazirla()
    b = depo.baglan()
    return [{"eposta": s["eposta"], "rol": s["rol"], "aktif": bool(s["aktif"]),
             "olusturma": s["olusturma"], "son_giris": s["son_giris"]}
            for s in b.execute("SELECT eposta, rol, aktif, olusturma, son_giris "
                               "FROM kullanici ORDER BY eposta")]


def hesap_var_mi() -> bool:
    """Hiç hesap yoksa panel eski jetonla açılmaya devam ediyor —
    kurulumu yarıda kalmış bir makineyi kilitlememek için."""
    hazirla()
    return bool(depo.baglan().execute("SELECT 1 FROM kullanici LIMIT 1").fetchone())


# --- oturum -----------------------------------------------------------

def _jeton_ozeti(jeton: str) -> str:
    return hashlib.sha256(jeton.encode("utf-8")).hexdigest()


def giris(eposta: str, parola: str, adres: str = "") -> str:
    """-> oturum jetonu. Hata hâlinde `KimlikHatasi`.

    HANGİSİNİN YANLIŞ OLDUĞU SÖYLENMİYOR. "E-posta bulunamadı" demek,
    hangi adreslerin kayıtlı olduğunu saldırgana tek tek saydırmak olurdu.
    """
    e = (eposta or "").strip().lower()
    sayi, son = _denemeler.get(e, (0, 0.0))
    if sayi >= AZAMI_DENEME and (time.time() - son) < CEZA_SN:
        kalan = int(CEZA_SN - (time.time() - son))
        raise KimlikHatasi(f"Çok fazla deneme — {kalan} sn sonra tekrar deneyin")

    hazirla()
    b = depo.baglan()
    satir = b.execute("SELECT id, ozet, rol, aktif FROM kullanici WHERE eposta=?",
                      (e,)).fetchone()
    # Kullanıcı yoksa da scrypt çalıştırılıyor: var olan ve olmayan hesap
    # aynı sürede yanıt versin, cevap süresinden hesap varlığı anlaşılmasın.
    gecerli = bool(satir) and bool(satir["aktif"]) and _dogrula(parola or "", satir["ozet"])
    if not satir:
        _ozetle(parola or "", b"zaman-esitleme")

    if not gecerli:
        _denemeler[e] = (sayi + 1, time.time())
        logger.warning("Başarısız giriş: %s (%s)", e or "(boş)", adres or "?")
        raise KimlikHatasi("E-posta ya da parola hatalı")

    _denemeler.pop(e, None)
    jeton = secrets.token_urlsafe(32)
    simdi = time.time()
    with depo.kilit():
        b.execute("INSERT INTO oturum (jeton_ozeti, kullanici, olusturma, "
                  "son_kullanim, adres) VALUES (?,?,?,?,?)",
                  (_jeton_ozeti(jeton), satir["id"], simdi, simdi, adres[:60]))
        b.execute("UPDATE kullanici SET son_giris=? WHERE id=?", (simdi, satir["id"]))
        b.commit()
    logger.info("Giriş: %s (%s) — %s", e, satir["rol"], adres or "?")
    return jeton


def oturum_coz(jeton: str) -> dict[str, Any] | None:
    """Jetondan kullanıcıyı bulur. Süresi dolmuşsa siler ve None döner."""
    if not jeton:
        return None
    b = depo.baglan()
    try:
        satir = b.execute(
            "SELECT o.jeton_ozeti, o.olusturma, k.eposta, k.rol, k.aktif "
            "FROM oturum o JOIN kullanici k ON k.id = o.kullanici "
            "WHERE o.jeton_ozeti=?", (_jeton_ozeti(jeton),)).fetchone()
    except Exception:                                    # noqa: BLE001
        logger.exception("Oturum okunamadı")
        return None
    if not satir:
        return None
    if not satir["aktif"] or (time.time() - satir["olusturma"]) > OTURUM_OMRU_SN:
        oturum_kapat(jeton)
        return None
    return {"eposta": satir["eposta"], "rol": satir["rol"]}


def oturum_kapat(jeton: str) -> None:
    if not jeton:
        return
    b = depo.baglan()
    with depo.kilit():
        b.execute("DELETE FROM oturum WHERE jeton_ozeti=?", (_jeton_ozeti(jeton),))
        b.commit()


def yetkili_mi(kullanici: dict[str, Any] | None, en_az: str) -> bool:
    """Kullanıcının rolü `en_az` düzeyine yetiyor mu."""
    if not kullanici:
        return False
    return _DUZEY.get(str(kullanici.get("rol")), 0) >= _DUZEY.get(en_az, 99)


# --- komut rolleri ----------------------------------------------------

#: İZLEYİCİNİN DE ÇAĞIRABİLECEĞİ komutlar. Liste "neyin serbest olduğu"
#: üzerinden yazıldı, "neyin yasak olduğu" üzerinden değil: yeni bir komut
#: eklendiğinde varsayılan olarak KISITLI olsun, unutulduğunda açık
#: kalmasın.
IZLEYICI_KOMUTLARI = {
    # Durdurma herkeste — bkz. dosya başı.
    "dur", "acil",
    # Salt okuma.
    "bolge_listele", "uc_listele",
    "kamera_cihazlar", "kamera_denetimleri", "kamera_kipleri",
    # Hareket üretmiyor: kare çözümlemesi ve ön denetim.
    "nokta_denetle", "leke_bul",
    # Geçmiş bir uyarının kaydını silmek hiçbir şeyi serbest bırakmıyor —
    # `acil_temizle`den farkı bu, o mandalı açıp hareketi yeniden mümkün
    # kılıyor. Bildirimi kapatmayı yetkiye bağlamak, ekranda duran uyarıyı
    # görüp kapatamayan bir izleyici bırakırdı.
    "dizi_hata_temizle",
}


def komut_rolu(ad: str) -> str:
    """Bir ajan komutu için gereken en az rol."""
    return "izleyici" if ad in IZLEYICI_KOMUTLARI else "operator"


# --- CLI --------------------------------------------------------------

def _cli() -> int:
    """Hesap yönetimi Pi'de kabuktan yapılıyor.

    AÇIK BİR "İLK HESABI OLUŞTUR" UCU YOK ve bilerek: internete bakan bir
    sunucuda öyle bir uç, hesap listesi boşken makinenin tamamını ilk
    bulana verir. İlk hesap makinenin başında açılıyor.
    """
    import argparse
    import getpass

    ayristirici = argparse.ArgumentParser(
        prog="kimlik.py", description="Panel hesaplarını yönet")
    alt = ayristirici.add_subparsers(dest="islem", required=True)

    e = alt.add_parser("ekle", help="yeni hesap")
    e.add_argument("eposta")
    e.add_argument("--rol", default="izleyici", choices=ROLLER)

    p = alt.add_parser("parola", help="parola değiştir")
    p.add_argument("eposta")

    r = alt.add_parser("rol", help="rol değiştir")
    r.add_argument("eposta")
    r.add_argument("rol", choices=ROLLER)

    k = alt.add_parser("kapat", help="hesabı kapat (oturumları düşer)")
    k.add_argument("eposta")
    a = alt.add_parser("ac", help="hesabı yeniden aç")
    a.add_argument("eposta")

    alt.add_parser("liste", help="hesapları listele")

    arg = ayristirici.parse_args()
    try:
        if arg.islem == "liste":
            for u in kullanicilar():
                son = (time.strftime("%d.%m.%Y %H:%M", time.localtime(u["son_giris"]))
                       if u["son_giris"] else "hiç")
                print(f"{u['eposta']:<34} {u['rol']:<10} "
                      f"{'aktif' if u['aktif'] else 'KAPALI':<7} son giriş: {son}")
            if not kullanicilar():
                print("(hiç hesap yok — panel hâlâ eski jetonla açılıyor)")
            return 0

        if arg.islem in ("ekle", "parola"):
            birinci = getpass.getpass("Parola (en az 12 karakter): ")
            if birinci != getpass.getpass("Parola (tekrar): "):
                print("Parolalar eşleşmedi."); return 1
            if arg.islem == "ekle":
                u = kullanici_ekle(arg.eposta, birinci, arg.rol)
                print(f"Eklendi: {u['eposta']} ({u['rol']})")
            else:
                parola_degistir(arg.eposta, birinci)
                print("Parola değişti, açık oturumlar kapatıldı.")
            return 0

        if arg.islem == "rol":
            rol_degistir(arg.eposta, arg.rol); print("Rol güncellendi."); return 0
        if arg.islem in ("kapat", "ac"):
            aktiflik_degistir(arg.eposta, arg.islem == "ac")
            print("Hesap " + ("açıldı." if arg.islem == "ac" else "kapatıldı."))
            return 0
    except KimlikHatasi as hata:
        print(f"Hata: {hata}")
        return 1
    return 0


if __name__ == "__main__":
    import sys
    # Ortam dosyası systemd'den geliyor; kabuktan çalışırken VERI_YOLU
    # ayarlı değilse tablo YANLIŞ veritabanına açılır ve hesap "kayboldu"
    # diye aranır. Sessizce yanlış dosyaya yazmaktansa uyarıyoruz.
    if not os.environ.get("VERI_YOLU"):
        print("UYARI: VERI_YOLU ayarlı değil — hesaplar proje klasöründeki "
              "farmbot.db'ye yazılır.\n"
              "       Doğrusu:  set -a; . sunucu/ortam; set +a\n", flush=True)
    sys.exit(_cli())


# --- HTTP uçları ------------------------------------------------------

def istek_adresi(istek: "Request") -> str:
    """İsteği gerçekten yapan adres.

    CLOUDFLARE TÜNELİNİN ARKASINDA `istek.client` CLOUDFLARE'İ GÖSTERİR —
    daha doğrusu localhost'u, çünkü `cloudflared` sunucuya 127.0.0.1
    üzerinden bağlanıyor. Giriş günlüğüne onu yazmak, "kim yaptı"
    sorusunun cevabını tek bir sabit değere indirger ve denetim kaydını
    işe yaramaz hâle getirir.

    `CF-Connecting-IP` YALNIZ TÜNEL AÇIKKEN okunuyor (`CF_TUNEL=1`).
    Başlık istemciden gelir ve doğrudan erişilebilen bir sunucuda
    uydurulabilir; tünelin arkasındaysa uygulamaya yalnız `cloudflared`
    ulaşabildiği için güvenilir. Bayrak olmadan okumak, kendi denetim
    kaydımızı saldırgana yazdırmak olurdu.
    """
    if os.environ.get("CF_TUNEL") == "1":
        basliktan = (istek.headers.get("cf-connecting-ip") or "").strip()
        if basliktan:
            return basliktan[:60]
    return istek.client.host if istek.client else ""


def _cerez_guvenli() -> bool:
    """`Secure` bayrağı. HTTPS olmadan açılırsa tarayıcı çerezi hiç
    göndermez ve panel açılmaz; o yüzden ortamdan geliyor. İnternete
    çıkarken `KIMLIK_GUVENLI_CEREZ=1` ZORUNLU."""
    return os.environ.get("KIMLIK_GUVENLI_CEREZ") == "1"


def yonlendirici_kur():
    """`main.py` tek satırla bağlıyor."""
    yon = APIRouter()

    def _ben(istek: Request) -> dict[str, Any] | None:
        return oturum_coz(istek.cookies.get(CEREZ_ADI, ""))

    def _yonetici(istek: Request) -> dict[str, Any]:
        kul = _ben(istek)
        if not yetkili_mi(kul, "yonetici"):
            raise HTTPException(403, "Hesap yönetimi için yönetici yetkisi gerekiyor")
        return kul                                   # type: ignore[return-value]

    @yon.post("/api/kimlik/giris")
    async def giris_ucu(govde: dict[str, Any], istek: Request, yanit: Response):
        try:
            jeton = giris(str(govde.get("eposta", "")),
                          str(govde.get("parola", "")),
                          istek_adresi(istek))
        except KimlikHatasi as hata:
            # 401 ve TEK tip mesaj: hangi alanın yanlış olduğu söylenmiyor.
            raise HTTPException(401, str(hata))
        yanit.set_cookie(CEREZ_ADI, jeton, max_age=int(OTURUM_OMRU_SN),
                         httponly=True, samesite="lax", secure=_cerez_guvenli(),
                         path="/")
        return {"ok": True, "kullanici": oturum_coz(jeton)}

    @yon.post("/api/kimlik/cikis")
    async def cikis_ucu(istek: Request, yanit: Response):
        oturum_kapat(istek.cookies.get(CEREZ_ADI, ""))
        yanit.delete_cookie(CEREZ_ADI, path="/")
        return {"ok": True}

    @yon.get("/api/kimlik/ben")
    async def ben_ucu(istek: Request):
        """Panel açılışta bunu soruyor: giriş kutusu mu, bahçe mi.
        `hesap_var_mi` de dönüyor — hiç hesap yokken panel eski jetonla
        çalışmaya devam ediyor ve giriş kutusu gösterilmiyor."""
        return {"kullanici": _ben(istek), "hesap_var": hesap_var_mi()}

    @yon.get("/api/kimlik/kullanicilar")
    async def liste_ucu(istek: Request):
        _yonetici(istek)
        return {"kullanicilar": kullanicilar()}

    @yon.post("/api/kimlik/kullanicilar")
    async def kaydet_ucu(govde: dict[str, Any], istek: Request):
        """Hesap ekle / rol değiştir / parola sıfırla / aç-kapat.

        İLK HESAP BURADAN AÇILAMAZ: uç yönetici istiyor ve hiç hesap
        yokken kimse yönetici olamıyor. İlk hesap makinenin başında
        `python3 kimlik.py ekle` ile açılıyor — internete bakan bir
        sunucuda açık bir kurulum ucu, makineyi ilk bulana verir.
        """
        yonetici = _yonetici(istek)
        islem = str(govde.get("islem", ""))
        eposta = str(govde.get("eposta", ""))
        try:
            if islem == "ekle":
                return kullanici_ekle(eposta, str(govde.get("parola", "")),
                                      str(govde.get("rol", "izleyici")))
            if islem == "parola":
                parola_degistir(eposta, str(govde.get("parola", "")))
            elif islem == "rol":
                # KENDİ YETKİNİ DÜŞÜREMİYORSUN. Tek yöneticinin kendini
                # izleyiciye çevirmesi, hesap yönetimini kimsenin
                # yapamadığı bir makine bırakırdı.
                if eposta.strip().lower() == yonetici["eposta"]:
                    raise KimlikHatasi("Kendi rolünüzü değiştiremezsiniz")
                rol_degistir(eposta, str(govde.get("rol", "")))
            elif islem in ("kapat", "ac"):
                if eposta.strip().lower() == yonetici["eposta"] and islem == "kapat":
                    raise KimlikHatasi("Kendi hesabınızı kapatamazsınız")
                aktiflik_degistir(eposta, islem == "ac")
            else:
                raise KimlikHatasi(f"Bilinmeyen işlem: {islem}")
        except KimlikHatasi as hata:
            raise HTTPException(400, str(hata))
        return {"ok": True}

    return yon
