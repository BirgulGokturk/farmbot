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
import threading
import time
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response

import depo
import posta

logger = logging.getLogger(__name__)

#: Çerez adı. Alan adına bağlı değil; aynı Pi'de başka bir şey çalışırsa
#: çakışmasın diye öneki var.
CEREZ_ADI = "filiz_oturum"

#: Oturum ömrü. 30 gün: panel günlük kullanılan bir araç ve her açılışta
#: parola sormak kimsenin güvenliğini artırmıyor, yalnız parolayı
#: tarayıcıya kaydettiriyor. Çalınma riskine karşı koruma, oturumu iptal
#: edebilmek (bkz. dosya başı).
OTURUM_OMRU_SN = 30 * 24 * 3600.0

#: "Beni hatırla" işaretlenmemişse: çerez tarayıcı kapanınca siliniyor, bu
#: kadar kullanılmayınca da sunucuda kapanıyor. Tarayıcılar "kaldığım yerden
#: devam et" ile oturum çerezini geri getirebiliyor; süre yalnız çereze
#: bırakılsaydı ortak bilgisayarda oturum açık kalırdı.
KISA_BOSTA_SN = 12 * 3600.0
#: `son_kullanim` her istekte değil bu aralıkla yazılıyor: panel saniyede
#: birkaç istek atıyor, hepsinde SD karta yazmak kartı yorardı.
SON_KULLANIM_ARALIGI_SN = 300.0

#: Sıfırlama bağlantısının ömrü. Posta gecikebiliyor, ama kutuda unutulan
#: bir bağlantı da günlerce geçerli kalmamalı.
SIFIRLAMA_OMRU_SN = 30 * 60.0

#: Bağlantıdaki adres. İSTEĞİN `Host` BAŞLIĞINDAN ALINMIYOR: saldırgan
#: başlığı değiştirip kurbana kendi sitesini gösteren gerçek bir posta
#: yollatabilirdi.
PANEL_ADRESI = os.environ.get("PANEL_ADRESI", "https://panel.filizrobot.com").rstrip("/")

#: Art arda başarısız giriş sınırı ve ceza süresi. Kaba kuvvet denemesi
#: internete açık bir makinede saatler içinde başlıyor.
AZAMI_DENEME = 5
CEZA_SN = 300.0
AZAMI_PAROLA = 256

ROLLER = ("izleyici", "operator", "yonetici")

#: Rol sırası: büyük olan küçüğün yapabildiğini de yapar.
_DUZEY = {"izleyici": 1, "operator": 2, "yonetici": 3}

# scrypt parametreleri. n=2**14 Pi 5'te ~50 ms sürüyor: kullanıcı fark
# etmiyor, saldırgan için pahalı. Değerler ÖZETLE BİRLİKTE saklanıyor
# (aşağıdaki biçim) ki ileride artırıldığında eski özetler doğrulanmaya
# devam etsin.
_N, _R, _P, _UZUNLUK = 2 ** 14, 8, 1, 32

_eposta_deseni = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

#: Sınır sayaçları: anahtar -> son olayların zamanları. Bellekte; sunucu
#: yeniden başlayınca sıfırlanıyor ve bu kabul edilebilir — kalıcı olsaydı
#: bir saldırgan hesabı kilitli tutmak için bilerek yanlış deneyebilirdi.
_sayaclar: dict[str, list[float]] = {}
_sayac_kilidi = threading.Lock()


def _sayac(anahtar: str, pencere: float) -> list[float]:
    simdi = time.time()
    return [t for t in _sayaclar.get(anahtar, ()) if simdi - t < pencere]


def _say(anahtar: str) -> None:
    with _sayac_kilidi:
        if len(_sayaclar) > 5000:            # uydurma adreslerle bellek dolmasın
            simdi = time.time()
            for k in [k for k, v in _sayaclar.items() if simdi - v[-1] > 3600]:
                del _sayaclar[k]
        _sayaclar.setdefault(anahtar, []).append(time.time())
        del _sayaclar[anahtar][:-60]


def _giris_siniri(e: str, adres: str) -> None:
    """HESAP + ADRES birlikte sayılıyor. Yalnız hesap sayılsaydı, e-postayı
    bilen biri beşer yanlış denemeyle sahibini sürekli dışarıda tutabilirdi.
    Dağıtık denemeye karşı ayrıca adres ve hesap başına geniş sınırlar var."""
    for anahtar, azami in ((f"g:{e}|{adres}", AZAMI_DENEME),
                           (f"ga:{adres}", 30), (f"ge:{e}", 50)):
        olaylar = _sayac(anahtar, CEZA_SN)
        if len(olaylar) >= azami:
            kalan = int(CEZA_SN - (time.time() - olaylar[-azami])) + 1
            raise CokDeneme(f"Çok fazla deneme — {kalan} sn sonra tekrar deneyin")


def _giris_hatasi(e: str, adres: str) -> None:
    for anahtar in (f"g:{e}|{adres}", f"ga:{adres}", f"ge:{e}"):
        _say(anahtar)


class KimlikHatasi(Exception):
    """Girdi hatası — kullanıcıya gösterilebilir."""


class CokDeneme(KimlikHatasi):
    """Sınır aşıldı."""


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
        b.execute("""
            CREATE TABLE IF NOT EXISTS sifirlama (
                jeton_ozeti TEXT PRIMARY KEY,
                kullanici   INTEGER NOT NULL,
                olusturma   REAL NOT NULL
            )""")
        # Sürüm geçişi. Var olan oturumlar 30 günlük açılmıştı: kalici=1.
        for tablo, sutun, tur in (("oturum", "kalici", "INTEGER NOT NULL DEFAULT 1"),
                                  ("oturum", "cihaz", "TEXT"),
                                  ("kullanici", "kurtarma", "TEXT")):
            if sutun not in {x[1] for x in b.execute(f"PRAGMA table_info({tablo})")}:
                b.execute(f"ALTER TABLE {tablo} ADD COLUMN {sutun} {tur}")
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


#: 12 karakteri tutturan ama sözlük saldırısının ilk denediği kalıplar.
_KOLAY = ("123456789012", "1234567890123", "password1234", "passwordpassword",
          "qwertyuiop12", "qwertyuiopas", "parola123456", "sifre1234567",
          "filizrobot12", "filizrobot123", "farmbot12345", "farmbot123456")


def parola_denetle(parola: str, eposta: str = "") -> None:
    """En az 12 karakter. Karmaşıklık kuralı YOK ve bu bilerek: büyük
    harf/rakam/işaret zorunluluğu insanları `Parola1!` gibi tahmin
    edilebilir kalıplara itiyor. Uzunluk daha çok koruyor."""
    if len(parola or "") < 12:
        raise KimlikHatasi("Parola en az 12 karakter olmalı")
    if len(parola) > AZAMI_PAROLA:           # scrypt'e megabaytlar verilmesin
        raise KimlikHatasi(f"Parola en çok {AZAMI_PAROLA} karakter olabilir")
    kucuk = parola.lower()
    if kucuk in _KOLAY or len(set(kucuk)) < 5:
        raise KimlikHatasi("Bu parola çok kolay tahmin edilir; başka bir parola seçin")
    if eposta and (kucuk == eposta or kucuk == eposta.split("@")[0]):
        raise KimlikHatasi("Parola e-posta adresinizle aynı olamaz")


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
    parola_denetle(parola, e)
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
    parola_denetle(yeni, e)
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
        # Bekleyen sıfırlama bağlantıları da: eski posta yeni parolayı ezmesin.
        b.execute("DELETE FROM sifirlama WHERE kullanici="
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


def parola_dogru_mu(eposta: str, parola: str, adres: str = "") -> Any:
    """-> kullanıcı satırı. Hata hâlinde `KimlikHatasi`; denemeler sayılıyor.

    HANGİSİNİN YANLIŞ OLDUĞU SÖYLENMİYOR. "E-posta bulunamadı" demek,
    hangi adreslerin kayıtlı olduğunu saldırgana tek tek saydırmak olurdu.
    """
    e = (eposta or "").strip().lower()[:254]
    parola = (parola or "")[:AZAMI_PAROLA + 1]
    _giris_siniri(e, adres)
    hazirla()
    satir = depo.baglan().execute(
        "SELECT id, eposta, ozet, rol, aktif, kurtarma FROM kullanici WHERE eposta=?",
        (e,)).fetchone()
    # Kullanıcı yoksa da scrypt çalıştırılıyor: var olan ve olmayan hesap
    # aynı sürede yanıt versin, cevap süresinden hesap varlığı anlaşılmasın.
    if satir:
        gecerli = _dogrula(parola, satir["ozet"]) and bool(satir["aktif"])
    else:
        _ozetle(parola, b"zaman-esitleme")
        gecerli = False
    if not gecerli:
        _giris_hatasi(e, adres)
        logger.warning("Başarısız giriş: %s (%s)", e or "(boş)", adres or "?")
        raise KimlikHatasi("E-posta ya da parola hatalı")
    _sayaclar.pop(f"g:{e}|{adres}", None)
    return satir


def oturum_ac(kullanici_id: int, adres: str = "", hatirla: bool = False,
              cihaz: str = "") -> str:
    jeton = secrets.token_urlsafe(32)
    simdi = time.time()
    b = depo.baglan()
    with depo.kilit():
        b.execute("DELETE FROM oturum WHERE olusturma < ?", (simdi - OTURUM_OMRU_SN,))
        b.execute("INSERT INTO oturum (jeton_ozeti, kullanici, olusturma, "
                  "son_kullanim, adres, kalici, cihaz) VALUES (?,?,?,?,?,?,?)",
                  (_jeton_ozeti(jeton), kullanici_id, simdi, simdi, adres[:60],
                   1 if hatirla else 0, cihaz[:300]))
        b.execute("UPDATE kullanici SET son_giris=? WHERE id=?", (simdi, kullanici_id))
        b.commit()
    return jeton


def giris(eposta: str, parola: str, adres: str = "", hatirla: bool = False,
          cihaz: str = "") -> str:
    """-> oturum jetonu. Hata hâlinde `KimlikHatasi`."""
    satir = parola_dogru_mu(eposta, parola, adres)
    jeton = oturum_ac(satir["id"], adres, hatirla, cihaz)
    logger.info("Giriş: %s (%s) — %s", satir["eposta"], satir["rol"], adres or "?")
    return jeton


def oturum_coz(jeton: str) -> dict[str, Any] | None:
    """Jetondan kullanıcıyı bulur. Süresi dolmuşsa siler ve None döner."""
    if not jeton:
        return None
    b = depo.baglan()
    try:
        satir = b.execute(
            "SELECT o.jeton_ozeti, o.olusturma, o.son_kullanim, o.kalici, "
            "k.eposta, k.rol, k.aktif "
            "FROM oturum o JOIN kullanici k ON k.id = o.kullanici "
            "WHERE o.jeton_ozeti=?", (_jeton_ozeti(jeton),)).fetchone()
    except Exception:                                    # noqa: BLE001
        logger.exception("Oturum okunamadı")
        return None
    if not satir:
        return None
    simdi = time.time()
    bosta = simdi - satir["son_kullanim"]
    if not satir["aktif"] or (simdi - satir["olusturma"]) > OTURUM_OMRU_SN \
            or (not satir["kalici"] and bosta > KISA_BOSTA_SN):
        oturum_kapat(jeton)
        return None
    if bosta > SON_KULLANIM_ARALIGI_SN:
        with depo.kilit():
            b.execute("UPDATE oturum SET son_kullanim=? WHERE jeton_ozeti=?",
                      (simdi, satir["jeton_ozeti"]))
            b.commit()
    return {"eposta": satir["eposta"], "rol": satir["rol"]}


def oturum_kapat(jeton: str) -> None:
    if not jeton:
        return
    b = depo.baglan()
    with depo.kilit():
        b.execute("DELETE FROM oturum WHERE jeton_ozeti=?", (_jeton_ozeti(jeton),))
        b.commit()


def oturumlar(eposta: str, simdiki: str = "") -> list[dict[str, Any]]:
    """Kullanıcının açık oturumları. Kimlik olarak ÖZETİN başı veriliyor:
    özetten jetona dönülemiyor, listeyi gören oturumu çalamıyor."""
    benim = _jeton_ozeti(simdiki) if simdiki else ""
    simdi = time.time()
    return [{"id": o["jeton_ozeti"][:16], "adres": o["adres"], "cihaz": o["cihaz"],
             "olusturma": o["olusturma"], "son_kullanim": o["son_kullanim"],
             "kalici": bool(o["kalici"]), "bu": o["jeton_ozeti"] == benim}
            for o in depo.baglan().execute(
                "SELECT o.* FROM oturum o JOIN kullanici k ON k.id=o.kullanici "
                "WHERE k.eposta=? AND o.olusturma>? AND (o.kalici=1 OR o.son_kullanim>?) "
                "ORDER BY o.son_kullanim DESC",
                (eposta, simdi - OTURUM_OMRU_SN, simdi - KISA_BOSTA_SN))]


def oturum_sonlandir(eposta: str, kimlik_basi: str = "", haric: str = "") -> int:
    """Tek oturumu (`kimlik_basi`) ya da `haric` dışındakilerin hepsini
    kapatır. Sahibi sorguda: başkasının oturumu bu yoldan kapatılamıyor."""
    b = depo.baglan()
    with depo.kilit():
        kosul, deger = ("substr(jeton_ozeti,1,16)=?", kimlik_basi) if kimlik_basi \
            else ("jeton_ozeti<>?", _jeton_ozeti(haric) if haric else "")
        n = b.execute(f"DELETE FROM oturum WHERE {kosul} AND kullanici="
                      "(SELECT id FROM kullanici WHERE eposta=?)",
                      (deger, eposta)).rowcount
        b.commit()
    return n


# --- parola sıfırlama -------------------------------------------------

def sifirlama_iste(eposta: str, adres: str = "") -> None:
    """Hesap varsa bağlantı yollar; yoksa SESSİZ. Uç, yanıtı bundan önce
    veriyor: ne metin ne süre, adresin kayıtlı olup olmadığını söylüyor."""
    e = (eposta or "").strip().lower()[:254]
    if len(_sayac(f"s:{e}", 3600)) >= 3 or len(_sayac(f"sa:{adres}", 3600)) >= 10:
        logger.warning("Sıfırlama sınırı aşıldı: %s (%s)", e, adres or "?")
        return
    _say(f"s:{e}"); _say(f"sa:{adres}")
    hazirla()
    b = depo.baglan()
    k = b.execute("SELECT id, eposta, kurtarma FROM kullanici WHERE aktif=1 AND "
                  "(eposta=? OR kurtarma=?) ORDER BY eposta=? DESC LIMIT 1",
                  (e, e, e)).fetchone()
    if not k:
        logger.info("Sıfırlama istendi ama hesap yok (%s)", adres or "?")
        return
    jeton = secrets.token_urlsafe(32)
    with depo.kilit():
        # Tek geçerli bağlantı: yenisi istenince eskisi ölüyor.
        b.execute("DELETE FROM sifirlama WHERE kullanici=? OR olusturma<?",
                  (k["id"], time.time() - SIFIRLAMA_OMRU_SN))
        b.execute("INSERT INTO sifirlama VALUES (?,?,?)",
                  (_jeton_ozeti(jeton), k["id"], time.time()))
        b.commit()
    # JETON `#` SONRASINDA: tarayıcı o kısmı sunucuya hiç yollamıyor, yani
    # erişim günlüğüne ve Referer başlığına düşmüyor.
    gitti = posta.sessiz_gonder(
        k["kurtarma"] or k["eposta"], "FİLİZ parola sıfırlama",
        f"""Merhaba,

{k['eposta']} hesabı için parola sıfırlama istendi.
Yeni parola belirlemek için bağlantıyı açın:

{PANEL_ADRESI}/#sifirla={jeton}

Bağlantı {int(SIFIRLAMA_OMRU_SN // 60)} dakika geçerli ve bir kez kullanılabilir.

Bunu siz istemediyseniz bir şey yapmanız gerekmiyor; parolanız değişmedi.
""")
    logger.info("Sıfırlama bağlantısı %s: %s (%s)",
                "yollandı" if gitti else "YOLLANAMADI", k["eposta"], adres or "?")


def sifirlama_coz(jeton: str) -> str | None:
    """Geçerli bağlantının hesabı (e-posta) ya da None."""
    hazirla()
    s = depo.baglan().execute(
        "SELECT k.eposta FROM sifirlama s JOIN kullanici k ON k.id=s.kullanici "
        "WHERE s.jeton_ozeti=? AND s.olusturma>? AND k.aktif=1",
        (_jeton_ozeti(jeton or ""), time.time() - SIFIRLAMA_OMRU_SN)).fetchone()
    return s["eposta"] if s else None


def sifirla(jeton: str, yeni: str) -> str:
    """Parolayı değiştirir, bağlantıyı yakar, bütün oturumları kapatır."""
    e = sifirlama_coz(jeton)
    if not e:
        raise KimlikHatasi("Bağlantının süresi dolmuş ya da daha önce kullanılmış")
    parola_denetle(yeni, e)          # bağlantı yanmadan önce: yanlış parola hakkı yemesin
    b = depo.baglan()
    with depo.kilit():
        # Aynı bağlantıyla iki eşzamanlı istekten yalnız biri geçsin.
        n = b.execute("DELETE FROM sifirlama WHERE jeton_ozeti=?",
                      (_jeton_ozeti(jeton),)).rowcount
        b.commit()
    if not n:
        raise KimlikHatasi("Bağlantının süresi dolmuş ya da daha önce kullanılmış")
    parola_degistir(e, yeni)
    return e


def kurtarma_yaz(eposta: str, kurtarma: str) -> str:
    """Sıfırlama bağlantısının gideceği adres. Boşsa giriş e-postası.
    Ayrı duruyor çünkü giriş adresi posta almayabiliyor (filizrobot.com'un
    posta kaydı yok) ve sıfırlama o zaman hiç ulaşmazdı."""
    adres = _eposta_duzelt(kurtarma) if (kurtarma or "").strip() else ""
    hazirla()
    b = depo.baglan()
    with depo.kilit():
        if not b.execute("UPDATE kullanici SET kurtarma=? WHERE eposta=?",
                         (adres or None, _eposta_duzelt(eposta))).rowcount:
            raise KimlikHatasi("Kullanıcı bulunamadı")
        b.commit()
    logger.info("Kurtarma adresi değişti: %s", eposta)
    return adres


def _bildir(eposta: str, konu: str, metin: str, kime: str = "") -> None:
    """Hesapta güvenlikle ilgili bir şey değişti haberi."""
    if not posta.hazir():
        return
    k = depo.baglan().execute("SELECT kurtarma FROM kullanici WHERE eposta=?",
                              (eposta,)).fetchone()
    posta.sessiz_gonder(kime or (k and k["kurtarma"]) or eposta, konu,
                        f"Merhaba,\n\n{metin}\n\nBunu siz yapmadıysanız hemen "
                        f"parolanızı sıfırlayın:\n{PANEL_ADRESI}\n")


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

def _posta_kur() -> int:
    """SMTP ayarını sorup `sunucu/ortam`a yazar. Parola komut satırına değil
    gizli girişe yazılıyor: kabuk geçmişinde kalmasın."""
    import getpass
    import json

    yol = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ortam")
    if not os.path.exists(yol):
        print(f"Hata: {yol} yok — önce pi-kur.sh çalışmalı"); return 1
    kul = input("Gönderecek e-posta (ör. ad@gmail.com): ").strip()
    if not _eposta_deseni.match(kul):
        print("Geçerli bir e-posta adresi girin."); return 1
    sunucu = input("SMTP sunucusu [smtp.gmail.com]: ").strip() or "smtp.gmail.com"
    port = input("Port [587]: ").strip() or "587"
    if not port.isdigit():
        print("Port sayı olmalı."); return 1
    parola = getpass.getpass("Uygulama şifresi (ekranda görünmez): ").strip()
    if sunucu == "smtp.gmail.com":
        parola = parola.replace(" ", "")     # Google dörderli gruplarla gösteriyor
    yeni = {"POSTA_SUNUCU": sunucu, "POSTA_PORT": port, "POSTA_KULLANICI": kul,
            "POSTA_PAROLA": parola, "POSTA_GONDEREN": kul}
    if any(c in v for v in yeni.values() for c in "$`\n"):
        print("Hata: değerlerde $ ve ` kullanılamıyor (kabuk yorumluyor)."); return 1
    with open(yol, encoding="utf-8") as f:
        satirlar = [s for s in f.read().splitlines()
                    if s.split("=", 1)[0].strip() not in yeni]
    satirlar += [f"{k}={json.dumps(v, ensure_ascii=False)}" for k, v in yeni.items()]
    # Yarım yazılmış bir ortam dosyası sunucuyu açtırmaz: yanına yazıp taşıyoruz.
    gecici = yol + ".yeni"
    with open(os.open(gecici, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600),
              "w", encoding="utf-8") as f:
        f.write("\n".join(satirlar) + "\n")
    os.replace(gecici, yol)
    print("Yazıldı. Sunucuyu yeniden başlatın: sudo systemctl restart farmbot-sunucu")
    return 0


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

    ku = alt.add_parser("kurtarma", help="sıfırlama bağlantısının gideceği adres")
    ku.add_argument("eposta")
    ku.add_argument("adres", help="kurtarma e-postası")
    alt.add_parser("posta-kur", help="e-posta gönderimini ayarla (sunucu/ortam)")
    pd = alt.add_parser("posta-dene", help="deneme e-postası gönder")
    pd.add_argument("adres")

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

        if arg.islem == "kurtarma":
            print(f"Kurtarma adresi: {kurtarma_yaz(arg.eposta, arg.adres)}"); return 0
        if arg.islem == "posta-kur":
            return _posta_kur()
        if arg.islem == "posta-dene":
            try:
                posta.gonder(_eposta_duzelt(arg.adres), "FİLİZ deneme iletisi",
                             "Panelin e-posta gönderimi çalışıyor.\n")
            except KimlikHatasi:
                raise
            except Exception as hata:                    # noqa: BLE001
                print(f"Gönderilemedi: {hata}"); return 1
            print("Gönderildi — gelen kutusuna (ve istenmeyenlere) bakın."); return 0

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
    # Sütun geçişi İLK İSTEKTEN ÖNCE: sonraya kalırsa güncellemeden sonraki
    # ilk istekte oturum okunamıyor ve herkes dışarı atılmış görünüyordu.
    hazirla()
    yon = APIRouter()

    def _ben(istek: Request) -> dict[str, Any] | None:
        return oturum_coz(istek.cookies.get(CEREZ_ADI, ""))

    def _yonetici(istek: Request) -> dict[str, Any]:
        kul = _ben(istek)
        if not yetkili_mi(kul, "yonetici"):
            raise HTTPException(403, "Hesap yönetimi için yönetici yetkisi gerekiyor")
        return kul                                   # type: ignore[return-value]

    def _cerez_yaz(yanit: Response, jeton: str, hatirla: bool) -> None:
        yanit.set_cookie(CEREZ_ADI, jeton,
                         max_age=int(OTURUM_OMRU_SN) if hatirla else None,
                         httponly=True, samesite="lax", secure=_cerez_guvenli(),
                         path="/")

    def _giris_yapmis(istek: Request) -> dict[str, Any]:
        kul = _ben(istek)
        if not kul:
            raise HTTPException(401, "Giriş gerekli")
        return kul

    def _parola_iste(kul: dict[str, Any], govde: dict[str, Any], istek: Request) -> Any:
        """Açık bırakılmış bir ekranın başına geçen kişi hesabı ele
        geçiremesin: hesabı değiştiren her iş mevcut parolayı istiyor."""
        try:
            return parola_dogru_mu(kul["eposta"], str(govde.get("eski", "")),
                                   istek_adresi(istek))
        except CokDeneme as hata:
            raise HTTPException(429, str(hata))
        except KimlikHatasi:
            raise HTTPException(400, "Mevcut parola hatalı")

    # AŞAĞIDAKİ UÇLAR `async` DEĞİL: scrypt ~50 ms sürüyor ve olay döngüsünde
    # çalışsaydı her giriş denemesi canlı akışı ve makine komutlarını
    # bekletirdi. Düz `def`i FastAPI iş parçacığında çalıştırıyor.
    @yon.post("/api/kimlik/giris")
    def giris_ucu(govde: dict[str, Any], istek: Request, yanit: Response):
        hatirla = govde.get("hatirla") is True
        try:
            jeton = giris(str(govde.get("eposta", "")),
                          str(govde.get("parola", "")),
                          istek_adresi(istek), hatirla,
                          istek.headers.get("user-agent", ""))
        except CokDeneme as hata:
            raise HTTPException(429, str(hata))
        except KimlikHatasi as hata:
            # 401 ve TEK tip mesaj: hangi alanın yanlış olduğu söylenmiyor.
            raise HTTPException(401, str(hata))
        oturum_kapat(istek.cookies.get(CEREZ_ADI, ""))     # bu tarayıcının eskisi
        _cerez_yaz(yanit, jeton, hatirla)
        return {"ok": True, "kullanici": oturum_coz(jeton)}

    @yon.post("/api/kimlik/unuttum")
    def unuttum_ucu(govde: dict[str, Any], istek: Request, arka: BackgroundTasks):
        if not posta.hazir():
            raise HTTPException(503, "E-postayla sıfırlama bu makinede henüz kurulmamış")
        arka.add_task(sifirlama_iste, str(govde.get("eposta", "")), istek_adresi(istek))
        return {"ok": True}

    @yon.post("/api/kimlik/sifirla-denetle")
    def sifirla_denetle_ucu(govde: dict[str, Any]):
        return {"gecerli": sifirlama_coz(str(govde.get("jeton", ""))) is not None}

    @yon.post("/api/kimlik/sifirla")
    def sifirla_ucu(govde: dict[str, Any], istek: Request, yanit: Response,
                    arka: BackgroundTasks):
        try:
            e = sifirla(str(govde.get("jeton", "")), str(govde.get("parola", "")))
        except KimlikHatasi as hata:
            raise HTTPException(400, str(hata))
        for anahtar in [k for k in _sayaclar if k.startswith(f"g:{e}|")]:
            _sayaclar.pop(anahtar, None)
        yanit.delete_cookie(CEREZ_ADI, path="/")
        logger.info("Parola bağlantıyla sıfırlandı: %s — %s", e, istek_adresi(istek))
        arka.add_task(_bildir, e, "FİLİZ parolanız değişti",
                      f"{e} hesabının parolası sıfırlandı ve bütün oturumlar kapatıldı.")
        return {"ok": True, "eposta": e}

    @yon.get("/api/kimlik/hesabim")
    def hesabim_ucu(istek: Request):
        kul = _giris_yapmis(istek)
        k = depo.baglan().execute("SELECT kurtarma FROM kullanici WHERE eposta=?",
                                  (kul["eposta"],)).fetchone()
        return {**kul, "kurtarma": k["kurtarma"] or "", "posta_hazir": posta.hazir(),
                "oturumlar": oturumlar(kul["eposta"], istek.cookies.get(CEREZ_ADI, ""))}

    @yon.post("/api/kimlik/parolam")
    def parolam_ucu(govde: dict[str, Any], istek: Request, yanit: Response,
                    arka: BackgroundTasks):
        kul = _giris_yapmis(istek)
        satir = _parola_iste(kul, govde, istek)
        cerez = istek.cookies.get(CEREZ_ADI, "")
        kalici = any(o["bu"] and o["kalici"] for o in oturumlar(kul["eposta"], cerez))
        try:
            parola_degistir(kul["eposta"], str(govde.get("yeni", "")))
        except KimlikHatasi as hata:
            raise HTTPException(400, str(hata))
        # Bütün oturumlar düştü; değiştiren kişi dışarıda kalmasın.
        _cerez_yaz(yanit, oturum_ac(satir["id"], istek_adresi(istek), kalici,
                                    istek.headers.get("user-agent", "")), kalici)
        arka.add_task(_bildir, kul["eposta"], "FİLİZ parolanız değişti",
                      f"{kul['eposta']} hesabının parolası değiştirildi ve diğer "
                      "cihazlardaki oturumlar kapatıldı.")
        return {"ok": True}

    @yon.post("/api/kimlik/kurtarma")
    def kurtarma_ucu(govde: dict[str, Any], istek: Request, arka: BackgroundTasks):
        kul = _giris_yapmis(istek)
        satir = _parola_iste(kul, govde, istek)
        eski = satir["kurtarma"] or kul["eposta"]
        try:
            yeni = kurtarma_yaz(kul["eposta"], str(govde.get("adres", "")))
        except KimlikHatasi as hata:
            raise HTTPException(400, str(hata))
        arka.add_task(_bildir, kul["eposta"], "FİLİZ kurtarma adresi değişti",
                      f"{kul['eposta']} hesabının kurtarma e-postası değiştirildi.", eski)
        return {"ok": True, "kurtarma": yeni}

    @yon.post("/api/kimlik/oturum-sonlandir")
    def oturum_sonlandir_ucu(govde: dict[str, Any], istek: Request):
        kul = _giris_yapmis(istek)
        if govde.get("digerleri") is True:
            n = oturum_sonlandir(kul["eposta"], haric=istek.cookies.get(CEREZ_ADI, ""))
        elif str(govde.get("id", "")):
            n = oturum_sonlandir(kul["eposta"], str(govde["id"]))
        else:
            raise HTTPException(400, "Hangi oturumun kapatılacağı belirtilmedi")
        return {"ok": True, "kapanan": n}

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
        return {"kullanici": _ben(istek), "hesap_var": hesap_var_mi(),
                "sifirlama": posta.hazir()}

    @yon.get("/api/kimlik/kullanicilar")
    def liste_ucu(istek: Request):
        _yonetici(istek)
        return {"kullanicilar": kullanicilar()}

    @yon.post("/api/kimlik/kullanicilar")
    def kaydet_ucu(govde: dict[str, Any], istek: Request):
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
