# Paneli internete açma — Cloudflare Tunnel

`filizrobot.com` üzerinden panele dışarıdan erişim. Tailscale'in yerini
alıyor; isterse yedek olarak kalabilir.

**Sıra önemli.** Güvenlik ayarları tünelden ÖNCE yapılıyor. Tersi,
makineyi korumasız bir pencerede internete bırakmak demek — port
tarayıcıları açık bir hedefi saatler içinde buluyor ve buradaki hedef bir
web sitesi değil, pompa ve motorlar.

---

## 0. Neden tünel, neden port açmıyoruz

`cloudflared` Pi'den **dışarı doğru** bağlanıyor. Modemde açık hiçbir
kapı kalmıyor, ev IP'si ifşa olmuyor ve CGNAT arkasında da çalışıyor —
Türkiye'de birçok fiber bağlantıda sabit genel IP yok, port yönlendirme
zaten mümkün olmuyor. HTTPS sertifikası da kendiliğinden geliyor.

---

## 1. Alan adını Cloudflare'e bağla

1. `dash.cloudflare.com` → ücretsiz hesap aç.
2. **Add a site** → `filizrobot.com` → **Free** planı seç.
3. Cloudflare iki ad sunucusu veriyor (`xxx.ns.cloudflare.com` gibi).
4. turkticaret.net paneline gir → alan adının **ad sunucularını** o
   ikisiyle değiştir.
5. Yayılması 10 dakika ile birkaç saat sürüyor. Cloudflare panelinde
   alan adı **Active** olunca devam et.

---

## 2. Güvenlik ayarları — TÜNELDEN ÖNCE

### 2a. Hesaplar açılmış olmalı

```bash
cd ~/farmbot/sunucu && set -a && . ./ortam && set +a && python3 kimlik.py liste
```

Liste boşsa panel hâlâ eski tek parolayla açılıyor demektir ve internete
çıkmaya hazır değil. En az bir **yönetici** hesabı olmalı:

```bash
cd ~/farmbot/sunucu && set -a && . ./ortam && set +a && python3 kimlik.py ekle birgul@filizrobot.com --rol yonetici
```

### 2b. Ortam değişkenleri

`sunucu/ortam` dosyasına üç satır ekleniyor:

```bash
printf '%s\n' 'KIMLIK_GUVENLI_CEREZ=1' 'CF_TUNEL=1' | sudo tee -a ~/farmbot/sunucu/ortam >/dev/null && sudo grep -c . ~/farmbot/sunucu/ortam
```

- **`KIMLIK_GUVENLI_CEREZ=1`** — oturum çerezine `Secure` bayrağı koyuyor,
  yani çerez yalnız HTTPS üzerinden gidiyor. Tünelden önce açılırsa panel
  düz HTTP'de açılmaz; o yüzden tam bu adımda.
- **`CF_TUNEL=1`** — giriş günlüğüne gerçek istemci adresini yazdırıyor
  (`CF-Connecting-IP`). Olmadan bütün girişler `127.0.0.1` görünür ve
  denetim kaydı işe yaramaz hâle gelir. Bayrak tünel dışında bilerek
  kapalı: başlık istemciden gelir ve doğrudan erişilebilen bir sunucuda
  uydurulabilir.

### 2c. Eski jeton kapanmış olmalı

`PANEL_PAROLA` hesap açıldığı anda zaten geçersiz oluyor. `KIMLIK_ESKI_JETON`
diye bir satır varsa **silinmeli** — o, geçiş dönemi içindi.

```bash
sudo sed -i '/^KIMLIK_ESKI_JETON=/d' ~/farmbot/sunucu/ortam; sudo systemctl restart farmbot-sunucu; sleep 3; systemctl is-active farmbot-sunucu
```

---

## 3. cloudflared kurulumu

```bash
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null && echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" | sudo tee /etc/apt/sources.list.d/cloudflared.list >/dev/null && sudo apt update && sudo apt install -y cloudflared && cloudflared --version
```

Depo olarak ekleniyor ki `unattended-upgrades` onu da güncelleyebilsin —
ağ bileşenlerinin güncel kalması önemli.

### Hesaba bağla

```bash
cloudflared tunnel login
```

Ekrana bir adres yazıyor. Onu tarayıcıda aç, Cloudflare hesabına gir ve
`filizrobot.com` için yetki ver. Sertifika `~/.cloudflared/cert.pem`'e
iniyor.

### Tüneli oluştur

```bash
cloudflared tunnel create filiz && cloudflared tunnel list
```

Çıktıdaki **tünel kimliğini** (UUID) not et.

---

## 4. Yapılandırma

```bash
mkdir -p ~/.cloudflared && cat > ~/.cloudflared/config.yml <<'YAPI'
# Tunel kimligini `cloudflared tunnel list` veriyor.
tunnel: BURAYA-TUNEL-KIMLIGI
credentials-file: /home/batupi/.cloudflared/BURAYA-TUNEL-KIMLIGI.json

ingress:
  # Panel. Sunucu 127.0.0.1'de dinliyor; cloudflared ona oradan baglaniyor,
  # yani uygulama disaridan dogrudan erisilebilir DEGIL.
  - hostname: panel.filizrobot.com
    service: http://127.0.0.1:8000
  # Eslesmeyen her sey reddediliyor. Bu satir ZORUNLU ve sondaki yakalayici:
  # olmazsa cloudflared baslamaz.
  - service: http_status:404
YAPI
echo "config.yml yazildi — tunel kimligini elle degistirmeyi unutma"
```

İki yerdeki `BURAYA-TUNEL-KIMLIGI` yazısını gerçek UUID ile değiştir.

**Neden `panel.` alt alanı:** kök alan (`filizrobot.com`) ileride ürün
tanıtım sitesine kalsın. BİGG ekinde ve cihaz etiketinde o adres
görünecek.

### DNS kaydını oluştur

```bash
cloudflared tunnel route dns filiz panel.filizrobot.com
```

### Servis olarak kur

```bash
sudo cloudflared service install && sudo systemctl enable --now cloudflared && sleep 5 && systemctl is-active cloudflared && journalctl -u cloudflared -n 10 --no-pager
```

---

## 5. Doğrulama

```bash
curl -s -o /dev/null -w "panel: %{http_code}\n" https://panel.filizrobot.com/saglik; curl -s https://panel.filizrobot.com/api/kimlik/ben
```

`saglik: 200` ve `{"kullanici":null,"hesap_var":true}` beklenen çıktı —
yani sayfa açılıyor ama giriş yapılmamış.

Tarayıcıdan `https://panel.filizrobot.com` aç: giriş ekranı gelmeli,
adres çubuğunda kilit görünmeli. Giriş yaptıktan sonra günlükte gerçek
adresin yazdığını doğrula:

```bash
journalctl -u farmbot-sunucu -n 20 --no-pager | grep -i "giriş"
```

`127.0.0.1` yerine gerçek bir IP görmelisin. Görmüyorsan `CF_TUNEL=1`
eksiktir.

---

## 6. İkinci katman (önerilir)

**Cloudflare Access**, panele ulaşmadan önce e-posta doğrulaması
istiyor — 50 kullanıcıya kadar ücretsiz. Uygulamadaki hesap düzeninin
yerine geçmiyor, önüne geçiyor: paneli hiç görmeden elenen bir saldırgan,
uygulamadaki bir açığı hiç deneyemez.

Cloudflare panelinde **Zero Trust → Access → Applications → Add an
application → Self-hosted**, alan adı `panel.filizrobot.com`, kural olarak
izin verilen e-postaları say.

Makineyi süren bir panel için bu fazladan katman makul; kurulumu birkaç
dakika.

---

## 7. Geri alma

Tünel sorun çıkarırsa:

```bash
sudo systemctl stop cloudflared && sudo systemctl disable cloudflared
```

Panel yerel ağdan ve Tailscale'den erişilebilir olmaya devam ediyor.
Alan adı ve DNS kaydı dursun — yeniden başlatmak tek komut.
