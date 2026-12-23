/* Tarım Robotu paneli — canlı veri, grafikler ve hareket kontrolü.
 *
 * Tek dosya, derleme adımı yok: Pi'ye ya da buluta kopyalanan HTML doğrudan
 * çalışıyor. Veri iki yoldan geliyor:
 *   - GET /api/gecmis  → grafiğin geçmişi (sayfa açılınca bir kez)
 *   - WS  /ws/panel    → yeni ölçümler ve durum değişiklikleri (anlık)
 * Komutlar POST /api/komut ile gidiyor; orada hata kodunu ve ajanın yanıtını
 * beklemek WebSocket'e göre çok daha kolay.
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


const S = {
  jeton: localStorage.getItem("farmbot_jeton") || "",
  // Toprak probunun havada/suda okuduğu ham uçlar. Ajan `durum` paketinde
  // bildiriyor; gelene kadar teorik uçlar kullanılıyor.
  toprakKalib: { kuru: 1023, islak: 0 },
  // KAMERALAR — birden çok. Aşağıdaki üç sözlük KAMERA ADINA göre
  // anahtarlı: bir kameranın hâli ötekini etkilemesin diye. Tek bir alan
  // paylaşmak, iki kameranın birbirinin karesini/çözümlemesini ezmesi
  // demekti.
  kameralar: [],            // ajandan gelen kamera künyeleri (sıralı)
  kamSecim: "",             // Ayarlar kartının işlediği kamera
  kamKutuKapali: {},        // ad -> sahnedeki yüzen kutu kullanıcı tarafından gizlendi mi
  sonKare: {},              // ad -> {adres, canli, ts}
  kamMaskeler: {},          // ad -> maske katmanı açık mı
  kamFps: {},               // ad -> {damga:[], yazi} — kare/sn sayacı
  kamCanliElle: {},         // ad -> kullanıcı canlıyı elle kapattı mı
  dakika: 60,
  ws: null,
  jogAktif: null,        // {eksen, yon, dugme} — şu an basılı tutulan jog
  jogSayac: null,        // yenileme zamanlayıcısı
  enable: false,
  grafikler: {},
  roleDurum: { su_pompasi: false, hava_pompasi: false, isik: false },
  kalibElle: {},           // kalibrasyonda elle girilip henüz kaydedilmemiş kutular
  noktalar: [],
  bolgeler: [],
  dikim: [],        // sunucudaki dikim alanları (sunucu/dikim.py)
  ucAyarDuzenleniyor: false,
  sonGozler: null,      // tohumluk gözleri imzası
  gozDuzenleniyor: false,
  kamAyarTaslak: null,  // Kameralar bölümünde düzenlenen, henüz kaydedilmemiş tanımlar
  tepsiler: [],         // gözlü dikim alanları, gözleriyle
  tepsiSecim: [],       // seçili göz adları
  ucDurum: null,        // ajandan gelen son kafa durumu (üç baş, tohumluk)
  ekimOnay: null,       // onay bekleyen ekim oturumu (sunucudan)
  ekimAyar: {},         // onay anahtarı ve süreler
  bolgeDuzenleniyor: false,   // kullanıcı yazarken durum akışı üzerine yazmasın
  sinirlar: null,        // ajandan gelen yumuşak sınırlar
  sekme: localStorage.getItem("farmbot_sekme") || "izle",
  kalibImza: "",         // kalibrasyon tablosunu boşuna yeniden çizmemek için
  guvenliZ: null,        // X/Y hareketi için gereken en düşük Z (ajandan)
  taniImzasi: "",        // etkin tanılar — aynıysa DOM'a dokunmuyoruz
  kip: null,             // Arduino'nun kipi: "oto" | "manuel"
  sonKonum: null,
  ajanBagli: false,
  satirlar: [],          // tablo görünümü için son ölçümler
  arduinoCalisma: null, // kartın çalışma süresi (sn); geriye giderse kart yeniden başlamış
  sonZaman: 0,
};

const $ = (secici) => document.querySelector(secici);
const $$ = (secici) => Array.from(document.querySelectorAll(secici));

// Grafik renkleri CSS'ten okunuyor: tema tek yerden değişsin.
const kok = getComputedStyle(document.documentElement);
const RENK = {
  seri1: kok.getPropertyValue("--seri-1").trim(),
  seri2: kok.getPropertyValue("--seri-2").trim(),
  seri3: kok.getPropertyValue("--seri-3").trim(),
  metin3: kok.getPropertyValue("--metin-3").trim(),
  yuzey: kok.getPropertyValue("--yuzey").trim(),
  cizgi: "rgba(255,255,255,.07)",
};

/* ------------------------------------------------------------------ yardımcı */
const sayi = (deger, basamak = 1) =>
  deger === null || deger === undefined || Number.isNaN(deger) ? "—" : Number(deger).toFixed(basamak);

/** Değeri OLDUĞU çözünürlükte yazar: 26 -> "26", 26,3 -> "26,3".
 *
 * Neden sabit basamak değil: DHT11 tam sayı üretiyor. `toFixed(1)` ile
 * yazınca kartta "26,0" görünüyor ve bu, sensörün ondalık ölçtüğü
 * izlenimini veriyor — ölçmüyor. Değer ajanda zaten sensörün
 * çözünürlüğüne yuvarlandığı için (bkz. ajan/arduino.py, Duzeltici)
 * burada yapılacak doğru şey, o çözünürlüğü olduğu gibi göstermek. */
const sayiCoz = (deger, azami = 2) => {
  if (deger === null || deger === undefined || Number.isNaN(deger)) return "—";
  const n = Number(deger);
  for (let b = 0; b < azami; b++) {
    if (Math.abs(n - Number(n.toFixed(b))) < 1e-9) return n.toFixed(b);
  }
  return n.toFixed(azami);
};

/** Toprak probunun ham ADC değerini yüzdeye çevirir.
 *
 *  Ham değer kurudukça YÜKSELİYOR, yani yön ters. Ölçek 0-1023 varsayılamaz:
 *  gerçek prob suda sıfır okumuyor (saf su bile sonsuz iletken değil, üstelik
 *  modülün seri direnci bölücüyü kaydırıyor). Suya sokulunca ham ~590 okuyan
 *  bir prob, 0-1023'e göre "%42" der ve panel hiçbir zaman ıslak göstermez.
 *
 *  Bu yüzden iki uç ölçülüp ajanın ayarına yazılıyor (`toprak-kalibre.py`) ve
 *  buradan okunuyor. Kalibrasyon gelmediyse teorik uçlara düşüyoruz — yanlış
 *  ama en azından eski davranışla aynı. */
const toprakYuzde = (ham) => {
  if (ham === null || ham === undefined) return null;
  const kuru = S.toprakKalib.kuru, islak = S.toprakKalib.islak;
  // Aralık sıfırlanırsa (iki uç eşit girilmişse) bölme patlar; teorik uca dön.
  const aralik = kuru - islak;
  if (!aralik) return Math.max(0, Math.min(100, ((1023 - ham) / 1023) * 100));
  return Math.max(0, Math.min(100, ((kuru - ham) / aralik) * 100));
};

function saatEtiketi(ts, uzunAralikMi) {
  const t = new Date(ts * 1000);
  const iki = (n) => String(n).padStart(2, "0");
  const saat = `${iki(t.getHours())}:${iki(t.getMinutes())}`;
  return uzunAralikMi ? `${iki(t.getDate())}.${iki(t.getMonth() + 1)} ${saat}` : saat;
}

function gunluk(metin, sinif = "") {
  // "ok" sınıfı CSS'te .ok-satir; sınıf adını burada eşliyoruz.
  if (sinif === "ok") sinif = "ok-satir";
  const kutu = $("#gunluk");
  const satir = document.createElement("div");
  if (sinif) satir.className = sinif;
  const zaman = new Date().toLocaleTimeString("tr-TR");
  satir.innerHTML = `<span class="saat">${zaman}</span>${metin}`;
  kutu.prepend(satir);
  while (kutu.children.length > 200) kutu.lastChild.remove();
  // Şerit kapalıyken de son satır başlıkta görünsün: kapatan kullanıcı
  // yine de "az önce ne oldu" sorusunun cevabını görebilmeli.
  const ozet = $("#gunluk-son");
  if (ozet) ozet.textContent = "· " + metin.replace(/<[^>]*>/g, "").slice(0, 70);
}

/* -------------------------------------------------------------------- komut */
async function komutGonder(ad, arg = {}) {
  try {
    const yanit = await fetch(`/api/komut?jeton=${encodeURIComponent(S.jeton)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ad, arg }),
    });
    const govde = await yanit.json().catch(() => ({}));
    if (!yanit.ok) {
      gunluk(`✕ ${ad}: ${govde.detail || yanit.statusText}`, "hata");
      return null;
    }
    // "sessiz" komutlar (jog yenilemesi, önizleme sorgusu) günlüğe düşmüyor:
    // saniyede birkaç kez tekrarlanan bir sorgu, gerçek olayları kaydırırdı.
    if (!govde.sessiz) {
      gunluk(govde.ok ? `✓ ${govde.mesaj}` : `✕ ${govde.mesaj}`, govde.ok ? "ok" : "hata");
      /* SESLER BURADAN. Tek geçit: her panel düğmesi `komutGonder`den
       * geçiyor, dolayısıyla ses de tek yerde bağlanıyor — her düğmeye
       * ayrı ayrı eklemek, bir sonraki düğmede unutulmak demekti.
       *
       * SU SESİ BURADA YOK, bilerek: o kartın bildirdiği pompa
       * durumundan sürülüyor (`roleDurumSenkron`). Komuta bağlasaydık
       * pompa çalışmadığında da su sesi duyururduk. */
      if (window.Ses) {
        if (!govde.ok) Ses.hata();
        else if (ad === "dizi_baslat") Ses.basladi();
        else if (ad === "dizi_durdur") Ses.bitti();
        else if (ad === "uc_sec" || ad === "servo_aci_sur") Ses.tik();
      }
    }
    return govde;
  } catch (hata) {
    gunluk(`✕ ${ad}: sunucuya ulaşılamadı (${hata.message})`, "hata");
    return null;
  }
}

/* ------------------------------------------------------------ noktalar API */
async function apiIste(yol, secenek = {}) {
  const ayirac = yol.includes("?") ? "&" : "?";
  const yanit = await fetch(`${yol}${ayirac}jeton=${encodeURIComponent(S.jeton)}`, {
    headers: { "Content-Type": "application/json" },
    ...secenek,
  });
  const govde = await yanit.json().catch(() => ({}));
  if (!yanit.ok) throw Object.assign(new Error(govde.detail || yanit.statusText), { kod: yanit.status });
  return govde;
}

/** Nokta makinenin yumuşak sınırlarının dışında mı?
 *  Sınırlar ajandan geliyor (durum.sinirlar); panel bunları yalnızca
 *  göstermek için kullanıyor — asıl denetim ajanda. */
function sinirDisi(nokta) {
  const s = S.sinirlar;
  if (!s) return null;
  const disarida = ["x", "y", "z"].filter((eksen) => {
    const sinir = s[eksen];
    if (!sinir || sinir.min == null || sinir.max == null) return false;
    return nokta[eksen] < sinir.min - 0.5 || nokta[eksen] > sinir.max + 0.5;
  });
  return disarida.length ? disarida.map((e) => e.toUpperCase()).join(", ") : null;
}
