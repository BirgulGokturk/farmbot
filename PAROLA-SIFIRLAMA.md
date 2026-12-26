# Parola sıfırlama e-postası — bir kez kurulacak

Kurulmadan önce giriş ekranındaki "Parolamı unuttum" bunun kurulmadığını
söyler; geri kalan her şey (beni hatırla, parola değiştirme, oturumlar)
kurulum istemez.

## 1. Gönderecek adres için uygulama şifresi

Gmail'de: 2 Adımlı Doğrulama açık olmalı, sonra
`https://myaccount.google.com/apppasswords` → ad: `filiz` → 16 harflik şifre.
Hesabın kendi parolası DEĞİL; buradan tek başına iptal edilebiliyor.

## 2. Pi'de ayarla

```bash
cd ~/farmbot/sunucu && .venv/bin/python kimlik.py posta-kur
```

Şifre ekranda görünmez, `sunucu/ortam` dosyasına yazılır. Sonra:

```bash
sudo systemctl restart farmbot-sunucu
```

## 3. Dene

```bash
cd ~/farmbot/sunucu && set -a && . ./ortam && set +a && .venv/bin/python kimlik.py posta-dene SIZIN@ADRESINIZ
```

## 4. Adresler

`birgul@filizrobot.com` Cloudflare Email Routing ile Gmail'e yönleniyor
(26 Aralık 2026). Yönlendirme bozulursa sıfırlama bağlantısı da gelmez; o
yüzden **Ayarlar → Hesap → Kurtarma e-postası** alanına doğrudan Gmail
adresini yazın. Bahçe haberlerinin adresi ayrı: **Ayarlar → E-posta
bildirimleri**. Panele giremiyorsanız kurtarma adresi Pi'den yazılıyor:

```bash
cd ~/farmbot/sunucu && set -a && . ./ortam && set +a && .venv/bin/python kimlik.py kurtarma GIRIS@ADRESI KURTARMA@ADRESI
```

## E-posta olmadan sıfırlama

```bash
cd ~/farmbot/sunucu && set -a && . ./ortam && set +a && .venv/bin/python kimlik.py parola GIRIS@ADRESI
```

Bağlantı `https://panel.filizrobot.com` adresini gösteriyor. Adres değişirse
`sunucu/ortam`a `PANEL_ADRESI=https://yeni.adres` eklenmeli.
