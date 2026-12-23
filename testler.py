#!/usr/bin/env python3
"""Donanımsız testler — mantığın doğruluğu, makineye dokunmadan.

    python3 testler.py            # hepsi
    python3 testler.py kosul      # yalnız adı eşleşen gruplar

NEDEN VAR. Bu depoda doğrulama bugüne kadar söz dizimi denetimi ve elle
deneme ile yapılıyordu. İkisi de gerçek hataları kaçırdı: `from __future__
import annotations` yüzünden FastAPI'nin tip çözememesi ve WebSocket'in
ara katmandan geçmemesi `node --check` ile `ast.parse`tan temiz geçti,
ancak çalıştırınca görüldü. Aynı ağaçta birden çok oturum çalışıyor ve
birinin düzelttiği şeyin ötekinde bozulduğu da oldu.

NEDEN ÇERÇEVE YOK. `pytest` kurulu değil ve bu dosya onu gerektirmiyor:
bağımlılık eklemek, testi çalıştırmak için önce kurulum yapmak demek.
Pi'de de Windows'ta da `python3 testler.py` ile koşuyor. `goru_kalib/
test_sentetik.py` de aynı üslupta.

NE TEST EDİLİYOR. Donanım gerektirmeyen KARAR mantığı:
  - koşul çözümleyici   — yasak bölgenin ne zaman geçilebileceği (GÜVENLİK)
  - bölge doğrulama     — köşe sırası, bozuk girdi
  - nem yüzdesi         — ham sayımdan kalibre yüzdeye
  - susama kararı       — ölçülen mi tahmin mi
  - kimlik ve roller    — kim neyi çağırabilir (GÜVENLİK)
  - sabah raporu metni  — ölçüm yokken sayı uydurulmuyor mu

NE TEST EDİLMİYOR. PLC'ye yazma, seri port, kamera, Hailo. Onlar donanım
gerektiriyor ve taklit etmek testi "kendi taklidimi test ediyorum"a
çevirirdi. Bu dosya, donanım doğru çalıştığı varsayımıyla KARARIN doğru
olduğunu gösteriyor.
"""
from __future__ import annotations

import os
import sys
import tempfile
import time
import traceback

KOK = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(KOK, "ajan"))
sys.path.insert(0, os.path.join(KOK, "sunucu"))

# Kimlik testleri gerçek bir SQLite dosyası açıyor. GEÇİCİ KLASÖRE:
# makinedeki asıl veritabanına test hesabı yazmak, sahadaki bir Pi'de
# açıklanamayan bir kullanıcı bırakırdı.
_GECICI = tempfile.mkdtemp(prefix="farmbot-test-")
os.environ["VERI_YOLU"] = os.path.join(_GECICI, "test.db")

_gecen = 0
_kalan: list[str] = []
_atlanan: list[str] = []


def esit(bulunan, beklenen, ne: str) -> None:
    global _gecen
    if bulunan == beklenen:
        _gecen += 1
    else:
        _kalan.append(f"{ne}\n      beklenen: {beklenen!r}\n      bulunan : {bulunan!r}")


def dogru(kosul, ne: str) -> None:
    esit(bool(kosul), True, ne)


def hata_verir(islev, hata_tipi, ne: str) -> None:
    """Belirtilen hatayı YÜKSELTMELİ. Yükseltmezse testi geçmiş saymıyoruz:
    'bozuk girdi reddediliyor' iddiası ancak böyle doğrulanır."""
    global _gecen
    try:
        islev()
    except hata_tipi:
        _gecen += 1
        return
    except Exception as baska:                           # noqa: BLE001
        _kalan.append(f"{ne}\n      beklenen hata: {hata_tipi.__name__}\n"
                      f"      gelen hata   : {type(baska).__name__}: {baska}")
        return
    _kalan.append(f"{ne}\n      beklenen hata: {hata_tipi.__name__}\n"
                  f"      hata HİÇ yükselmedi")


# --- koşul çözümleyici ------------------------------------------------
# Yasak bölgenin ne zaman geçilebileceğine bu karar veriyor. Yanlış
# çözümlenen bir ifade, makineyi geçmemesi gereken yere sokar.

def test_kosul():
    import kosul

    d = {"z": 400.0, "uc": "tohum", "enable": True}

    esit(kosul.degerlendir("", d), True, "boş ifade koşulsuz izin")
    esit(kosul.degerlendir(None, d), True, "None koşulsuz izin")
    esit(kosul.degerlendir("z > 300", d), True, "sayı karşılaştırma (doğru)")
    esit(kosul.degerlendir("z < 300", d), False, "sayı karşılaştırma (yanlış)")
    esit(kosul.degerlendir("uc == 'tohum'", d), True, "metin eşitlik")
    esit(kosul.degerlendir("uc != 'tohum'", d), False, "metin eşitsizlik")

    # VE/VEYA önceliği: "a and b or c" yanlış çözümlenirse izin verilmemesi
    # gereken bir hareket geçer.
    esit(kosul.degerlendir("z > 300 and uc == 'tohum'", d), True, "and (ikisi de doğru)")
    esit(kosul.degerlendir("z > 300 and uc == 'nem'", d), False, "and (biri yanlış)")
    esit(kosul.degerlendir("z < 300 or uc == 'tohum'", d), True, "or (biri doğru)")
    esit(kosul.degerlendir("z < 300 or uc == 'nem'", d), False, "or (ikisi de yanlış)")

    # BİLİNMEYEN DEĞİŞKEN SESSİZCE TRUE DÖNMEMELİ. Dönerse, yazım hatası
    # olan bir koşul bölgeyi tamamen açar.
    hata_verir(lambda: kosul.degerlendir("yokboyle > 5", d),
               Exception, "bilinmeyen değişken hata veriyor")
    hata_verir(lambda: kosul.degerlendir("z >", d),
               Exception, "yarım ifade hata veriyor")
    hata_verir(lambda: kosul.degerlendir("z > 1 saçma", d),
               Exception, "artan kısım hata veriyor")
    hata_verir(lambda: kosul.degerlendir("z > " + "1" * 5000, d),
               Exception, "çok uzun ifade hata veriyor")

    # `dogrula` ifadeyi ÇALIŞTIRMADAN kontrol ediyor: geçerliyse None.
    esit(kosul.dogrula("z > 300"), None, "geçerli ifade uyarı vermiyor")
    dogru(kosul.dogrula("z >") is not None, "bozuk ifade uyarı veriyor")


# --- bölge doğrulama --------------------------------------------------

def test_bolge():
    import bolgeler

    b = bolgeler.bolge_dogrula({"ad": "pano", "x1": 300, "y1": 200,
                                "x2": 100, "y2": 50})
    # KÖŞELER SIRALANIYOR: kullanıcı ters girse de dikdörtgen aynı kalmalı,
    # yoksa bölge hiçbir noktayı kapsamaz ve koruma sessizce çalışmaz.
    esit((b["x1"], b["x2"]), (100.0, 300.0), "x köşeleri sıralandı")
    esit((b["y1"], b["y2"]), (50.0, 200.0), "y köşeleri sıralandı")
    esit(b["aktif"], True, "aktif varsayılanı True")
    esit(b["ad"], "pano", "ad korundu")

    esit(bolgeler.bolge_dogrula({"x1": 0, "y1": 0, "x2": 1, "y2": 1})["ad"],
         "bölge", "adsız bölgeye varsayılan ad")

    hata_verir(lambda: bolgeler.bolge_dogrula({"ad": "x", "x1": "abc",
                                               "y1": 0, "x2": 1, "y2": 1}),
               bolgeler.BolgeHatasi, "sayı olmayan köşe reddediliyor")
    hata_verir(lambda: bolgeler.bolge_dogrula({"ad": "x", "y1": 0, "x2": 1}),
               bolgeler.BolgeHatasi, "eksik köşe reddediliyor")

    # BOZUK KOŞUL YİNE DE KAYDEDİLİYOR ama uyarı taşıyor: çalışma anında
    # engelleyeceği için güvenli taraf (bkz. bolgeler.py).
    u = bolgeler.bolge_dogrula({"ad": "x", "x1": 0, "y1": 0, "x2": 1, "y2": 1,
                                "izin_kosulu": "z >"})
    dogru(u["uyari"], "bozuk koşul uyarıyla kaydediliyor")


# --- nem yüzdesi ------------------------------------------------------

def test_nem():
    import sulama

    k = {"kuru": 1023.0, "islak": 593.0}      # bu makinede ölçülen değerler
    esit(sulama.nem_yuzde(1023, k), 0.0, "kuru uçta %0")
    esit(sulama.nem_yuzde(593, k), 100.0, "ıslak uçta %100")
    esit(round(sulama.nem_yuzde(808, k)), 50, "ortada ~%50")

    # ARALIK DIŞI KIRPILIYOR: prob kalibrasyon sırasındakinden kuru ya da
    # ıslak bir toprağa girince %-12 ya da %140 gibi değerler üretirdi.
    esit(sulama.nem_yuzde(1200, k), 0.0, "kurudan kuru -> %0'a kırpıldı")
    esit(sulama.nem_yuzde(400, k), 100.0, "ıslaktan ıslak -> %100'e kırpıldı")

    # TERS BAĞLI PROB: kuru < ıslak olduğunda da doğru yüzde çıkmalı.
    ters = {"kuru": 300.0, "islak": 800.0}
    esit(sulama.nem_yuzde(300, ters), 0.0, "ters probda kuru uç")
    esit(sulama.nem_yuzde(800, ters), 100.0, "ters probda ıslak uç")

    # KALİBRASYON YOKSA SAYI ÜRETİLMİYOR. Uydurulmuş bir yüzde, yanlış
    # sulama kararı demek.
    esit(sulama.nem_yuzde(800, {"kuru": 500, "islak": 500}), None,
         "kuru == ıslak -> None")
    esit(sulama.nem_yuzde(None, k), None, "ham değer yok -> None")
    esit(sulama.nem_yuzde("abc", k), None, "sayı olmayan ham -> None")


# --- kimlik ve roller -------------------------------------------------

def test_kimlik():
    import kimlik

    # Rol sırası: büyük olan küçüğün yapabildiğini de yapabilmeli.
    for rol, izleyici, operator, yonetici in (
            ("izleyici", True, False, False),
            ("operator", True, True, False),
            ("yonetici", True, True, True)):
        k = {"eposta": "x", "rol": rol}
        esit(kimlik.yetkili_mi(k, "izleyici"), izleyici, f"{rol} -> izleyici")
        esit(kimlik.yetkili_mi(k, "operator"), operator, f"{rol} -> operator")
        esit(kimlik.yetkili_mi(k, "yonetici"), yonetici, f"{rol} -> yonetici")
    esit(kimlik.yetkili_mi(None, "izleyici"), False, "giriş yapmamış -> yetkisiz")

    # DURDURMA HERKESTE: tehlikeli bir şey gören kişi makineyi
    # durdurabilmeli. Mandalı TEMİZLEMEK operatöre ait.
    esit(kimlik.komut_rolu("dur"), "izleyici", "dur izleyicide")
    esit(kimlik.komut_rolu("acil"), "izleyici", "acil izleyicide")
    esit(kimlik.komut_rolu("acil_temizle"), "operator", "acil_temizle operatörde")
    esit(kimlik.komut_rolu("role"), "operator", "role operatörde")
    esit(kimlik.komut_rolu("jog"), "operator", "jog operatörde")
    esit(kimlik.komut_rolu("uc_listele"), "izleyici", "uc_listele izleyicide")

    # YENİ KOMUT VARSAYILAN OLARAK KISITLI. Liste serbest olanı sayıyor;
    # biri komut ekleyip listeye yazmayı unutursa komut AÇIK kalmamalı.
    esit(kimlik.komut_rolu("ileride_eklenecek_komut"), "operator",
         "bilinmeyen komut kısıtlı")

    hata_verir(lambda: kimlik.parola_denetle("kisa"),
               kimlik.KimlikHatasi, "kısa parola reddediliyor")
    kimlik.parola_denetle("tamonikiharf")                 # 12 karakter, geçmeli
    globals()["_gecen"] = _gecen + 1

    kimlik.kullanici_ekle("deneme@ornek.com", "uzunbirparola1", "operator")
    hata_verir(lambda: kimlik.kullanici_ekle("deneme@ornek.com", "baskaparola12"),
               kimlik.KimlikHatasi, "aynı e-posta iki kez eklenemiyor")
    hata_verir(lambda: kimlik.kullanici_ekle("gecersiz", "uzunbirparola1"),
               kimlik.KimlikHatasi, "geçersiz e-posta reddediliyor")
    hata_verir(lambda: kimlik.kullanici_ekle("a@b.com", "uzunbirparola1", "kral"),
               kimlik.KimlikHatasi, "bilinmeyen rol reddediliyor")

    hata_verir(lambda: kimlik.giris("deneme@ornek.com", "yanlisparola"),
               kimlik.KimlikHatasi, "yanlış parola reddediliyor")
    j = kimlik.giris("deneme@ornek.com", "uzunbirparola1")
    esit((kimlik.oturum_coz(j) or {}).get("rol"), "operator", "oturum rolü doğru")

    # PAROLA DEĞİŞİNCE OTURUMLAR DÜŞÜYOR. Değiştirmenin en sık sebebi
    # "başkası biliyor olabilir"; eski oturum açık kalırsa anlamı kalmaz.
    kimlik.parola_degistir("deneme@ornek.com", "yepyeniparola1")
    esit(kimlik.oturum_coz(j), None, "parola değişince oturum düştü")

    esit(kimlik.oturum_coz(""), None, "boş jeton -> oturum yok")
    esit(kimlik.oturum_coz("uydurma-jeton"), None, "uydurma jeton -> oturum yok")


# --- sabah raporu -----------------------------------------------------

def test_rapor():
    import rapor

    t = time.time()
    bos = rapor.metin_uret({"bitkiler": []}, {"bagli": True},
                           {"ts": t - 60, "hava_sicaklik": 18, "hava_nem": 55}, t)
    dogru("yatağımız boş" in bos, "boş yatak söyleniyor")

    bitki = [{"ad": "roka-1", "tur_ad": "Roka", "susadi": False,
              "su_kanit": "olculen"}]

    # SENSÖR SUSMUŞSA SAYI YAZILMIYOR. Eski bir okumayı yeni gibi
    # göstermek, okuyanı yanlış işe gönderir.
    bayat = rapor.metin_uret({"bitkiler": bitki}, {"bagli": True},
                             {"ts": t - 137000, "hava_sicaklik": 25,
                              "hava_nem": 30}, t)
    dogru("25" not in bayat, "bayat ölçümün sayısı yazılmıyor")
    dogru("saat önce" in bayat, "bayat ölçümün sebebi yazılıyor")

    # TOPRAK KALİBRE DEĞİLSE YÜZDE VERİLMİYOR.
    kalibresiz = rapor.metin_uret(
        {"bitkiler": bitki}, {"bagli": True, "toprak_kalib": {}},
        {"ts": t - 60, "hava_sicaklik": 22, "hava_nem": 40,
         "toprak_nem": 1023}, t)
    dogru("kalibre edilmedi" in kalibresiz, "kalibrasyonsuz toprakta sebep yazılıyor")

    # AYNI TÜRDEN BİTKİLER SAYILIYOR: "Roka, Roka, Roka" sahada görüldü.
    dort = [{"ad": f"roka-{i}", "tur_ad": "Roka", "susadi": True,
             "su_kanit": "olculen"} for i in range(4)]
    coklu = rapor.metin_uret(
        {"bitkiler": dort},
        {"bagli": True, "toprak_kalib": {"kuru": 1023, "islak": 593}},
        {"ts": t - 60, "hava_sicaklik": 20, "hava_nem": 50, "toprak_nem": 800}, t)
    dogru("4 Roka" in coklu, "aynı tür sayılarak yazılıyor")
    dogru("Roka, Roka" not in coklu, "tür adı tekrarlanmıyor")

    # MAKİNE BAĞLI DEĞİLSE SÖYLENİYOR: "şunu sula" deyip makinenin kapalı
    # olduğunu yazmamak, okuyanı boşuna panele gönderir.
    kapali = rapor.metin_uret({"bitkiler": bitki}, {"bagli": False},
                              {"ts": t - 60, "hava_sicaklik": 20,
                               "hava_nem": 50}, t)
    dogru("bağlantım yok" in kapali, "makine bağlı değilse yazılıyor")


# --- dizi uyarısı ------------------------------------------------------

def test_dizi():
    import dizi as dizi_mod

    class SahtePLC:
        hiz = 20.0
        def dur(self):
            return "durduruldu"

    # `Dizi.__init__` PLC ve ayar istiyor; burada sınanan şey durum
    # sözlüğünün mantığı, kurulum değil.
    d = dizi_mod.Dizi.__new__(dizi_mod.Dizi)
    d.plc = SahtePLC()
    d.durum = {"calisiyor": False, "ad": "sulama", "adim": 88, "toplam": 150,
               "aciklama": "", "hata": "", "tekrar": 1, "tur": 1}

    esit(d.hata_temizle(), "Zaten temiz", "hata yokken temizlemeye gerek yok")

    # DURDURMAK HATA YAZIYOR. Bu kasıtlı (kayıt kalsın) ama temizlenebilir
    # olmalı; eskiden tek çıkış yolu ajanı yeniden başlatmaktı.
    d.durdur()
    esit(d.durum["hata"], "operatör durdurdu", "durdurmak hata kaydı bırakıyor")
    d.hata_temizle()
    esit(d.durum["hata"], "", "uyarı temizlenebiliyor")

    # SÜREN DİZİNİN UYARISI SİLİNMİYOR: çalışırken hata zaten olmamalı,
    # varsa da gizlemek yanlış olurdu.
    d.durum["calisiyor"] = True
    d.durum["hata"] = "bir sorun"
    d.hata_temizle()
    esit(d.durum["hata"], "bir sorun", "süren dizide uyarı korunuyor")


GRUPLAR = {
    "kosul": test_kosul,
    "dizi": test_dizi,
    "bolge": test_bolge,
    "nem": test_nem,
    "kimlik": test_kimlik,
    "rapor": test_rapor,
}


def main() -> int:
    secim = [a.lower() for a in sys.argv[1:]]
    for ad, islev in GRUPLAR.items():
        if secim and not any(s in ad for s in secim):
            continue
        onceki_hata = len(_kalan)
        try:
            islev()
        except ImportError as hata:
            # SESSİZCE ATLAMIYORUZ. Atlanan bir grup, geçen bir gruptan
            # ayırt edilemezse "testler geçti" yanıltıcı olur.
            _atlanan.append(f"{ad}: {hata}")
            print(f"  {ad:<8} ATLANDI ({hata})")
            continue
        except Exception:                                # noqa: BLE001
            _kalan.append(f"{ad}: grup çöktü\n{traceback.format_exc()}")
        print(f"  {ad:<8} {'KALDI' if len(_kalan) > onceki_hata else 'tamam'}")

    print(f"\n{_gecen} doğrulama geçti, {len(_kalan)} kaldı"
          + (f", {len(_atlanan)} grup atlandı" if _atlanan else ""))
    for h in _kalan:
        print(f"\n  ✕ {h}")
    return 1 if (_kalan or _atlanan) else 0


if __name__ == "__main__":
    sys.exit(main())
