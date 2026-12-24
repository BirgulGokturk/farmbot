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

## 2. Hesaplar — TÜNELDEN ÖNCE

### 2a. Hesaplar açılmış olmalı

```bash
cd ~/farmbot/sunucu && set -a && . ./ortam && set +a && .venv/bin/python kimlik.py liste
```

Liste boşsa panel hâlâ eski tek parolayla açılıyor demektir ve internete
çıkmaya hazır değil. En az bir **yönetici** hesabı olmalı:

```bash
cd ~/farmbot/sunucu && set -a && . ./ortam && set +a && .venv/bin/python kimlik.py ekle birgul@filizrobot.com --rol yonetici
```

### 2b. Girişin çalıştığını DOĞRULA

Hesap açıldı; gerçekten girilebildiğini internete çıkmadan önce gör.
Yerel ağdan `http://<pi>:8000` adresini aç ve e-posta + parolayla gir.

Çalışmıyorsa burada dur. Panelin girişini internete açtıktan sonra ilk kez
denemek, bozuksa güvensiz bir geri adıma zorlar.

> `Secure` çerez bayrağı (`KIMLIK_GUVENLI_CEREZ=1`) bilerek HENÜZ
> açılmıyor: açılsaydı çerez yalnız HTTPS'te gönderilir ve bu doğrulamayı
> düz HTTP üzerinden yapamazdın. Tünel kurulduktan sonra, 5. bölümde
> açılıyor.

### 2c. Eski jeton kapanmış olmalı

`PANEL_PAROLA` hesap açıldığı anda zaten geçersiz oluyor. `KIMLIK_ESKI_JETON`
diye bir satır varsa **silinmeli** — o, geçiş dönemi içindi.

```bash
sudo sed -i '/^KIMLIK_ESKI_JETON=/d' ~/farmbot/sunucu/ortam; sudo systemctl restart farmbot-sunucu; sleep 3; systemctl is-active farmbot-sunucu
```

---

## 3. Tüneli Cloudflare panelinde oluştur

**Bu bölüm Pi'de değil, tarayıcıda yapılıyor.** Tünel iki türlü kurulabilir:
yapılandırma Pi'de bir dosyada (yerel yönetilen) ya da Cloudflare panelinde
(uzaktan yönetilen). Burada **uzaktan yönetilen** seçiliyor, iki sebeple:

- Pi'de yapılacak iş tek bir komuta iniyor. Yerel yöntem `cloudflared tunnel
  login` ile tarayıcıda yetkilendirme istiyor; başsız bir Pi'de bu, ekrana
  düşen adresi başka bir cihaza taşımak demek.
- Rota değiştirmek (yeni alt alan, farklı port) Pi'ye hiç girmeden
  yapılabiliyor. Uzaktan erişim tek noktaya bağlı kalmıyor.

Bedeli: yapılandırma artık depoda görünmüyor, Cloudflare panelinde duruyor.
Bu dosya onun yerine geçiyor — panelde ne ayarlandıysa aşağıda yazıyor.

### 3a. Tüneli oluştur

Cloudflare panelinde **Networking → Tunnels → Create a tunnel**. Ad: `filiz`.

İşletim sistemi olarak **Debian / arm64** seç. Panel sana jetonu içinde
gömülü **tek bir kurulum komutu** veriyor — onu kopyala. Pi'de çalıştırılacak
tek şey bu.

> Komutu buraya yazmıyorum: içinde hesabına özel bir jeton var ve bu dosya
> depoda duruyor. Panelden kopyala, Pi'ye yapıştır.

### 3b. Rotayı tanımla

Aynı tünelin **Routes** sekmesi → **Add route** → **Published application**:

| alan | değer |
|---|---|
| Subdomain | `panel` |
| Domain | `filizrobot.com` |
| Service URL | `http://localhost:8000` |

**Neden `panel.` alt alanı:** kök alan (`filizrobot.com`) ileride ürün
tanıtım sitesine kalsın. BİGG ekinde ve cihaz etiketinde o adres görünecek.

**Neden `localhost`:** sunucu yalnız makinenin kendi üstünde dinliyor;
`cloudflared` ona oradan bağlanıyor. Yani uygulama dışarıdan DOĞRUDAN
erişilebilir değil — tek kapı tünel.

DNS kaydı bu adımda oluşuyor. Oluşmadıysa **DNS → Records** altında
`panel` adında bir CNAME görünmeli; yoksa elle eklenir.

---

## 4. Pi'de tek komut

**Önce 2. bölümün bittiğinden emin ol.** Bu komut tüneli AÇIYOR; hesaplar
açılmamışsa panel internete tek paylaşılan parolayla çıkmış olur. Sıra
önemli: önce hesaplar, sonra tünel.

3a'da kopyaladığın komutu Pi'de çalıştır. `cloudflared`'i kuruyor, jetonu
yazıyor ve servisi başlatıyor.

Ardından çalıştığını doğrula:

```bash
systemctl is-active cloudflared && sudo systemctl enable cloudflared && journalctl -u cloudflared -n 15 --no-pager
```

`enable` ayrıca veriliyor çünkü kurulum komutu servisi başlatıyor ama her
açılışta başlamasını garanti etmiyor; Pi elektrik kesintisinden sonra
kendi başına dönmeli.

### Giden bağlantı engelliyse

Tünel Pi'den Cloudflare'e **7844** portundan çıkıyor. Ağda kısıtlayıcı bir
güvenlik duvarı varsa önce bunu dene:

```bash
nc -zv region1.v2.argotunnel.com 7844 || echo "7844 KAPALI — ag yoneticisine sor"
```

---

## 5. Güvenlik bayraklarını aç ve doğrula

Tünel ayakta. Şimdi iki bayrak açılıyor — **bu sırada olmalarının sebebi**
ikisinin de HTTPS gerektirmesi:

```bash
printf '%s\n' 'KIMLIK_GUVENLI_CEREZ=1' 'CF_TUNEL=1' | sudo tee -a ~/farmbot/sunucu/ortam >/dev/null && sudo systemctl restart farmbot-sunucu && sleep 3 && systemctl is-active farmbot-sunucu
```

- **`KIMLIK_GUVENLI_CEREZ=1`** — oturum çerezine `Secure` bayrağı koyuyor,
  yani çerez yalnız HTTPS üzerinden gidiyor. Bundan sonra panele düz
  HTTP ile (`http://<pi>:8000`) girilemez; yerel erişim gerekirse bu
  satırı geçici olarak silmek gerekiyor.
- **`CF_TUNEL=1`** — giriş günlüğüne gerçek istemci adresini yazdırıyor
  (`CF-Connecting-IP`). Olmadan bütün girişler `127.0.0.1` görünür ve
  denetim kaydı işe yaramaz hâle gelir. Bayrak tünel dışında bilerek
  kapalı: başlık istemciden gelir ve doğrudan erişilebilen bir sunucuda
  uydurulabilir.

Yeniden başlattıktan sonra `https://panel.filizrobot.com` üzerinden tekrar
gir ve oturumun açık kaldığını gör.

## 6. Doğrulama

Önce yerelden: tünel bir yana, sunucunun kendisi ayakta mı?

```bash
curl -s -o /dev/null -w "yerel: %{http_code}\n" http://127.0.0.1:8000/saglik
```

Sonra dışarıdan:

```bash
curl -s -o /dev/null -w "panel: %{http_code}\n" https://panel.filizrobot.com/saglik; curl -s https://panel.filizrobot.com/api/kimlik/ben
```

Yerel 200 ama dışarısı değilse sorun tünelde; ikisi de değilse sorun
sunucuda. Bu ayrım, günlüğe bakmadan önce nereye bakacağını söylüyor.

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

## 7. İkinci katman (önerilir)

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

## 8. Geri alma

Tünel sorun çıkarırsa iki yol var.

**Pi'ye erişimin varsa:**

```bash
sudo systemctl stop cloudflared && sudo systemctl disable cloudflared
```

**Pi'ye erişimin yoksa** — uzaktan yönetilen tünelin asıl kazancı bu:
Cloudflare panelinde **Networking → Tunnels → filiz → Routes** altından
rotayı sil. Adres saniyeler içinde kapanır; Pi'de hiçbir şey yapmana gerek
kalmaz. Acil bir durumda (panel internete açıkken bir açık fark edildi
gibi) kapatmanın en hızlı yolu budur.

Panel yerel ağdan erişilebilir olmaya devam ediyor. Alan adı ve DNS kaydı
dursun — geri açmak rotayı yeniden eklemekten ibaret.

> Pi'de Tailscale de kuruluydu ama 25 Ağustos'tan beri bağlanmıyor; yedek
> erişim yolu sayma. SSH'ın kalıcı açık olduğundan emin ol:
> `sudo systemctl enable --now ssh`
