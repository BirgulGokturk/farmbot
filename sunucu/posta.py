"""E-posta gönderimi — yalnız hesap güvenliği iletileri için.

NEDEN AYRI DOSYA. Kimlik katmanının SMTP'yi bilmesi gerekmiyor; ayar
yoksa `hazir()` False dönüyor ve panel "sıfırlama kurulmamış" diyor.

AYAR `sunucu/ortam` DOSYASINDA, `kimlik.py posta-kur` yazıyor:
  POSTA_SUNUCU, POSTA_PORT, POSTA_KULLANICI, POSTA_PAROLA, POSTA_GONDEREN

YENİ BAĞIMLILIK YOK: `smtplib` standart kütüphanede. Şifresiz SMTP
desteklenmiyor — sıfırlama bağlantısı açık metin gitmemeli.
"""
from __future__ import annotations

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid

logger = logging.getLogger(__name__)


def hazir() -> bool:
    return bool(os.environ.get("POSTA_SUNUCU") and os.environ.get("POSTA_GONDEREN"))


def gonder(kime: str, konu: str, metin: str) -> None:
    """Hata hâlinde istisna fırlatır; yutmak çağıranın kararı."""
    if not hazir():
        raise RuntimeError("E-posta ayarı yok (kimlik.py posta-kur)")
    sunucu = os.environ["POSTA_SUNUCU"]
    port = int(os.environ.get("POSTA_PORT") or 587)
    gonderen = os.environ["POSTA_GONDEREN"]
    ileti = EmailMessage()
    ileti["From"] = formataddr(("FİLİZ", gonderen))
    ileti["To"] = kime
    ileti["Subject"] = konu
    ileti["Date"] = formatdate(localtime=True)
    ileti["Message-ID"] = make_msgid(domain=gonderen.rsplit("@", 1)[-1])
    ileti.set_content(metin)

    baglam = ssl.create_default_context()
    if port == 465:
        b = smtplib.SMTP_SSL(sunucu, port, timeout=20, context=baglam)
    else:
        b = smtplib.SMTP(sunucu, port, timeout=20)
    with b:
        if port != 465:
            b.starttls(context=baglam)      # desteklemiyorsa hata: açık gitmesin
        if os.environ.get("POSTA_KULLANICI"):
            b.login(os.environ["POSTA_KULLANICI"], os.environ.get("POSTA_PAROLA", ""))
        b.send_message(ileti)


def sessiz_gonder(kime: str, konu: str, metin: str) -> bool:
    """Arka planda çağrılan biçim: hata günlüğe düşer, istek bozulmaz."""
    try:
        gonder(kime, konu, metin)
        return True
    except Exception:                                        # noqa: BLE001
        logger.exception("E-posta gönderilemedi (%s)", konu)
        return False
