"""Kayıtlı program (dizi) çalıştırıcı.

Dizi **ajanda** yürüyor, panelde değil. Sebebi: panel kapanırsa, tarayıcı
uykuya dalarsa ya da ağ koparsa dizinin ortasında kalmış bir makine kimsenin
denetiminde olmazdı. Ajanda çalışınca acil durdurma da diziyi anında kesiyor.

Adımlar sunucudan **çözülmüş** geliyor: nokta adları koordinata çevrilmiş
hâlde. Ajan nokta deposunu hiç bilmiyor; adı değişen bir nokta süren diziyi
bozmuyor.

Adım tipleri
------------
    {"tip": "nokta",  "ad": "s1", "x":…, "y":…, "z":…}
    {"tip": "bekle",  "saniye": 5}
    {"tip": "role",   "ad": "su_pompasi", "durum": true}
    {"tip": "uc_dikey", "yukari": true}   # tohum ucunun KENDİ dikey ekseni
    {"tip": "uc_dikey", "mm": 12.5}       # (PLC'de j4) — ana Z'den ayrı
    {"tip": "goz",    "ad": "s2", "dolu": false}   # tohumluk gözünü işaretle

`goz` adımı HAREKET ETMİYOR; yalnız tohumluk gözünün dolu/boş durumunu
kalıcı olarak yazıyor. Ekim dizisinde vakum açılıp tohum tutulduktan
hemen sonra geliyor. Adım sırasına göre bir "göz haritası" tutmak yerine
adımın kendisine yazılmasının sebebi: dizi birleştirilip uzatıldığında
indeks kayar, adımın içindeki ad kaymaz.

Hepsi mevcut komutları çağırıyor; yeni bir hareket yolu yok.
"""

from __future__ import annotations

import time
from typing import Any, Callable

AZAMI_BEKLEME = 600.0        # tek adımda en fazla 10 dakika
AZAMI_TEKRAR = 1000          # sonsuz döngü yok; bkz. `tekrar` doğrulaması


def _sayi(deger, varsayilan=0.0):
    try:
        return float(deger)
    except (TypeError, ValueError):
        return varsayilan


#: Röle komutundan sonra kartın onayı için beklenen süre. Kart
#: OLCUM_ARALIGI_MS = 2000 ile satır bastığı için iki aralık + pay.
ROLE_DOGRULAMA_SN = 5.0


class DiziHatasi(Exception):
    """Dizi başlatılamadı ya da bir adım başarısız oldu."""


class Dizi:
    def __init__(self, plc: Any, uclar: Any, arduino_komut: Callable[[str], None],
                 gunluk_cb: Callable[[str, str], None] | None = None,
                 role_durum: Callable[[str], Any] | None = None) -> None:
        self.plc = plc
        self.uclar = uclar
        self.arduino_komut = arduino_komut
        #: Kartın BİLDİRDİĞİ röle durumu: ad -> 1/0/None. `None` =
        #: "kart söylemedi" (henüz VERI satırı gelmedi ya da alan yok).
        #: Verilmezse doğrulama atlanıyor ve bu GÜNLÜĞE yazılıyor —
        #: sessizce doğrulamadan geçmek, doğrulanmış gibi görünürdü.
        self.role_durum = role_durum
        #: Bu dizinin açtığı ve henüz kapatmadığı röleler.
        self._acik_roleler: set[str] = set()
        #: Gözden alınmış ama henüz toprağa bırakılmamış tohumun gözü.
        #: Dizi burada kesilirse o tohum "havada" kalıyor ve kullanıcının
        #: hangi göze bakacağını bilmesi gerekiyor.
        self._asili_goz: str | None = None
        self.gunluk_cb = gunluk_cb or (lambda m, s="bilgi": None)
        self.durum: dict[str, Any] = {
            "calisiyor": False, "ad": "", "adim": 0, "toplam": 0,
            "aciklama": "", "hata": "", "tekrar": 0, "tur": 0,
        }

    # --- adım yürütücüleri ---
    def _adim_calistir(self, adim: dict[str, Any], hiz: float) -> str:
        tip = str(adim.get("tip", ""))

        if tip == "nokta":
            ad = adim.get("ad") or "nokta"
            self.plc.git_senkron(adim.get("x"), adim.get("y"), adim.get("z"), hiz)
            return f"'{ad}' konumuna gidildi"

        if tip == "bekle":
            saniye = max(0.0, min(AZAMI_BEKLEME, float(adim.get("saniye", 1))))
            # Bölünmüş bekleme: tek bir uzun sleep, "Durdur"a saniyelerce
            # sağır kalırdı.
            bitis = time.time() + saniye
            while time.time() < bitis:
                if self.plc.kesildi_mi():
                    raise DiziHatasi("Dizi durduruldu")
                time.sleep(0.1)
            return f"{saniye:.0f} saniye beklendi"

        if tip == "role":
            role = str(adim.get("ad", ""))
            if role not in ("su_pompasi", "hava_pompasi"):
                raise DiziHatasi(f"Bilinmeyen röle: '{role}'")
            durum = 1 if adim.get("durum") else 0
            self.arduino_komut(f"ROLE {role} {durum}")
            self._role_dogrula(role, durum)
            # Dizinin AÇTIĞI röleler izleniyor: dizi yarıda kesilirse
            # kapatma adımı hiç çalışmıyor ve röle açık kalıyor.
            if durum:
                self._acik_roleler.add(role)
            else:
                self._acik_roleler.discard(role)
                # Hava pompası kapandı = vakum bırakıldı = tohum düştü.
                # Buradan sonra "havada tohum" uyarısı yanlış olurdu.
                if role == "hava_pompasi":
                    self._asili_goz = None
            return f"{role} {'açıldı' if durum else 'kapandı'}"

        if tip == "goz":
            # Tohumluk gözünün durumunu yazar. Hareket yok, dosya yazma var:
            # göz boşaldığı ANDA kalıcı olmalı, dizinin sonunu beklerse
            # yarıda kesilen bir dizi gözü dolu gösterir ve bir sonraki
            # ekim boş göze iner.
            ad = str(adim.get("ad", "") or "")
            dolu = bool(adim.get("dolu"))
            sonuc = self.uclar.goz_isaretle(ad, dolu, adim.get("tohum"))
            if sonuc is None:
                raise DiziHatasi(f"Tohumluk gözü bulunamadı: '{ad}'")
            self._asili_goz = None if dolu else ad
            return f"'{ad}' gözü {'dolu' if dolu else 'BOŞ'} işaretlendi"

        if tip == "uc_dikey":
            # TOHUM UCUNUN KENDİ DİKEY EKSENİ (PLC'de j4). Ana Z bütün
            # başları birden indiriyor; bu adım yalnız tohum ucunu indirip
            # kaldırıyor — tohum alırken ve tohumu toprağa bırakırken.
            #
            # EKSEN KALİBRE DEĞİLSE ADIM ATLANIYOR, dizi kırılmıyor.
            # Kalibrasyon girilmeden sürmek "yanlış mesafe gitmek" demek;
            # atlamak ise makinenin bugünkü davranışı (her şeyi ana Z
            # yapıyor). Sessiz değil: günlükte sebebi yazıyor.
            if not self.plc.t_kalibre_mi():
                return "tohum ucu ekseni kalibre değil — adım atlandı"
            if adim.get("yukari"):
                self.plc.t_git(yukari=True)
                return "tohum ucu yukarı"
            mm = adim.get("mm")
            if mm in (None, ""):
                raise DiziHatasi("uc_dikey adımında mm ya da yukari gerekiyor")
            self.plc.t_git(float(mm))
            return f"tohum ucu {float(mm):.1f} mm"

        raise DiziHatasi(f"Bilinmeyen adım tipi: '{tip}'")

    # --- koşucu ---
    def _isci(self, ad: str, adimlar: list[dict[str, Any]], tekrar: int, hiz: float) -> None:
        self.durum.update(calisiyor=True, ad=ad, hata="", adim=0,
                          toplam=len(adimlar), tekrar=tekrar, tur=0)
        try:
            for tur in range(tekrar):
                self.durum["tur"] = tur + 1
                for sira, adim in enumerate(adimlar, start=1):
                    if self.plc.kesildi_mi():
                        raise DiziHatasi("Dizi durduruldu")
                    self.durum.update(adim=sira, aciklama=self._ozet(adim))
                    self.gunluk_cb(
                        f"Dizi '{ad}' {sira}/{len(adimlar)}"
                        + (f" (tur {tur + 1}/{tekrar})" if tekrar > 1 else "")
                        + f": {self._ozet(adim)}", "bilgi")
                    sonuc = self._adim_calistir(adim, hiz)
                    self.durum["aciklama"] = sonuc
            self.gunluk_cb(f"Dizi '{ad}' tamamlandı", "bilgi")
            self.durum["aciklama"] = "tamamlandı"
        except Exception as hata:
            # Hata sessizce yutulmuyor: dizi durur, sebep panelde kalır.
            self.durum["hata"] = str(hata)
            self.gunluk_cb(
                f"Dizi '{ad}' {self.durum['adim']}. adımda DURDU: {hata}", "hata")
            if self._asili_goz:
                # Kullanıcı hangi gözün tohumunun boşa gittiğini bilmeli:
                # göz artık boş yazılı ama tohum toprağa girmedi.
                self.gunluk_cb(
                    f"UYARI: '{self._asili_goz}' gözünden alınan tohum toprağa "
                    f"bırakılmadan dizi durdu. Göz BOŞ işaretlendi; tohum uçta "
                    f"ya da yolda. Gözü yeniden doldurup panelden 'dolu' "
                    f"işaretleyin.", "hata")
            try:
                self.plc.dur()
            except Exception:
                pass
        finally:
            self._roleleri_kapat()
            self._asili_goz = None
            self.durum["calisiyor"] = False

    def _role_dogrula(self, role: str, beklenen: int) -> None:
        """Kart komutu GERÇEKTEN uyguladı mı — VERI satırından okuyor.

        NİYE EKLENDİ. `arduino_komut` yalnız seri porta yazıyor; port açık
        olduğu sürece yazma başarılı sayılıyor. Sahada bunun bedeli
        ödendi: kartın sketch'i `setup()` içinde takılı kalmıştı, `loop()`
        hiç çalışmıyordu, dolayısıyla hiçbir ROLE komutu yürütülmedi —
        ama dizi bütün adımları "başarılı" sayıp panele "sulama
        tamamlandı" yazdı. Pompa bütün o süre boyunca kendi hâlindeydi.
        Yazmanın başarılı olması, kartın komutu gördüğü anlamına gelmiyor.

        NEYİ DOĞRULUYOR, NEYİ DOĞRULAMIYOR. Kart her ölçüm satırında
        `r_su_pompasi` / `r_hava_pompasi` alanlarını yolluyor ve bunlar
        `roleYaz` içinde ayarlanıyor — yani "kart komutu aldı ve pini
        sürdü" demek. SUYUN AKTIĞINI göstermiyor: röle kartının
        polaritesi ya da NO/NC ucu yanlışsa pin doğru sürülür ama pompa
        ters çalışır. Akış ölçümü yok; olsaydı burada o okunurdu.

        SÜRE. Kart `OLCUM_ARALIGI_MS = 2000` ile satır basıyor, yani en
        kötü durumda bir sonraki satır 2 saniye sonra. İki aralık + pay =
        5 saniye; altında kalan bir sınır, sağlıklı bir kartı hatalı
        gösterirdi.
        """
        if self.role_durum is None:
            self.gunluk_cb(
                f"UYARI: {role} komutu doğrulanmadı — kart durumu okunamıyor",
                "hata")
            return
        bitis = time.time() + ROLE_DOGRULAMA_SN
        son: Any = None
        while time.time() < bitis:
            son = self.role_durum(role)
            if son is not None and int(son) == beklenen:
                return
            time.sleep(0.2)
        istenen = "açık" if beklenen else "kapalı"
        if son is None:
            raise DiziHatasi(
                f"{role}: kart durum bildirmiyor ({ROLE_DOGRULAMA_SN:.0f} sn "
                f"beklendi). Kart ölçüm satırı basmıyor olabilir — "
                f"ajan/seri_tara.py ile bakın.")
        raise DiziHatasi(
            f"{role}: '{istenen}' komutu verildi ama kart hâlâ "
            f"'{'açık' if int(son) else 'kapalı'}' bildiriyor "
            f"({ROLE_DOGRULAMA_SN:.0f} sn beklendi).")

    def _roleleri_kapat(self) -> None:
        """Dizinin açık bıraktığı röleleri kapatır.

        NEDEN GEREKLİ: sulama dizisi "pompa aç → bekle → pompa kapa"
        şeklinde. Bekleme sırasında dizi durdurulursa (operatör, hata ya da
        yasak bölge) döngü kesiliyor ve KAPATMA adımı hiç çalışmıyor —
        `plc.dur()` yalnızca hareketi durduruyor. Su pompası için bu, kimse
        başında değilken akmaya devam eden bir hortum demek.

        Acil durdurma röleleri zaten kapatıyor; eksik olan normal duruştu.
        """
        for role in sorted(self._acik_roleler):
            try:
                self.arduino_komut(f"ROLE {role} 0")
                # BURADA DA DOĞRULANIYOR ama hata YÜKSELTİLMİYOR: bu ağ
                # zaten bir kesilmenin ardından çalışıyor ve istisna
                # atmak asıl hatayı gölgeler. Doğrulama sonucu günlüğe
                # geçiyor; kapanmayan bir pompa görülmesi gereken şey.
                self._role_dogrula(role, 0)
                self.gunluk_cb(f"Dizi bitti/kesildi — {role} kapatıldı", "bilgi")
            except Exception as hata:
                # Yutmuyoruz: kapatılamayan bir pompa görülmesi gereken bir şey.
                self.gunluk_cb(f"UYARI: {role} kapatılamadı: {hata}", "hata")
        self._acik_roleler.clear()

    @staticmethod
    def _ozet(adim: dict[str, Any]) -> str:
        tip = adim.get("tip")
        if tip == "nokta":
            return (f"{adim.get('ad', 'nokta')} → X{float(adim.get('x', 0)):.0f} "
                    f"Y{float(adim.get('y', 0)):.0f} Z{float(adim.get('z', 0)):.0f}")
        if tip == "bekle":
            return f"{adim.get('saniye', 0)} sn bekle"
        if tip == "role":
            return f"{adim.get('ad')} {'aç' if adim.get('durum') else 'kapat'}"
        if tip == "goz":
            return f"göz {adim.get('ad')}: {'dolu' if adim.get('dolu') else 'boş'}"
        if tip == "uc_dikey":
            return ("tohum ucu yukarı" if adim.get("yukari")
                    else f"tohum ucu {_sayi(adim.get('mm')):.1f} mm")
        return str(tip)

    def baslat(self, ad: str, adimlar: list[dict[str, Any]], tekrar: int = 1,
               hiz: float | None = None) -> str:
        if self.durum["calisiyor"]:
            raise DiziHatasi("Bir dizi zaten çalışıyor")
        if self.plc.acil_mandal["acik"]:
            # Acil durdurma mandalı temizlenmeden yeniden başlatma yok.
            raise DiziHatasi("ACİL DURDURMA mandallı — önce temizleyin")
        if not adimlar:
            raise DiziHatasi("Dizide adım yok")
        # Sonsuz tekrar bilerek yok: uzaktan çalışan, kimsenin başında
        # olmadığı bir makinede "sonsuza kadar" tehlikeli bir varsayılan.
        tekrar = max(1, min(AZAMI_TEKRAR, int(tekrar or 1)))

        self.plc.harici_is_baslat(
            "program dizisi",
            lambda: self._isci(ad, adimlar, tekrar, float(hiz or self.plc.hiz)))
        return f"'{ad}' başlatıldı — {len(adimlar)} adım" + (f", {tekrar} tur" if tekrar > 1 else "")

    def durdur(self) -> str:
        self.durum["hata"] = self.durum["hata"] or "operatör durdurdu"
        return self.plc.dur()

    def hata_temizle(self) -> str:
        """Son hata kaydını siler. Diziyi başlatmıyor, durdurmuyor.

        NEDEN GEREKLİ. `durum["hata"]` yalnız YENİ bir dizi başlayınca
        temizleniyordu (bkz. `_isci`), başka hiçbir yol yoktu. Paneldeki
        uyarı şeridi bu yüzden kalıcı oluyor ve ajan yeniden başlatılmadan
        gitmiyordu. Üstelik `durdur()` hatayı temizlemiyor, BOŞSA yazıyor —
        yani durdurmak, silinemeyen bir uyarı üretiyordu.

        ÇALIŞAN DİZİYİ ETKİLEMİYOR. Dizi sürerken hata zaten boş; sürmeyen
        bir dizinin geçmiş hatasını silmek hiçbir şeyi serbest
        bırakmıyor — `acil_temizle`den farkı bu, o mandalı açıp hareketi
        yeniden mümkün kılıyor. Olay defterindeki kayıt da duruyor, yani
        bilgi kaybolmuyor, yalnız uyarı kapanıyor.
        """
        if self.durum["calisiyor"]:
            return "Dizi sürüyor — temizlenecek bir uyarı yok"
        if not self.durum["hata"]:
            return "Zaten temiz"
        self.durum["hata"] = ""
        return "Dizi uyarısı temizlendi"
