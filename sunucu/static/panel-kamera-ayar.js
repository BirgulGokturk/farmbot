/* Kamera ayarları — panelin bir parçası.
 *
 * Kamera tanımları, ayar kartları, çözünürlük ve denetimler, yüzen kutu
 * kurulumu ve ölçekler. Gösterim tarafı `panel-kamera.js`te.
 */

/* DOSYA BÖLÜNDÜ. Burası eskiden 5.775 satırlık tek `app.js`ti; `grep` ile
 * yer bulup o aralığı okumak gitgide zorlaştı. Konu başlıklarına göre
 * `panel-*.js` dosyalarına ayrıldı — sıraları `index.html`te.
 *
 * MODÜLE ÇEVRİLMEDİ, bilerek. Dosyalar klasik betik olarak kalıyor: üst
 * düzey işlevler ortak global alanda duruyor, birbirlerini doğrudan
 * çağırıyor ve `bahce.js`, `leke.js`, `bitki.js` gibi dosyalar da onları
 * oradan buluyor. Modüle çevirmek bu bağların hepsini aynı anda
 * değiştirmek demekti; bölme ile çeviriyi ayırmak, her birinin kendi
 * başına denetlenebilmesi için.
 *
 * Bölme sırasında içerik DEĞİŞMEDİ: parçaların birleşimi eski dosyayla
 * birebir aynı olacak şekilde kesildi.
 */

/* ======================================================== kamera tanımları
 *
 * Her kamera AYRI tanımlanıyor: kendi cihazı, kendi çözünürlüğü, kendi kare
 * aralığı. Tanımlar ajanda `kameralar.json` dosyasında duruyor (ayarlar.json
 * değil — panelden yapılan geçici aç/kapat oraya yazılmıyor, ama donanım
 * tarifi kalıcı olmalı).
 *
 * CİHAZ ADI vs CİHAZ YOLU: USB kameranın /dev/videoN numarası, kamera
 * çıkarılıp takılınca değişiyor. Adı değişmiyor. O yüzden asıl alan
 * `cihaz_adi` ve yol yalnızca yedek. Kullanıcının numarayı ezberlemesi
 * gerekmesin diye "Bağlı cihazları tara" listeyi getiriyor.
 */
const KAM_YOLLAR = [
  ["oto", "oto — sırayla dene"],
  ["pi", "pi — kamera modülü (picamera2 / rpicam)"],
  ["usb", "usb — USB webcam (fswebcam / ffmpeg)"],
  ["sahte", "sahte — donanımsız deneme karesi"],
];

/** Düzenlenen tanımlar; yoksa ajanın bildirdiğinden üretiliyor. */
function kamAyarTaslak() {
  /* BOŞ TASLAK ÖNBELLEĞE ALINMIYOR.
   *
   * `if (S.kamAyarTaslak)` boş diziyi de doğru sayıyordu: kamera listesi
   * daha gelmeden bir çizim isteği geldiğinde taslak `[]` olarak
   * saklanıyor ve bir daha kurulmuyordu. Sonucu, ayar kartının HİÇ
   * çizilmemesi — kullanıcı çözünürlüğü de döndürmeyi de göremiyordu ve
   * konsolda hata yoktu, çünkü hata değildi: çizilecek kamera yok
   * sanılıyordu. */
  if (S.kamAyarTaslak && S.kamAyarTaslak.length) return S.kamAyarTaslak;
  const liste = kamListe();
  if (!liste.length) return [];
  S.kamAyarTaslak = liste.map((k) => ({
    ad: k.ad, etiket: k.etiket || k.ad, hareketli: !!k.hareketli,
    yol: k.yol || "oto", cihaz_adi: k.cihaz_adi || "", cihaz: k.cihaz || "",
    genislik: Number(k.genislik) || 1920,
    // Şablon bu alanı okuyor ve kayıtta gönderiliyor; taslakta yoksa
    // kutu her açılışta boş görünür ve girilen çözünürlük kaybolurdu.
    cozunurluk: k.cozunurluk || "",
    // Ağdan geçen akışın genişliği; 0 = küçültme yok.
    canli_genislik: Number(k.canli_genislik ?? 640),
    // Görüntü döndürme (0/90/180/270, saat yönü). Taslakta DURMASI şart:
    // gönderilmeyen alan ajanda varsayılana düşüp ayarı sessizce sıfırlar.
    dondur: Number(k.dondur) || 0,
    // AKIŞ KIRPMASI — [sol, üst, sağ, alt] oranlı (0-1), döndürülmüş
    // karenin uzayında. null = kırpma yok. Taslakta DURMASI şart:
    // gönderilmeyen alan ajanda varsayılana (null) düşer ve yakınlaşma
    // her kayıtta sessizce silinirdi.
    kirp: (Array.isArray(k.kirp) && k.kirp.length === 4
           && k.kirp.every((v) => Number.isFinite(Number(v))))
      ? k.kirp.map(Number) : null,
    // DENETİMLER OLDUĞU GİBİ TAŞINIYOR. Kaydetmede bu alan düşerse
    // kameranın parlaklık/pozlama ayarı her kayıtta silinirdi.
    denetimler: (k.denetimler && typeof k.denetimler === "object")
      ? { ...k.denetimler } : {},
    aralik_sn: Number(k.aralik_sn) || 3600,
    sahte: !!k.sahte,
    // AÇILIŞTA çalışsın mı. Taslakta DURMASI şart: alan gönderilmezse
    // ajan varsayılana (kapalı) düşüp ayarı sessizce kapatıyordu ve
    // sorun ancak bir sonraki yeniden başlatmada görünüyordu.
    aktif: !!k.aktif,
  }));
  return S.kamAyarTaslak;
}

/** Her kameranın tanım kartını KENDİ yarısının altına çiziyor.
 *
 * Eskiden hepsi tek listede yan yanaydı ve hangi kartın hangi kameraya
 * ait olduğu ancak başlığından anlaşılıyordu. Artık kart, görüntüsünün
 * hemen altında: "her kameranın kendi ayarı kendi yarısının altında". */
function kamAyarKartlariYaz() {
  const taslak = kamAyarTaslak();
  taslak.forEach((k, i) => kamAyarKartiCiz(k, i));
}

function kamAyarKartiCiz(k, i) {
  const kap = kamRol(k.ad, "ayar");
  if (!kap) return;
  // Kullanıcı yazarken altından tazelemiyoruz: her durum paketinde kutuları
  // yeniden çizmek, yazılan yarım değeri siler.
  if (kap.contains(document.activeElement)) return;
  kap.innerHTML = [k].map((k, _i) => `
    <div class="gomulu kam-ayar" data-sira="${i}">
      <div class="satir-8 alt-hizali">
        <div class="alan"><label>Ad (kalıcı kimlik)</label>
          <input type="text" value="${kacisli(k.ad)}" disabled
                 title="Kare klasörü ve kalibrasyon anahtarı — değiştirilemez"></div>
        <div class="alan"><label>Panelde görünen ad</label>
          <input type="text" data-alan="etiket" value="${kacisli(k.etiket)}"
                 maxlength="40"></div>
      </div>
      <div class="satir-8 alt-hizali">
        <div class="alan"><label>Yol</label>
          <select data-alan="yol">${KAM_YOLLAR.map(([d, e]) =>
            `<option value="${d}"${d === k.yol ? " selected" : ""}>${kacisli(e)}</option>`
          ).join("")}</select></div>
        <div class="alan"><label>Cihaz adı (parça yeter)</label>
          <input type="text" data-alan="cihaz_adi" list="kam-cihaz-listesi"
                 value="${kacisli(k.cihaz_adi)}" placeholder="örn. USB Camera"
                 title="Kamera adından bulunuyor: /dev/video numarası değişse de çalışır"></div>
        <div class="alan"><label>Cihaz yolu (yedek)</label>
          <input type="text" data-alan="cihaz" value="${kacisli(k.cihaz)}"
                 placeholder="/dev/video8"
                 title="Yalnızca ad bulunamazsa kullanılıyor"></div>
      </div>
      <div class="satir-8 alt-hizali">
        <div class="alan"><label>Çekim genişliği (px)</label>
          <input type="number" data-alan="genislik" min="160" max="4096" step="16"
                 value="${Number(k.genislik)}"
                 title="Kameranın gerçekten aldığı kare. Çözümleme bunu kullanıyor: 640'ta yeni çıkmış bir filiz birkaç piksel kalıp eleniyor."></div>
        <!-- ÇÖZÜNÜRLÜK — kameranın KENDİ kipi.
             Boş bırakılırsa yükseklik genişlikten 4:3 türetiliyor ve bu
             16:9 bir kamerada HİÇ OLMAYAN bir kip demek: sürücü ya
             reddediyor ya en yakınına düşüp kareyi kırpıyor. İkisi de
             "görüntü kalitesi kötü" diye görünüyor. "Kipleri oku"
             kameranın gerçekten verdiklerini listeliyor. -->
        <div class="alan"><label>Çözünürlük (kip)</label>
          <div class="satir-8">
            <select data-alan="cozunurluk" data-kip-secim="${kacisli(k.ad)}"
                    title="Kameranın desteklediği kip. Boş = genişlikten türet (son çare).">
              <option value=""${k.cozunurluk ? "" : " selected"}>— genişlikten türet —</option>
              ${k.cozunurluk ? `<option value="${kacisli(k.cozunurluk)}" selected>${kacisli(k.cozunurluk)}</option>` : ""}
            </select>
            <button class="dugme" type="button" data-kip-yukle="${kacisli(k.ad)}">
              Kipleri oku</button>
          </div>
          <span class="ikincil" data-kip-not="${kacisli(k.ad)}"></span></div>
        <div class="alan"><label>Canlı akış genişliği (px)</label>
          <input type="number" data-alan="canli_genislik" min="0" max="4096" step="16"
                 value="${Number(k.canli_genislik)}"
                 title="Ağdan geçen kare bu genişliğe küçültülüyor. 0 = küçültme yok. Çözümleme yine tam çözünürlüklü kareyi alıyor."></div>
        <div class="alan"><label>Görüntü döndürme</label>
          <select data-alan="dondur"
                  title="Kamera yan monte edildiyse yazılımda düzeltir. Canlı akış, kaydedilen kareler ve çözümleme aynı açıyı görür — döndürdükten sonra kamerayı YENİDEN KALİBRE ET.">
            ${[0, 90, 180, 270].map((a) => `<option value="${a}"${Number(k.dondur) === a ? " selected" : ""}>${a === 0 ? "yok" : a + "° sağa"}</option>`).join("")}
          </select></div>
        <div class="alan"><label>Kare aralığı (sn)</label>
          <input type="number" data-alan="aralik_sn" min="2" max="86400" step="1"
                 value="${Number(k.aralik_sn)}"></div>
        <label class="onay" title="Uç kafasıyla birlikte hareket ediyor mu?">
          <input type="checkbox" data-alan="hareketli"${k.hareketli ? " checked" : ""}>
          Hareketli (uçta)</label>
        <label class="onay" title="Donanım olmadan paneli denemek için üretilen kare">
          <input type="checkbox" data-alan="sahte"${k.sahte ? " checked" : ""}>
          Sahte kare</label>
        <label class="onay" title="Ajan her açıldığında bu kamera kendiliğinden çalışsın mı? Şu anki açık/kapalı hâlden ayrı bir ayar.">
          <input type="checkbox" data-alan="aktif"${k.aktif ? " checked" : ""}>
          Açılışta çalışsın</label>
      </div>

      <!-- KARE ÖLÇÜMÜ — ayarı körlemesine çevirmemek için.
           Denetimleri değiştirmek şimdiye kadar "değiştir, ekran
           görüntüsü al, pikselleri saydır" döngüsüydü. Ölçülen sayılar
           görüntünün güzelliği değil, TESPİTİ belirleyen dördü:
           kırpılma, beyaz dengesi, ExG ayrımı, ton kapısı. -->
      <details class="kam-denetim-kutu">
        <summary>Kare ölçümü (kırpılma, beyaz dengesi, ExG ayrımı)</summary>
        <p class="alt-not">Denetimleri değiştirip <b>Kaydet</b>'ten sonra
          ölçün. Tespit normalize ExG ve her karede yeniden hesaplanan
          Otsu eşiği kullanıyor: <b>parlaklık ve kontrast büyük ölçüde
          sönüyor</b>, buna karşılık <b>doygunluk ve beyaz ayarı doğrudan
          vuruyor</b> — ikisi de R:G:B oranlarını kaydırıyor.</p>
        <div class="satir-8">
          <button class="dugme" type="button" data-kare-olc="${kacisli(k.ad)}">
            Kareyi ölç</button>
          <!-- ODAK TARAMASI: focus_absolute adım adım geziliyor ve her
               adımda netlik ölçülüyor. Elle "biraz daha net" demek iki
               ayarı karşılaştırmaya yetmiyor. KALICI DEĞİL — en iyi
               değeri siz yazıp Kaydet'e basıyorsunuz. -->
          <button class="dugme" type="button" data-odak-tara="${kacisli(k.ad)}"
                  title="focus_absolute'ı tarayıp en net değeri bulur. Ayarı değiştirmez.">
            Odağı tara</button>
        </div>
        <div class="kam-olcum" data-olcum="${kacisli(k.ad)}"></div>
        <div class="kam-olcum" data-odak="${kacisli(k.ad)}"></div>
      </details>

      <!-- AKIŞ KIRPMASI (YAKINLAŞMA)
           Üst kamera yatağın dışını da görüyor: zemin, kablolar, çerçeve.
           Panelde bakılan şey dikim alanı; gerisini taşımak hem ekranı
           hem ağı boşa yoruyor.

           YALNIZ AKIŞA uygulanıyor, çözümlemeye DEĞİL. Kalibrasyon ham
           karenin koordinat sisteminde kurulu ve milimetreler oradan
           çıkıyor; kırpılmış kareyi çözümlemeye de vermek bütün
           koordinatları kırpma kadar kaydırırdı — sessizce. Leke
           kutuları bu yüzden kaymıyor: panel kırpmayı biliyor ve
           çizim penceresini ona göre kaydırıyor (leke.js).

           Yüzde, oran değil: "%12" yazmak "0,12" yazmaktan az hata
           yapılan biçim. Ajana 0-1 olarak gidiyor. -->
      <details class="kam-denetim-kutu">
        <summary>Akış kırpma — yalnız toprağı göster</summary>
        <p class="alt-not">Canlı akışta görünen bölge. Çözümleme ve
          koordinatlar TAM kareyi kullanmaya devam ediyor, yani
          kalibrasyon bozulmuyor. Değiştirdikten sonra <b>Kaydet</b>.</p>
        <div class="satir-8 alt-hizali">
          <div class="alan"><label>Sol (%)</label>
            <input type="number" data-kirp="0" min="0" max="95" step="1"
                   value="${k.kirp ? Math.round(k.kirp[0] * 100) : 0}"></div>
          <div class="alan"><label>Üst (%)</label>
            <input type="number" data-kirp="1" min="0" max="95" step="1"
                   value="${k.kirp ? Math.round(k.kirp[1] * 100) : 0}"></div>
          <div class="alan"><label>Sağ (%)</label>
            <input type="number" data-kirp="2" min="5" max="100" step="1"
                   value="${k.kirp ? Math.round(k.kirp[2] * 100) : 100}"></div>
          <div class="alan"><label>Alt (%)</label>
            <input type="number" data-kirp="3" min="5" max="100" step="1"
                   value="${k.kirp ? Math.round(k.kirp[3] * 100) : 100}"></div>
        </div>
        <div class="satir-8">
          <button class="dugme" type="button" data-toprak-kirp="${kacisli(k.ad)}"
                  title="Kameradan bir kare alıp toprağı bulur ve kırpmayı onun sınırlarına ayarlar. Kaydetmeyi siz yapıyorsunuz.">
            Toprağı bul ve yakınlaş</button>
          <button class="dugme" type="button" data-kirp-sil="${kacisli(k.ad)}">
            Yakınlaşmayı kaldır</button>
          <span class="ikincil" data-kirp-not="${kacisli(k.ad)}"></span>
        </div>
      </details>

      <!-- KAMERA DENETİMLERİ — parlaklık, pozlama, odak…
           Liste KAMERADAN geliyor (v4l2-ctl --list-ctrls), koda yazılı
           değil: her kamera başka denetim sunuyor ve aralıkları farklı.
           Sabit bir liste, kameranın kabul etmediği bir sayıyı
           ayarlatırdı ve v4l2-ctl onu sessizce yok sayardı. -->
      <details class="kam-denetim-kutu">
        <summary>Kamera denetimleri (parlaklık, pozlama, odak…)</summary>
        <p class="alt-not">Kameranın kendi desteklediği ayarlar. Liste
          kameradan okunuyor; boşsa <code>v4l2-ctl</code> kurulu değil ya
          da kamera bağlı değil. Değiştirdikten sonra <b>Kaydet</b>.</p>
        <button class="dugme" type="button" data-denetim-yukle="${kacisli(k.ad)}">
          Denetimleri oku</button>
        <div class="kam-denetimler" data-kamera="${kacisli(k.ad)}"></div>
      </details>
      <p class="ikincil">${k.hareketli
        ? "Kareleri konumlu: karedeki leke yatak koordinatına çevrilebiliyor."
        : "Kareleri KONUMSUZ: sabit kamera makineyle gitmiyor. Yatak "
            + "koordinatı ancak AprilTag haritasıyla çıkar — dört etiketi "
            + "yatağa yapıştırıp tarayın. O zamana kadar yalnız ölçüler "
            + "(çap, alan) kendi mm/px'inden çıkıyor."}</p>
    </div>`).join("");

  kap.querySelectorAll("[data-denetim-yukle]").forEach((d) => {
    d.onclick = () => {
      const ad = d.dataset.denetimYukle;
      const kutu = kap.querySelector(`.kam-denetimler[data-kamera="${ad}"]`);
      if (kutu) kamDenetimYukle(ad, kutu);
    };
  });

  /* ------------------------------------------------------ AKIŞ KIRPMASI
   * Kutular yüzde, taslak oran. Dört kutudan biri değişince tamamı
   * yeniden okunuyor: tek kutuyu taslağa yazmak, "sol %60 / sağ %40"
   * gibi ters bir ara durumda taslağı geçersiz bırakırdı ve hata ancak
   * Kaydet'te görünürdü.
   *
   * GEÇERSİZ KIRPMA TASLAĞA YAZILMIYOR ve sebebi kartta yazıyor —
   * kaydedip ajandan ret almak, aynı şeyi bir tur geç öğrenmek olurdu. */
  function kirpNot(ad, metin) {
    const el = kap.querySelector(`[data-kirp-not="${CSS.escape(ad)}"]`);
    if (el) el.textContent = metin || "";
  }
  function kirpOku(kart, ad, sira) {
    const t = kamAyarTaslak()[sira];
    if (!t) return;
    const v = [0, 1, 2, 3].map((i) => {
      const el = kart.querySelector(`[data-kirp="${i}"]`);
      return el ? Number(el.value) / 100 : NaN;
    });
    if (!v.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)) {
      kirpNot(ad, "Kırpma %0 ile %100 arasında olmalı — yazılan kullanılmadı.");
      return;
    }
    // Kırpma yoksa alan null gidiyor: [0,0,1,1] göndermek "kırpma var
    // ama tam kare" demek olurdu ve ajan o yolda boşuna kırpma yapardı.
    if (v[0] === 0 && v[1] === 0 && v[2] === 1 && v[3] === 1) {
      t.kirp = null; kirpNot(ad, "Yakınlaşma yok — tam kare."); return;
    }
    if (v[2] - v[0] < 0.05 || v[3] - v[1] < 0.05) {
      kirpNot(ad, "Çok dar — genişlik ve yükseklik en az %5 olmalı. "
                  + "Yazılan kullanılmadı.");
      return;
    }
    t.kirp = v;
    kirpNot(ad, `Akışta görünen: %${Math.round((v[2] - v[0]) * 100)} × `
              + `%${Math.round((v[3] - v[1]) * 100)} — Kaydet'e basın.`);
  }
  function kirpYaz(kart, ad, sira, v) {
    const t = kamAyarTaslak()[sira];
    if (!t) return;
    t.kirp = v;
    [0, 1, 2, 3].forEach((i) => {
      const el = kart.querySelector(`[data-kirp="${i}"]`);
      if (el) el.value = v ? Math.round(v[i] * 100) : (i < 2 ? 0 : 100);
    });
  }

  /* -------------------------------------------------------- KARE ÖLÇÜMÜ
   * Her satır bir HÜKÜM taşıyor: çıplak sayı, onu neyle kıyaslayacağını
   * bilmeyen için işe yaramıyor ve bu ölçümün varlık sebebi tam olarak
   * "değeri körlemesine değiştirme"ydi. Hedefler ölçümle kondu:
   *
   *   kırpılma  255'e yapışan piksel oranını ve tonunu kaybediyor ve bu
   *             geri alınamaz; yapay olarak aşırı pozlanmış karede ExG
   *             ayrımı 39,8'den 28,2'ye düştü.
   *   beyaz     0,97-1,03 nötr. Maviye kaydırılmış karede R/G 0,898'e
   *             indi, kırmızıda 1,083'e çıktı.
   *   ayrım     bitki ile zeminin ExG ortalaması arasındaki fark.
   *             Doygunluk %50 artırılınca 39,8 -> 67,2, %50 düşürülünce
   *             16,8 oldu; eşiği belirleyen şey bu.
   *   ton       kapının SESSİZCE elediği yeşil. Kırmızıya kaymış karede
   *             yaprak tonu 23-27'ye inip kapının altına düştü ve bitki
   *             piksellerinin %100'ü elendi — hiçbir uyarı vermeden.
   */
  function olcumYaz(ad, o, hata) {
    const el = kap.querySelector(`[data-olcum="${CSS.escape(ad)}"]`);
    if (!el) return;
    if (hata) { el.innerHTML = `<p class="ikincil">✕ ${kacisli(hata)}</p>`; return; }
    if (!o) { el.innerHTML = ""; return; }
    const satir = (ad2, deger, hukum, sinif) =>
      `<div class="olcum-satir"><span class="olcum-ad">${kacisli(ad2)}</span>`
      + `<b>${kacisli(deger)}</b>`
      + `<span class="ikincil ${sinif || ""}">${kacisli(hukum)}</span></div>`;

    const k = o.kirpilma || {}, be = o.beyaz || {}, e = o.exg || {}, t = o.ton || {};
    const n = o.netlik || {};
    let h = "";

    /* NETLİK — odak ayarlanırken elde tutulacak tek sayı. Mutlak bir
     * eşiği yok: sahneye, ışığa ve çözünürlüğe göre değişiyor. İşe
     * yarayan şey KARŞILAŞTIRMA, o yüzden hüküm yerine ne yapılacağı
     * yazılı. Orta bölge ayrı: kenardaki keskin bir kablo tam kare
     * ölçüsünü yukarı çekip "odak iyi" dedirtebiliyor. */
    if (n.orta != null) {
      h += satir("Netlik (orta)", String(n.orta),
        `tam kare ${n.tam} · ${n.genislik} px'te ölçüldü`
        + " — odağı değiştirip tekrar ölçün, BÜYÜK olan daha net");
    }

    const pat = Number(k.patlamis);
    h += satir("Kırpılan piksel", `%${pat}`,
      pat < 0.1 ? "iyi" : pat < 1 ? "yüksek — pozlamayı düşürün"
        : "çok yüksek; oran ve ton kaybı GERİ ALINAMAZ",
      pat < 0.1 ? "" : "uyari");

    if (be.r_g == null) {
      h += satir("Beyaz dengesi", "—", be.sebep || "nötr bölge yok", "uyari");
    } else {
      const sap = Math.max(Math.abs(be.r_g - 1), Math.abs(be.b_g - 1));
      h += satir("Beyaz dengesi", `R/G ${be.r_g} · B/G ${be.b_g}`,
        sap <= 0.03 ? `nötr (${be.piksel} px)`
          : (be.r_g < 1 ? "maviye kaçık — renk sıcaklığını YÜKSELTİN"
                        : "kırmızıya kaçık — renk sıcaklığını DÜŞÜRÜN"),
        sap <= 0.03 ? "" : "uyari");
      if (Number(be.doygunluk) > 60) {
        h += satir("", "", `ölçülen beyazın doygunluğu ${be.doygunluk} —`
          + " referans renkli olabilir, oranlar o kadar güvenilir", "uyari");
      }
    }

    const ay = Number(e.ayrim);
    h += satir("ExG ayrımı", e.ayrim == null ? "—" : String(e.ayrim),
      e.ayrim == null ? "karede bitki ayrılmadı"
        : ay >= 40 ? `iyi · Otsu eşiği ${e.esik}`
        : ay >= 20 ? `yeterli · doygunluğu artırmak yükseltir (eşik ${e.esik})`
        : `zayıf · doygunluğu artırın (eşik ${e.esik})`,
      (e.ayrim != null && ay >= 20) ? "" : "uyari");

    if (t.kapi) {
      const el2 = Number(t.elenen_yuzde || 0);
      h += satir("Yaprak tonu", `${t.y05}–${t.y95}`,
        `kapı ${t.kapi[0]}–${t.kapi[1]}`
        + (el2 > 0 ? ` · kapı yeşilin %${el2}'ini eliyor` : " · kapı eleme yapmıyor"),
        el2 > 5 ? "uyari" : "");
      if (el2 > 20) {
        h += satir("", "", "Ton kapısı yaprağı SESSİZCE eliyor: ya beyaz"
          + " ayarını düzeltin ya da ton_alt/ton_ust'u ölçülen aralığa"
          + " göre genişletin.", "uyari");
      }
    }
    h += `<p class="ikincil">Ölçülen kare ${o.kare_px ? o.kare_px.join("×") : "?"}`
       + `, işlenen ${o.islem_px ? o.islem_px.join("×") : "?"} · ${o.sure_ms} ms</p>`;
    el.innerHTML = h;
  }

  /* ------------------------------------------------------- KİP LİSTESİ
   * Kameranın desteklediği çözünürlükler KODA YAZILMIYOR, cihazdan
   * soruluyor — denetimlerle aynı gerekçe. Sabit bir liste, kameranın
   * vermediği bir kipi seçtirir ve sürücü onu sessizce başka bir şeye
   * çevirir. */
  kap.querySelectorAll("[data-odak-tara]").forEach((d) => {
    d.onclick = async () => {
      const ad = d.dataset.odakTara;
      const kutu = kap.querySelector(`[data-odak="${CSS.escape(ad)}"]`);
      if (!kutu) return;
      /* ODAK MOTORU HER ADIMDA BEKLİYOR: 16 adım x 0,7 sn + çekim
       * süresi. Süreyi önden yazıyoruz, yoksa donmuş gibi görünüyor. */
      const adim = 16;
      kutu.innerHTML = `<p class="ikincil">odak taranıyor — `
        + `${Math.ceil((256 / adim) * 1.2)} saniye kadar sürebilir…</p>`;
      d.disabled = true;
      try {
        const c = await komutGonder("odak_tara",
          { kamera: ad, alt: 0, ust: 255, adim: adim });
        const v = (c && c.veri) || {};
        const satirlar = v.satirlar || [];
        const en = v.en_iyi;
        if (!satirlar.length) {
          kutu.innerHTML = `<p class="ikincil">✕ ${kacisli(c && c.mesaj
            || "tarama sonuç vermedi")}</p>`;
          return;
        }
        const enB = Math.max(...satirlar.map((r) => Number(r.netlik) || 0), 1);
        /* Çubuklar sayıyı okunur yapıyor: tepe noktası gözle bulunuyor
         * ve tepenin KESKİN mi yayvan mı olduğu da görünüyor — yayvan
         * tepe, odağın o aralıkta zaten fark etmediği demek. */
        kutu.innerHTML = `<p class="ikincil">${kacisli(c.mesaj || "")}${
            v.geri_yazilan != null
              ? ` · ayardaki değer (${v.geri_yazilan}) geri yazıldı` : ""}</p>`
          + satirlar.map((r) => {
              const iyi = en && r.odak === en.odak;
              const oran = Math.round(100 * (Number(r.netlik) || 0) / enB);
              return `<div class="olcum-satir">`
                + `<span class="olcum-ad">odak ${r.odak}</span>`
                + `<b>${r.netlik == null ? "—" : r.netlik}</b>`
                + `<span class="odak-cubuk${iyi ? " en" : ""}"`
                + ` style="--o:${oran}%"></span></div>`;
            }).join("");
      } catch (h) {
        kutu.innerHTML = `<p class="ikincil">✕ ${kacisli((h && h.message) || h)}</p>`;
      } finally {
        d.disabled = false;
      }
    };
  });

  kap.querySelectorAll("[data-kip-yukle]").forEach((d) => {
    d.onclick = async () => {
      const ad = d.dataset.kipYukle;
      const not = kap.querySelector(`[data-kip-not="${CSS.escape(ad)}"]`);
      const sec = kap.querySelector(`[data-kip-secim="${CSS.escape(ad)}"]`);
      if (!sec) return;
      d.disabled = true;
      if (not) not.textContent = "kipler okunuyor…";
      try {
        const c = await komutGonder("kamera_kipleri", { kamera: ad });
        const v = (c && c.veri) || {};
        const kipler = v.kipler || [];
        if (!kipler.length) {
          if (not) {
            not.textContent = v.sebep || "Kip listesi boş — kamera bağlı değil.";
          }
          return;
        }
        const suan = sec.value;
        sec.innerHTML = '<option value="">— genişlikten türet —</option>'
          + kipler.map((m) => `<option value="${kacisli(m.ad)}"${
              m.ad === suan ? " selected" : ""}>${kacisli(m.ad)}</option>`).join("");
        sec.value = suan;
        const enBuyuk = kipler[0];
        if (not) {
          /* EN BÜYÜĞÜ YAZILIYOR: "4K istiyorum" diyen kişinin araması
           * gereken sayı bu ve listede kaçıncı sırada olduğu belli
           * değil. Biçim de yazılı — YUYV'de 4K pratikte açılmıyor. */
          not.textContent = `${kipler.length} kip · biçim ${v.bicim}`
            + ` · en büyük ${enBuyuk.ad}`
            + (v.bicim === "YUYV"
               ? " — kamera MJPG sunmuyor, yüksek kipte kare hızı çok düşebilir"
               : "");
        }
      } catch (h) {
        if (not) not.textContent = "Okunamadı: " + ((h && h.message) || h);
      } finally {
        d.disabled = false;
      }
    };
  });

  kap.querySelectorAll("[data-kare-olc]").forEach((d) => {
    d.onclick = async () => {
      const ad = d.dataset.kareOlc;
      d.disabled = true;
      olcumYaz(ad, null);
      const el = kap.querySelector(`[data-olcum="${CSS.escape(ad)}"]`);
      if (el) el.innerHTML = '<p class="ikincil">ölçülüyor…</p>';
      try {
        const c = await apiIste("/api/leke/olc", {
          method: "POST", body: JSON.stringify({ kamera: ad })
        });
        olcumYaz(ad, c);
      } catch (h) {
        olcumYaz(ad, null, (h && h.message) || String(h));
      } finally {
        d.disabled = false;
      }
    };
  });

  kap.querySelectorAll("[data-toprak-kirp]").forEach((d) => {
    d.onclick = async () => {
      const ad = d.dataset.toprakKirp;
      const kart = d.closest(".kam-ayar");
      const sira = kart ? Number(kart.dataset.sira) : -1;
      if (!kart || sira < 0) return;
      d.disabled = true;
      kirpNot(ad, "kare alınıyor…");
      try {
        /* ÖNCE ÇÖZÜMLEME, SONRA TOPRAK. `/api/leke/toprak` sunucuda
         * saklı çözümleme karesi üstünde çalışıyor; kullanıcıdan önce
         * Kamera sekmesine gidip çözümleme yapmasını beklemek, düğmenin
         * çoğu zaman "saklı kare yok" demesi olurdu. */
        await apiIste("/api/leke/bul", {
          method: "POST", body: JSON.stringify({ kamera: ad })
        });
        kirpNot(ad, "toprak aranıyor…");
        const c = await apiIste("/api/leke/toprak", {
          method: "POST", body: JSON.stringify({ kamera: ad })
        });
        // Alan adı `kose` (bkz. sunucu/toprak.py, leke.js/toprakBul).
        const k = (c && c.kose) || [];
        if (!Array.isArray(k) || k.length < 3) {
          kirpNot(ad, "Toprak bulunamadı — kırpma değişmedi."); return;
        }
        const xs = k.map((n) => Number(n[0])), ys = k.map((n) => Number(n[1]));
        if (!xs.every(Number.isFinite) || !ys.every(Number.isFinite)) {
          kirpNot(ad, "Toprak köşeleri okunamadı — kırpma değişmedi."); return;
        }
        /* PAY BIRAKILIYOR. Toprağın tam sınırına kırpmak, kenardaki bir
         * filizi yarısından kesiyor ve maske birkaç piksel şaşsa toprağın
         * kendisi kırpılıyordu. %2 ölçülen bir sayı değil, kenarda kalan
         * için bırakılmış görünür bir pay. */
        const pay = 0.02;
        const v = [
          Math.max(0, Math.min(...xs) - pay), Math.max(0, Math.min(...ys) - pay),
          Math.min(1, Math.max(...xs) + pay), Math.min(1, Math.max(...ys) + pay)
        ];
        if (v[2] - v[0] < 0.05 || v[3] - v[1] < 0.05) {
          kirpNot(ad, "Bulunan toprak çok küçük — kırpma değişmedi."); return;
        }
        kirpYaz(kart, ad, sira, v);
        kirpNot(ad, `Toprak bulundu: akışta görünen %${Math.round((v[2] - v[0]) * 100)}`
                  + ` × %${Math.round((v[3] - v[1]) * 100)}`
                  + (c && c.doluluk != null
                     ? ` · maske doluluğu %${Math.round(Number(c.doluluk) * 100)}` : "")
                  + " — Kaydet'e basın.");
      } catch (h) {
        kirpNot(ad, "Olmadı: " + ((h && h.message) || h));
      } finally {
        d.disabled = false;
      }
    };
  });
  kap.querySelectorAll("[data-kirp-sil]").forEach((d) => {
    d.onclick = () => {
      const ad = d.dataset.kirpSil;
      const kart = d.closest(".kam-ayar");
      const sira = kart ? Number(kart.dataset.sira) : -1;
      if (!kart || sira < 0) return;
      kirpYaz(kart, ad, sira, null);
      kirpNot(ad, "Yakınlaşma kaldırıldı — Kaydet'e basın.");
    };
  });

  kap.querySelectorAll(".kam-ayar").forEach((kart) => {
    const sira = Number(kart.dataset.sira);
    const kamAd = kart.querySelector("[data-toprak-kirp]");
    kart.querySelectorAll("[data-kirp]").forEach((el) => {
      el.addEventListener("input", () => {
        kirpOku(kart, kamAd ? kamAd.dataset.toprakKirp : "", sira);
      });
    });
    kart.querySelectorAll("[data-alan]").forEach((el) => {
      el.addEventListener("input", () => {
        const t = kamAyarTaslak()[sira];
        if (!t) return;
        const alan = el.dataset.alan;
        /* `cozunurluk` METİN kalıyor: Number("3840x2160") NaN verir ve
           ajan boş çözünürlük sanıp yine 4:3 türetirdi. */
        t[alan] = el.type === "checkbox" ? el.checked
          : (alan === "genislik" || alan === "canli_genislik"
             || alan === "aralik_sn" || alan === "dondur") ? Number(el.value)
          : el.value;
        // "Hareketli" işareti kartın altındaki açıklamayı değiştiriyor ama
        // odak kutudayken kartı yeniden çizmiyoruz (yazılan silinirdi);
        // kaydedince yerine oturuyor.
      });
    });
  });
}

/** Kameranın denetimlerini ajandan sorup kaydırak olarak çizer.
 *
 *  AJANDAN SORULUYOR, KODA YAZILMIYOR. Her kamera başka denetim sunuyor
 *  (MX Brio odak ve pozlama veriyor, ucuz bir modül yalnız parlaklık) ve
 *  aralıkları da farklı. Sabit bir liste, kameranın kabul etmediği sayıyı
 *  ayarlatır ve `v4l2-ctl` onu sessizce yok sayardı.
 *
 *  KAYITLI DEĞER KAMERANIN O ANKİ DEĞERİNİ EZİYOR: `denetimler` ayarında
 *  yazan varsa kaydırak onu gösteriyor. Kameranın `value`su o an başka
 *  olabilir (ajan henüz uygulamamış) ve kaydedilmiş isteği göstermek,
 *  kullanıcının yazdığını göstermek demek.
 */
async function kamDenetimYukle(ad, kutu) {
  kutu.innerHTML = '<p class="alt-not">okunuyor…</p>';
  const y = await komutGonder("kamera_denetimleri", { kamera: ad });
  const veri = (y && y.veri) || {};
  const liste = veri.denetimler || [];
  if (!y || !y.ok || !liste.length) {
    kutu.innerHTML = `<p class="alt-not">Denetim okunamadı — ${
      kacisli((y && (y.mesaj || veri.sebep)) || "kamera bağlı değil")}</p>`;
    return;
  }
  const kayitli = ((kamAyarTaslak().find((t) => t.ad === ad) || {}).denetimler) || {};
  kutu.innerHTML = liste.map((d) => {
    const su = kayitli[d.ad] !== undefined ? kayitli[d.ad] : d.value;
    const etiket = `${kacisli(d.ad)} <span class="ikincil">${
      d.tip === "bool" ? "" : `${d.min ?? ""}–${d.max ?? ""}`}</span>`;
    if (d.tip === "bool") {
      return `<label class="onay"><input type="checkbox" data-denetim="${
        kacisli(d.ad)}"${Number(su) ? " checked" : ""}> ${etiket}</label>`;
    }
    return `<div class="alan"><label>${etiket}</label>
      <input type="number" data-denetim="${kacisli(d.ad)}"
             min="${d.min ?? ""}" max="${d.max ?? ""}" step="${d.step || 1}"
             value="${su}"
             title="varsayılan ${d.default ?? "?"}${
               d.flags ? " · " + kacisli(String(d.flags)) : ""}"></div>`;
  }).join("");

  /* Değişiklik doğrudan kamera taslağına yazılıyor — "Kaydet" ötekilerle
   * aynı yoldan gidiyor (`kamera_kaydet`), ayrı bir kayıt yolu açmak iki
   * yerde iki kural demekti. */
  kutu.querySelectorAll("[data-denetim]").forEach((el) => {
    el.addEventListener("input", () => {
      const t = kamAyarTaslak().find((x) => x.ad === ad);
      if (!t) return;
      if (!t.denetimler || typeof t.denetimler !== "object") t.denetimler = {};
      t.denetimler[el.dataset.denetim] =
        el.type === "checkbox" ? (el.checked ? 1 : 0) : Number(el.value);
    });
  });
}

/* ==================================================== yüzen kamera kutuları
 *
 * Kamera başına BİR kutu ve kutular birbirinden tamamen bağımsız: her biri
 * kendi başına sürükleniyor, kendi boyut kademesini hatırlıyor, ayrı ayrı
 * kapatılıp açılıyor. Bu bağımsızlık iki kameranın aynı anda izlenebilmesi
 * demek — biri gizliyken öteki görünmeye devam ediyor.
 *
 * Kutular HTML'e elle yazılmıyor, `#kamera-yuzen-sablon` şablonundan
 * üretiliyor. Sebebi: kamera sayısı ayardan geliyor, sabit değil. İki kutu
 * elle yazsaydık üçüncü kamerayı eklemek HTML değişikliği gerektirirdi ve
 * kutunun içindeki id'ler tekrarlanırdı — bu yüzden içeride id yerine
 * `data-rol` var.
 *
 * Konum ve boyut tarayıcıda saklanıyor, ANAHTAR KAMERA ADIYLA: iki kutu tek
 * anahtarı paylaşsaydı biri ötekinin yerini ezerdi.
 */
const KAM_KUTU = new Map();      // kamera adı -> kutu öğesi
const KAM_SINIRLA = new Map();   // kamera adı -> konumu ekran içine çeken işlev

/* Kutu boyu kademeleri. Tam ekrandan AYRI bir denetim: tam ekran sahneyi
 * tamamen kapatıyor, burada istenen ise sahneyi görmeye devam ederken
 * görüntüyü okunur kılmak (Raspberry'nin ekranında 260 px küçük kalıyor). */
const KAM_OLCEKLER = [
  { sinif: "", etiket: "%100" },
  { sinif: "olcek-150", etiket: "%150" },
  { sinif: "olcek-160", etiket: "%160" },
];

/** Kamera listesine göre kutuları kurar; var olanları koruyor.
 *
 * KORUMAK ÖNEMLİ: durum paketi saniyede iki kez geliyor ve kutuyu her
 * seferinde yeniden yaratmak, kullanıcının sürüklediği yeri ve açık/kapalı
 * durumunu her yarım saniyede sıfırlardı. Yalnızca listeden DÜŞEN kutular
 * kaldırılıyor, YENİ olanlar ekleniyor. */
function kamKutulariKur() {
  const kap = $("#kamera-yuzenler");
  const sablon = $("#kamera-yuzen-sablon");
  if (!kap || !sablon) return;
  const adlar = kamListe().map((k) => k.ad);

  // Artık olmayan kameraların kutuları gitsin.
  [...KAM_KUTU.keys()].forEach((ad) => {
    if (adlar.includes(ad)) return;
    const eski = KAM_KUTU.get(ad);
    if (eski && eski.parentNode) eski.parentNode.removeChild(eski);
    KAM_KUTU.delete(ad);
    KAM_SINIRLA.delete(ad);
  });

  adlar.forEach((ad, sira) => {
    const mevcut = KAM_KUTU.get(ad);
    if (mevcut) {
      const baslik = mevcut.querySelector('[data-rol="ad"]');
      if (baslik) { baslik.textContent = kamEtiket(ad); baslik.title = kamEtiket(ad); }
      return;
    }
    const kutu = sablon.content.firstElementChild.cloneNode(true);
    kutu.dataset.kam = ad;
    kap.appendChild(kutu);
    KAM_KUTU.set(ad, kutu);
    kamKutuBagla(kutu, ad, sira);
    // Kutu, kamera listesi geldiğinde kuruluyor; o ana kadar gelmiş bir
    // kare varsa hemen gösteriyoruz. Beklemek, saatlik aralıkta bir saat
    // boş kutu demekti.
    const son = S.sonKare[ad];
    if (son && !S.kamKutuKapali[ad]) {
      kutu.querySelector('[data-rol="kare"]').src = son.adres;
      const z = kutu.querySelector('[data-rol="zaman"]');
      if (z) {
        z.textContent = (son.canli ? "canlı " : "")
          + new Date(son.ts * 1000).toLocaleTimeString("tr-TR");
      }
      kutu.classList.remove("gizli");
      (KAM_SINIRLA.get(ad) || (() => {}))();
    }
  });
  }

/** Bir kutunun sürükleme, boyut, büyütme ve kapatma davranışı.
 *  `sira` yalnız ilk açılışta kullanılıyor: bütün kutular aynı ızgara
 *  gözünde (sağ alt) doğuyor, üst üste binmesinler diye ilki yerinde
 *  kalıyor, sonrakiler bir kutu boyu yukarıdan başlıyor. Kullanıcı bir kez
 *  sürükledikten sonra bu sayı bir daha kullanılmıyor. */
function kamKutuBagla(kutu, ad, sira = 0) {
  const rol = (r) => kutu.querySelector(`[data-rol="${r}"]`);
  const baslik = rol("ad");
  if (baslik) {
    baslik.textContent = kamEtiket(ad);
    // Başlık dar; uzun ad üç noktayla kesiliyor, tamamı burada duruyor.
    baslik.title = kamEtiket(ad);
  }

  /* --- sürükleme ---
   * Kutu ızgarayla yerleştirilmiş (sağ alt). Sürüklerken ızgarayı bırakıp
   * mutlak konuma geçmek yerine `transform` ile KAYDIRIYORUZ: ızgara
   * yerleşimi başlangıç noktası olarak kalıyor, pencere yeniden
   * boyutlandığında kutu yine sağ alta göre oturuyor. */
  const bas = kutu.querySelector(".kamera-yuzen-bas");
  const anahtarKayma = `farmbot_kamera_kayma_${ad}`;
  // Bir kutu boyu kadar yukarı: kaydedilmiş bir konum yoksa kutular
  // birbirinin üstünü kapatmasın. Sayı bir TAHMİN (başlık + 4:3 görüntü);
  // kutu görünür olup gerçek boyu ölçülebildiğinde aşağıda düzeltiliyor —
  // yoksa başlık satırı bir piksel uzadığında kutular yeniden çakışırdı.
  let kendi = true;              // konum hâlâ varsayılan mı (sürüklenmedi mi)
  let kayma = { x: 0, y: -sira * 230 };
  try {
    const kayit = JSON.parse(localStorage.getItem(anahtarKayma) || "null");
    if (kayit && Number.isFinite(kayit.x) && Number.isFinite(kayit.y)) {
      kayma = kayit;
      kendi = false;
    }
  } catch { /* bozuk kayıt — varsayılan konumda kal */ }

  /** Kutunun transform'suz yeri — ızgaranın/akışın ona verdiği asıl yer. */
  const yeri = (el) => {
    const onceki = el.style.transform;
    el.style.transform = "";
    const r = el.getBoundingClientRect();
    el.style.transform = onceki;
    return r;
  };

  /** Üst sınır: uygulama çubuğunun ALT kenarı (aşağıda gerekçesi). */
  const ustSiniri = () => {
    const cubuk = document.querySelector("#uygulama > header")
               || document.querySelector("header");
    return (cubuk ? cubuk.getBoundingClientRect().bottom : 0) + 8;
  };

  /* ALT SINIR ARTIK `innerHeight` DEĞİL.
   *
   * Kutunun altında duran şeritler var: toplu işlem çubuğu, profil ve
   * günlük şeridi. Sınırı pencerenin dibine koymak, kutunun bu şeritlerin
   * ÜSTÜNE binmesine izin vermek demekti — 480 piksellik ekranda üçü
   * birden ekranın alt üçte birini tutuyor. Görünür olanların en
   * üsttekinin kenarı sınır oluyor; hiçbiri görünmüyorsa pencere dibi. */
  const altSiniri = () => {
    let alt = innerHeight;
    ["#toplu-cubuk", "#profil", "#gunluk-serit"].forEach((sec) => {
      const e = document.querySelector(sec);
      if (!e || !e.offsetHeight) return;
      const r = e.getBoundingClientRect();
      if (r.height && r.top > 0 && r.top < alt) alt = r.top;
    });
    return alt;
  };

  /** Kaymanın GÖRÜNÜR ALANA çekilmiş hâli. `kayma`yı DEĞİŞTİRMİYOR:
   *  kayıtlı konum bu ekrana sığmıyor diye kaydı ezmek, kullanıcının
   *  büyük ekrandaki düzenini küçük ekranda bir kez açmakla silerdi. */
  const sinirlanmis = () => {
    const y = yeri(kutu);
    if (!y.width || !y.height) return kayma;      // gizliyken ölçülemiyor
    if (kutu.classList.contains("buyuk")) return kayma;
    const pay = 24;                    // kutunun bu kadarı hep görünsün
    const alt = altSiniri();
    return {
      x: Math.max(-(y.left + y.width - pay),
                  Math.min(innerWidth - y.left - pay, kayma.x)),
      /* ÜST SINIR, UYGULAMANIN ÇUBUĞUNUN ALTINDA.
       *
       * Alt/sağ/sol için "kutunun 24 pikseli görünsün" yetiyor: kalanı
       * ekranın dışına taşsa da kullanıcı tutup geri çekebiliyor. ÜSTTE
       * öyle değil, iki kez ölçüldü:
       *
       *   1) Kural yokken kutu y = -217'ye oturdu ve açık olduğu hâlde
       *      ekranda hiç görünmedi.
       *   2) Sınır ekranın üstü yapılınca kutu 8 pikselde durdu — ama
       *      orası panelin kendi üst çubuğunun arkası. Kutu görünüyordu,
       *      TUTAMAĞI görünmüyordu; aşağı çekilemiyordu. */
      y: Math.max(ustSiniri() - y.top,
                  Math.min(alt - y.top - pay, kayma.y)),
    };
  };

  const uygula = () => {
    const g = sinirlanmis();
    kutu.style.transform = `translate(${g.x}px, ${g.y}px)`;
  };
  uygula();
  /* Kutu görünür olunca GERÇEK boyuna göre yeniden diziyoruz. Tahmini
   * sayı tutmadığında kutular birbirinin başlığını örtüyordu ve alttaki
   * kutunun hangi kamera olduğu görünmüyordu — kutuların tek ayırt edici
   * işareti o başlık. Sürüklenmiş bir kutuya DOKUNULMUYOR. */
  const yenidenDiz = () => {
    if (!kendi || !sira) return;
    const boy = kutu.offsetHeight;
    if (!boy) return;                       // gizliyken ölçülemiyor
    /* KUTULAR ZATEN ALT ALTA MI — ÖLÇÜLÜYOR, VARSAYILMIYOR.
     *
     * Geniş ekranda bütün kutular aynı ızgara hücresine (sağ alt)
     * oturuyor ve birbirini TAM örtüyor; yukarı kaydırma bunun için var.
     * Dar ekranda (900 px altı) ızgara yerini flex sütununa bırakıyor ve
     * kutular zaten alt alta akıyor — orada kaydırma onları yukarıdaki
     * panellerin üstüne çıkarıyordu. Ayırt eden ölçü: transform'suz
     * yerleri birbirinden farklı mı. */
    const ilk = kutu.parentElement && kutu.parentElement.firstElementChild;
    if (ilk && ilk !== kutu && Math.abs(yeri(kutu).top - yeri(ilk).top) > 4) {
      kayma.y = 0;
      return;
    }
    /* ADIM SABİT 230 DEĞİL. O sayı bir tahmindi (başlık + 4:3 görüntü) ve
     * 480 piksellik ekranda iki kutu ekranın yarısını yukarı taşıyordu.
     * Adım kutunun GERÇEK boyundan geliyor; o boy da sığmıyorsa yer neye
     * elveriyorsa o kadar — kutuları ekranın dışına itmektense üst üste
     * bindirmek yeğ, çünkü başlıkları yine tutulabiliyor. */
    const bosluk = Math.max(0, yeri(kutu).top - ustSiniri());
    kayma.y = -sira * Math.min(boy + 8, bosluk / sira);
  };
  KAM_SINIRLA.set(ad, () => { yenidenDiz(); uygula(); });
  yenidenDiz(); uygula();

  let surukle = null;
  bas.addEventListener("pointerdown", (e) => {
    // Kapatma/büyütme düğmesine basarken sürükleme başlamasın.
    if (e.target.closest("button")) return;
    // Ekranı kaplarken sürüklemenin anlamı yok; üstelik satır içi
    // transform yazmak küçülünce kutuyu yanlış yere koyardı.
    if (kutu.classList.contains("buyuk")) return;
    surukle = { x: e.clientX, y: e.clientY, bx: kayma.x, by: kayma.y };
    bas.setPointerCapture(e.pointerId);
    kutu.classList.add("surukleniyor");
    e.preventDefault();
  });
  bas.addEventListener("pointermove", (e) => {
    if (!surukle) return;
    kayma.x = surukle.bx + (e.clientX - surukle.x);
    kayma.y = surukle.by + (e.clientY - surukle.y);
    uygula();
  });
  const birak = () => {
    if (!surukle) return;
    surukle = null;
    kendi = false;            // artık kullanıcının konumu; kendiliğinden dizme
    kutu.classList.remove("surukleniyor");
    // KAYIT SÜRÜKLEMEDE yazılıyor ve görünür alana çekilmiş hâliyle:
    // kullanıcı kutuyu nerede bıraktıysa orası. Pencere küçüldüğü için
    // yapılan sınırlama kayda İŞLEMİYOR (bkz. `sinirlanmis`).
    kayma = sinirlanmis();
    try {
      localStorage.setItem(anahtarKayma, JSON.stringify(kayma));
    } catch { /* depolama kapalı olabilir — konum bu oturumda kalır */ }
  };
  bas.addEventListener("pointerup", birak);
  bas.addEventListener("pointercancel", birak);
  // Pencere küçülünce kutu dışarıda kalabilir.
  addEventListener("resize", () => { yenidenDiz(); uygula(); });

  /* --- boyut kademesi --- (seçim tarayıcıda, kamera başına) */
  const olcekDugme = rol("olcek");
  const anahtarOlcek = `farmbot_kamera_olcek_${ad}`;
  let kademe = 0;
  try {
    const kayit = Number(localStorage.getItem(anahtarOlcek));
    if (Number.isInteger(kayit) && kayit >= 0 && kayit < KAM_OLCEKLER.length) kademe = kayit;
  } catch { /* bozuk kayıt — %100'de kal */ }
  const olcekUygula = () => {
    KAM_OLCEKLER.forEach((o) => { if (o.sinif) kutu.classList.remove(o.sinif); });
    const secili = KAM_OLCEKLER[kademe];
    if (secili.sinif) kutu.classList.add(secili.sinif);
    if (olcekDugme) olcekDugme.textContent = secili.etiket;
    // Büyüyen kutu ekranın dışına taşabilir; sınırlama yeniden koşsun.
    uygula();
      };
  olcekUygula();
  if (olcekDugme) {
    olcekDugme.onclick = () => {
      kademe = (kademe + 1) % KAM_OLCEKLER.length;
      try { localStorage.setItem(anahtarOlcek, String(kademe)); } catch { /* boş */ }
      olcekUygula();
    };
  }

  /* --- ekrana sığdır --- */
  const buyutDugme = rol("buyut");
  const buyutYaz = (buyuk) => {
    kutu.classList.toggle("buyuk", buyuk);
    if (buyutDugme) {
      buyutDugme.textContent = buyuk ? "⤡" : "⤢";
      buyutDugme.title = buyuk ? "Küçült" : "Ekrana sığdır";
      buyutDugme.setAttribute("aria-label", buyutDugme.title);
      buyutDugme.setAttribute("aria-pressed", buyuk ? "true" : "false");
    }
    // Küçülürken sürüklenmiş konum yeniden sınırlanmalı: pencere
    // büyükken değişmiş olabilir.
    if (!buyuk) uygula();
      };
  if (buyutDugme) buyutDugme.onclick = () => buyutYaz(!kutu.classList.contains("buyuk"));
  // Esc ile çıkış: ekranı kaplayan bir şeyden çıkışın beklenen yolu.
  // Diğer Esc davranışlarının önüne geçmesin diye yalnızca büyükken
  // yakalıyoruz ve olayı durduruyoruz.
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && kutu.classList.contains("buyuk")) {
      e.stopPropagation();
      buyutYaz(false);
    }
  }, true);

  /* --- gizle --- KAMERAYI KAPATMIYOR, yalnız kutuyu gizliyor. */
  const kapatDugme = rol("kapat");
  if (kapatDugme) {
    kapatDugme.onclick = () => {
      S.kamKutuKapali[ad] = true;
      // Büyük hâlde gizlemek, geri açınca ekranı kaplayan bir kutuyla
      // karşılaşmak demek olurdu.
      buyutYaz(false);
      kutu.classList.add("gizli");
      kamSahnedeYaz(ad);
      // Gizli kutu için Pi'yi meşgul etmenin sebebi yok.
      izleAkisTazele();
      gunluk(`${kamEtiket(ad)} sahneden gizlendi — `
             + `Kamera sekmesindeki "Sahnede" düğmesiyle geri açılır`);
    };
  }

}
