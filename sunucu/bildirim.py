"""Bahçeden e-posta bildirimi — "bitkiler sulandı", "havuçlar hasada hazır".

HESAP BURADA YAPILMIYOR. Susama ve hasat kararı `_bahce_veri()`nin
çıktısından, sulama olay defterinden (`bitki_olay`), sabah metni
`rapor.metin_uret`ten geliyor. Burası yalnız "ne DEĞİŞTİ ve haber
verildi mi" sorusunu tutuyor.

DEĞİŞİNCE HABER VERİYOR, HER TURDA DEĞİL. Hasada hazır bir havuç günlerce
hazır kalıyor; her dakika posta atmak kutuyu ve gönderim hakkını bitirirdi.
Haber verilenler DOSYADA: sunucu yeniden başlayınca aynı haber tekrar
gitmesin.

GÖNDERİLEMEYEN HABER KAYBOLMUYOR: işaret ancak posta kabul edilince
konuyor, olmadıysa on dakika sonra yeniden deneniyor.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import tempfile
import threading
import time
from typing import Any, Callable

import depo
import kimlik
import posta
import rapor

logger = logging.getLogger(__name__)

TARAMA_SN = 60.0
#: Sulama dizisi kuyruktan parça parça geliyor; son damgadan bu kadar sessiz
#: geçince HEPSİ tek postada toplanıyor.
SULAMA_SESSIZLIK_SN = 600.0
#: Kısa kopmalar (yeniden başlatma, ağ) haber değil.
KOPUK_SN = 900.0
#: Ölçüm eşiğin çevresinde gidip gelirse aynı bitki için tekrar tekrar
#: "susadı" yazılmasın.
SUSAMA_ARA_SN = 12 * 3600.0
YENIDEN_DENE_SN = 600.0
#: Beklenmedik bir döngü posta yağdırmasın; Gmail'in günlük sınırı da var.
GUNLUK_AZAMI = 30

TURLER = {"sulama": "Sulama yapıldı", "hasat": "Hasada hazır bitkiler",
          "susama": "Susayan bitkiler", "makine": "Acil durdurma, yarıda kalan iş, bağlantı kopması",
          "sabah": "Günlük sabah özeti"}

_KILIT = threading.RLock()
_d: dict[str, Any] | None = None
_bekle_ts = 0.0
_son_hata = ""


def _yol() -> str:
    veri = os.environ.get("VERI_YOLU")
    return os.path.join(os.path.dirname(veri) or "." if veri
                        else os.path.dirname(os.path.abspath(__file__)), "bildirim.json")


def _veri() -> dict[str, Any]:
    global _d
    with _KILIT:
        if _d is None:
            _d = {}
            try:
                with open(_yol(), encoding="utf-8") as f:
                    _d = json.load(f)
            except FileNotFoundError:
                pass
            except (OSError, ValueError):
                logger.exception("bildirim.json okunamadı, varsayılanla sürüyor")
            _d.setdefault("adres", "")
            _d.setdefault("saat", 8)
            _d["acik"] = {t: bool((_d.get("acik") or {}).get(t, True)) for t in TURLER}
            # İlk kurulumda geçmiş sulamalar haber sayılmasın.
            _d.setdefault("sulama_ts", time.time())
            for a in ("hasat", "susama", "gun"):
                _d.setdefault(a, {})
            _d.setdefault("sabah_gun", "")
        return _d


def _yaz() -> None:
    with _KILIT:
        yol = _yol()
        f = tempfile.NamedTemporaryFile("w", encoding="utf-8", delete=False,
                                        dir=os.path.dirname(yol) or ".",
                                        prefix=".bildirim-", suffix=".tmp")
        with f:
            json.dump(_veri(), f, ensure_ascii=False, indent=1)
        os.replace(f.name, yol)


def alici() -> str:
    """Yazılı adres; boşsa ilk etkin yöneticinin giriş adresi."""
    if _veri()["adres"]:
        return _veri()["adres"]
    return next((k["eposta"] for k in kimlik.kullanicilar()
                 if k["rol"] == "yonetici" and k["aktif"]), "")


def _gonder(konu: str, metin: str) -> bool:
    global _bekle_ts, _son_hata
    d, bugun = _veri(), time.strftime("%Y-%m-%d")
    adet = d["gun"].get(bugun, 0)
    if adet >= GUNLUK_AZAMI:
        _son_hata = f"Bugünkü {GUNLUK_AZAMI} posta sınırı doldu; yarın sürecek."
        _bekle_ts = time.time() + YENIDEN_DENE_SN
        return False
    try:
        posta.gonder(alici(), konu, f"{metin}\n\nPanel: {kimlik.PANEL_ADRESI}\n"
                     "Bildirimleri Ayarlar > E-posta bildirimleri bölümünden değiştirebilirsiniz.\n")
    except Exception as hata:                                # noqa: BLE001
        logger.exception("Bildirim gönderilemedi: %s", konu)
        _son_hata = f"Son bildirim gönderilemedi: {hata}"
        _bekle_ts = time.time() + YENIDEN_DENE_SN
        return False
    d["gun"] = {bugun: adet + 1}
    _son_hata = ""
    logger.info("Bildirim gönderildi: %s", konu)
    return True


def _sulamalar(sonra: float) -> list[Any]:
    try:
        return depo.baglan().execute(
            "SELECT ts, ad FROM bitki_olay WHERE tip='sula' AND ts>? ORDER BY ts",
            (sonra,)).fetchall()
    except Exception:                                        # noqa: BLE001
        return []               # tablo ilk sulamada kuruluyor


def tara(bahce_veri: Callable[[], dict[str, Any]],
         anlik: Callable[[], tuple[dict[str, Any], dict[str, Any]]],
         bellek: dict[str, Any]) -> None:
    """Bir tur. `bellek`: yalnız çalışırken anlamlı olan makine hâli."""
    simdi = time.time()
    durum, olcum = anlik()
    if durum.get("bagli"):
        bellek["bagli_ts"] = simdi
    if not posta.hazir() or simdi < _bekle_ts or not alici():
        return
    d = _veri(); acik = d["acik"]
    once = json.dumps(d, sort_keys=True)
    bahce = bahce_veri()
    bitkiler = [b for b in bahce.get("bitkiler") or [] if b.get("ad")]
    adla = {str(b["ad"]): b for b in bitkiler}

    # SULAMA
    yeni = _sulamalar(d["sulama_ts"])
    if yeni and simdi - yeni[-1]["ts"] >= SULAMA_SESSIZLIK_SN:
        ne = rapor._turlere_gore([adla.get(a, {"ad": a})
                                  for a in dict.fromkeys(str(s["ad"]) for s in yeni)])
        saat = time.strftime("%H:%M", time.localtime(yeni[0]["ts"]))
        if not acik["sulama"] or _gonder(
                f"🚿 Sulandı: {ne}",
                f"Saat {saat} itibarıyla şu bitkiler sulandı: {ne}.\n\n"
                "Not: Makinede su akış sensörü yok. Bu haber sulama işinin "
                "başladığını söyler; suyun aktığını ölçmez."):
            d["sulama_ts"] = yeni[-1]["ts"]

    # HASAT — anahtar ekim tarihini de taşıyor: aynı yere yeniden ekilen
    # bitki için haber yeniden verilsin.
    hazir = {f"{b['ad']}|{b.get('ekim')}": b for b in bitkiler if b.get("hasat")}
    haber = [k for k in hazir if k not in d["hasat"]]
    if haber:
        ne = rapor._turlere_gore([hazir[k] for k in haber])
        if not acik["hasat"] or _gonder(
                f"🧺 Hasada hazır: {ne}",
                f"{ne} hasada hazır görünüyor.\n\n"
                + "\n".join(f"- {hazir[k].get('tur_ad') or hazir[k]['ad']} ({hazir[k]['ad']}): "
                            f"{hazir[k].get('hasat_gerekce') or ''}" for k in haber[:20])
                + "\n\nKarar ekim tarihine dayanıyor; toplamadan önce gözle bakın."):
            d["hasat"].update({k: simdi for k in haber})
    var = {f"{b['ad']}|{b.get('ekim')}" for b in bitkiler}
    d["hasat"] = {k: v for k, v in d["hasat"].items() if k in var}

    # SUSAMA — yalnız ÖLÇÜLMÜŞ olan. Geçen süreye dayanan tahmin sabah
    # özetinde, tahmin olduğu yazılarak geçiyor.
    susuz = [b for b in bitkiler if b.get("susadi") and b.get("su_kanit") == "olculen"
             and simdi - d["susama"].get(str(b["ad"]), 0) > SUSAMA_ARA_SN]
    if susuz:
        ne = rapor._turlere_gore(susuz)
        if not acik["susama"] or _gonder(
                f"💧 Susadı: {ne}",
                f"Toprak nemi eşiğin altında: {ne}.\n\n"
                + "\n".join(f"- {b.get('tur_ad') or b['ad']} ({b['ad']}): {b.get('su_gerekce') or ''}"
                            for b in susuz[:20])):
            d["susama"].update({str(b["ad"]): simdi for b in susuz})
    d["susama"] = {k: v for k, v in d["susama"].items() if simdi - v < SUSAMA_ARA_SN}

    # MAKİNE
    acil = durum.get("acil") or {}
    hata = str((durum.get("dizi") or {}).get("hata") or "")
    kopuk = simdi - bellek["bagli_ts"] > KOPUK_SN
    for ad, var_mi, konu, metin in (
            ("acil", bool(acil.get("acik")), "🛑 Acil durdurma devrede",
             f"Makine acil durdurmada. Neden: {acil.get('neden') or 'bildirilmedi'}."),
            ("dizi", hata, "⚠️ İş yarıda kaldı", f"Çalışan iş durdu: {hata}"),
            ("kopuk", kopuk, "⚠️ Robotla bağlantı koptu",
             "Robottan 15 dakikadır haber alınamıyor. Bu sürede sulama yapılmaz.")):
        if var_mi and bellek.get(ad) != var_mi:
            if acik["makine"] and not _gonder(konu, metin):
                continue
        if ad == "kopuk" and bellek.get(ad) and not var_mi and acik["makine"]:
            if not _gonder("✅ Robot yeniden bağlandı", "Robotla bağlantı geri geldi."):
                continue
        bellek[ad] = var_mi

    # SABAH ÖZETİ — saatinden sonraki ilk turda, günde bir. Üç saatten geç
    # kalındıysa (sunucu kapalıydı) "Günaydın" yazmanın anlamı yok.
    y = time.localtime(simdi); bugun = time.strftime("%Y-%m-%d", y)
    if acik["sabah"] and d["sabah_gun"] != bugun and d["saat"] <= y.tm_hour < d["saat"] + 3:
        if _gonder("🌿 Bahçenizin sabah özeti", rapor.metin_uret(bahce, durum, olcum, simdi)):
            d["sabah_gun"] = bugun

    if json.dumps(d, sort_keys=True) != once:
        _yaz()


async def dongu(bahce_veri, anlik) -> None:
    bellek: dict[str, Any] = {"bagli_ts": time.time()}
    while True:
        await asyncio.sleep(TARAMA_SN)
        try:
            await asyncio.to_thread(tara, bahce_veri, anlik, bellek)
        except Exception:                                    # noqa: BLE001
            logger.exception("Bildirim taraması başarısız")


def yonlendirici_kur(parola_dogrula, rol_dogrula):
    from fastapi import APIRouter, HTTPException, Query

    yon = APIRouter()

    def goruntu() -> dict[str, Any]:
        d = _veri()
        return {"adres": d["adres"], "alici": alici(), "saat": d["saat"], "acik": d["acik"],
                "turler": TURLER, "posta_hazir": posta.hazir(), "hata": _son_hata}

    @yon.get("/api/bildirim")
    def oku(jeton: str = Query(default="")):
        parola_dogrula(jeton)
        return goruntu()

    @yon.post("/api/bildirim")
    def kaydet(govde: dict[str, Any], jeton: str = Query(default="")):
        parola_dogrula(jeton)
        rol_dogrula("yonetici", "Bildirim ayarı")
        adres = str(govde.get("adres") or "").strip()
        try:
            adres = kimlik._eposta_duzelt(adres) if adres else ""
            saat = int(govde.get("saat", 8))
        except kimlik.KimlikHatasi as h:
            raise HTTPException(400, str(h))
        except (TypeError, ValueError):
            raise HTTPException(400, "Saat 0-23 arasında olmalı")
        if not 0 <= saat <= 23:
            raise HTTPException(400, "Saat 0-23 arasında olmalı")
        with _KILIT:
            d = _veri()
            d["adres"], d["saat"] = adres, saat
            d["acik"] = {t: (govde.get("acik") or {}).get(t) is True for t in TURLER}
            _yaz()
        return goruntu()

    @yon.post("/api/bildirim/dene")
    def dene(jeton: str = Query(default="")):
        parola_dogrula(jeton)
        rol_dogrula("yonetici", "Deneme postası")
        if not posta.hazir():
            raise HTTPException(503, "Makinede e-posta gönderimi henüz kurulmamış (PAROLA-SIFIRLAMA.md)")
        if not alici():
            raise HTTPException(400, "Önce bir e-posta adresi yazın")
        if not _gonder("🌱 FİLİZ deneme bildirimi", "Bahçe bildirimleri bu adrese gelecek."):
            raise HTTPException(502, _son_hata)
        _yaz()
        return {"ok": True, "alici": alici()}

    return yon
