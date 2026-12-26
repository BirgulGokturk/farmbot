# FarmBot — Claude için yol haritası

Bu dosya arama süresini kısaltmak için var. Bir şeyi nerede bulacağını
buradan oku, dosyaları taramadan önce.

## Ne olduğu

Raspberry Pi 5 üstünde çalışan bir tarım robotu. Pi, PLC ile **Modbus
TCP** üzerinden konuşuyor (192.168.1.88:502); Arduino sensörleri, Hailo
AI HAT'i ve iki kamerası var. Panel `http://<pi>:8000` adresinde.

Üç parça:

- `ajan/` — donanımla konuşan süreç. PLC, Arduino, kameralar, Hailo.
- `sunucu/` — FastAPI panel sunucusu. Ajanla WebSocket üzerinden konuşuyor.
- `sunucu/static/` — panelin kendisi (tarayıcı tarafı, çerçeve yok, düz JS).

## Nerede ne var

| Soru | Dosya |
|---|---|
| Eksen hareketi, home, bölge denetimi, T ekseni | `ajan/plc.py` |
| Kamera açma, çözünürlük, canlı akış, denetimler | `ajan/kamera.py` |
| Uç kaymaları, tohum hazneleri | `ajan/uclar.py` |
| Komut yönlendirme, durum paketi | `ajan/ajan.py` |
| HTTP uçları, ajanla köprü | `sunucu/main.py` |
| Piksel → milimetre, leke → yatak koordinatı | `sunucu/tespit.py` |
| Yeşil ayıklama (ExG, eşik, morfoloji, bileşen) | `sunucu/goruntu.py` |
| Kamera kalibrasyonu ve harita (homografi) | `sunucu/kalibrasyon.py` |
| AprilTag ile kalibrasyon | `sunucu/etiket.py` |
| Filizlerin yatak koordinatı | `sunucu/filiz.py` |
| Fide türü tanıma (ONNX) ve veri toplama | `sunucu/tanima.py` |
| Sulama, ekim, dikim alanları | `sunucu/sulama.py`, `ekim.py`, `dikim.py` |
| Bitki kartının ek verisi, olay defteri | `sunucu/bitki.py` |
| Zamanlanmış görevler (aralıklı iş) | `sunucu/zamanli.py` |
| Hesap, oturum, parola sıfırlama | `sunucu/kimlik.py`, `sunucu/static/hesap.js` |
| E-posta gönderimi ve bahçe bildirimleri | `sunucu/posta.py`, `bildirim.py`, `static/bildirim.js` |
| Giriş ekranı ve açılış filmi | `sunucu/static/giris.js`, `giris.css`; render: `acilis_filmi/` |
| Panel açılışı, `window.Panel` köprüsü, kalibrasyon tablosu | `sunucu/static/app.js` |
| Panel ortak yardımcıları (`S`, `$`, `komutGonder`, `gunluk`) | `sunucu/static/panel-cekirdek.js` |
| Yatak düzeni: noktalar, tepsi, ızgara, bölge, dikim | `sunucu/static/panel-yatak.js` |
| Uçlar, tohum ucu, uç seçici servo, baş/göz tablosu | `sunucu/static/panel-uclar.js` |
| Kamera seçimi, eğriler, geri alma, tanılar, dizi şeridi | `sunucu/static/panel-durum.js` |
| Kamera sekmesi, yüzen kutular, canlı akış, Hailo | `sunucu/static/panel-kamera.js` |
| Kamera ayar kartları, çözünürlük, denetimler | `sunucu/static/panel-kamera-ayar.js` |
| Sulama hizalama, ekim onayı ve ayarları | `sunucu/static/panel-ekim.js` |
| Ölçüm kanalları, jog, eksen penceresi | `sunucu/static/panel-olcum.js` |
| Grafikler, düzleştirme, ölçüm kartları | `sunucu/static/panel-grafik.js` |
| Servo testi, röleler, durum paketi, WebSocket | `sunucu/static/panel-makine.js` |
| Düğme ve girdi bağlama (hepsi tek yerde) | `sunucu/static/panel-olaylar.js` |
| Bitki kartları sekmesi | `sunucu/static/bitki.js` |
| Zamanlanmış görevler bölümü | `sunucu/static/zamanli.js` |
| 3B/2B sahne çekirdeği, katman sistemi | `sunucu/static/tarla.js` |
| Makinenin geometrisi (portal, kızak, başlar) | `sunucu/static/makine.js` |
| Sahnedeki her görsel katman | `sunucu/static/katmanlar/*.js` |

`main.py` 4000, `bahce.js` 6100, `oyun.js` 3200, `tarla.js` 2900 satır.
**Baştan sona okuma** — `grep` ile yerini bul, sonra o aralığı oku.

`panel-*.js` dosyaları eskiden tek bir 5.775 satırlık `app.js`ti. Klasik
betik olarak duruyorlar, modül değil: üst düzey işlevler ortak global
alanda ve birbirlerini doğrudan çağırıyor. Sıraları `index.html`te; yeni
bir panel dosyası eklerken oraya da satır eklemek gerekiyor.

## Dokunulmayacaklar

**Makineye ait ayar dosyaları.** `guncelle.sh` bunları koruyor, yani
depoda değiştirmek Pi'ye hiç ulaşmıyor; değeri panelden ya da Pi'de
girmek gerekiyor.

    ajan/gantry_calib.json    ajan/uclar.json
    ajan/ayarlar.json         ajan/kameralar.json

**Sırlar.** `sunucu/ortam` panel parolasını tutuyor; okuma, yazma, log'a
düşürme.

**Model ve toplanan veri.** `<veri>/model/` (fide.onnx + siniflar.json) ve
`<veri>/fide_veri/` depoda değil, makinede. Model yoksa tanıma sessizce
kapanıyor; toplanan veri üst sınıra gelince yazmayı kesiyor, silmiyor.

## İki oturum aynı depoda çalışıyor

Çakışmayı önlemek için bazı dosyalar bölünmüş durumda. Bir görev sana
"şu dosyalara dokunma" diyorsa gerekçesi bu; listeyi görev metni
veriyor. Yeni bir bölüm eklerken aynı yolu izle: kendi modülünü kur,
`main.py`'ye tek satır `include_router`, `index.html`'e tek boş `div`.

## Nasıl yazılıyor

- **Türkçe.** Değişken, işlev, yorum, günlük, arayüz metni — hepsi.
- Yorum **neden**i anlatıyor, ne yaptığını değil. Bir sayı ya da sıra
  seçildiyse hangi ölçüme dayandığı yazılıyor.
- Bir şey ölçülmediyse **uydurulmuyor**: kalibrasyon yoksa milimetre
  verilmiyor, sebebi yazılıyor. Yanlış olduğu belli olmayan sayı en kötü
  çıktı.
- Sessiz başarısızlık yok. Bir şey çizilmiyor ya da bulunmuyorsa sebebi
  panele veya günlüğe düşüyor.

## Değişiklik akışı

Windows'ta düzenlenip GitHub'a gidiyor, Pi'de `./guncelle.sh` çekiyor ve
iki servisi yeniden başlatıyor (`farmbot-sunucu`, `farmbot-ajan`).
Doğrudan Pi'ye erişim yok.

Söz dizimi denetimi ucuz, her değişiklikten sonra çalıştır:

    python -c "import ast,io; ast.parse(io.open('DOSYA',encoding='utf-8').read())"
    node --check sunucu/static/DOSYA.js

## Çalışma kuralları — her görevde geçerli

Bunlar her seferinde tekrar yazılmasın diye burada. İstisna isteniyorsa
görev metni açıkça söyler.

- **Görsel üretme.** Şema, tablo, mockup, önizleme, "şöyle görünecek"
  gösterimi yok. İş kodda bitiyor, resimde değil.
- **Deneme, sahte veri, simülasyon üretme.** Gerçek uçlara bağlan.
  Donanım yoksa o kısmı denenmemiş bırak ve öyle söyle — çalıştığını
  varsaymaktansa denenmediğini bilmek iyidir.
- **Doğrulama = söz dizimi denetimi.** Yukarıdaki iki komut yeter.
  Gerçek donanımda deneyemeyeceğin şeyi denemeye kalkma.
- **Kısa yaz.** Ne değiştirdiğini iki üç cümleyle söyle; gerekçe commit
  mesajına gider, sohbete değil.
- **Ölçmeden değiştirme.** Sayıya dayanan bir sorunda önce ölç. Tutmayan
  bir düzeltmeyi ikinci kez tahminle deneme; ölçüm ekle.
- **Sıradan kararları kendin ver, körü körüne ilerleme.** İstenen şey
  iki türlü anlaşılıyorsa, kalıcı bir davranış değişiyorsa ya da geri
  alınması zor bir şey yapılacaksa dur ve iki üç satırla sor.
- **`git add -A` KULLANMA.** Aynı çalışma ağacında birden çok oturum
  çalışıyor; yalnız kendi dosyalarını ekle. Commit at, push kullanıcıda.
