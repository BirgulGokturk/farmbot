/* Ölçüm kanalları ve jog — panelin bir parçası.
 *
 * Hangi kanalın verisi geliyor, kart görünürlüğü, jog denetimi ve eksen
 * penceresi.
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

const KANAL_VAR = {};

/* ------------------------------------------------- kanal başına SON OKUMA
 * Kart "—" gösterirken grafiğin dolu olması BU yüzdendi: grafik geçmişin
 * tamamını çiziyor, kart ise yalnız EN SON pakete bakıyordu. DHT11 iki
 * okumadan birini düşürüyor (sağlama hatası, veri sayfası aralığı dışı,
 * 0xFF) ve o paketlerde `hava_nem` null geliyor. Ajan bunu doğru yapıyor —
 * uydurma sayı üretmiyor — ama kart, on saniye önce ölçülmüş gerçek bir
 * değeri "hiç ölçülmemiş" gibi gösteriyordu.
 *
 * Artık her kanalın son GERÇEK okuması saklanıyor. Kart onu yazıyor ve
 * paketin gerisinde kaldıysa kaç zaman önce alındığını söylüyor. Toprak
 * nemi için bu ayrıca gerekli: prob yalnız daldığında ölçüyor, aradaki
 * bütün paketlerde null — ama iki saat önceki okuma hâlâ bildiğimiz şey.
 *
 * YAŞ, DUVAR SAATİYLE DEĞİL, EN SON PAKETLE ölçülüyor: tarayıcının saati
 * Pi'ninkiyle tutmayabilir, aradaki fark yaşa karışmasın. Ajan tamamen
 * susarsa yaş donar — o durumu üst çubuktaki Raspberry Pi ışığı söylüyor,
 * burada ikinci kez söylemiyoruz. */
const SON_OKUMA = {};

/** Yaşı okunur yapar: "12 sn", "4 dk", "2 sa". */
function yasKisa(sn) {
  if (sn < 90) return `${Math.round(sn)} sn`;
  if (sn < 5400) return `${Math.round(sn / 60)} dk`;
  if (sn < 172800) return `${Math.round(sn / 3600)} sa`;
  return `${Math.round(sn / 86400)} gün`;
}

/** Pakette değeri OLAN kanalları saklar. Null yazmıyor: null "ölçüm yok"
 *  demek, "ölçüm sıfır" değil — eskisini silmek bilgiyi yok etmek olurdu. */
function okumalariSakla(o) {
  if (!o) return;
  const ts = Number(o.ts) || SON_PAKET.ts || 0;
  const ham = o.ham || {};
  for (const ad of OLCUM_KANALLARI) {
    const deger = o[ad];
    if (deger === null || deger === undefined) continue;
    SON_OKUMA[ad] = { deger, ts, ham: ham[ad] == null ? null : ham[ad] };
  }
  if (o.dht && o.dht !== "yok") SON_PAKET.dht = o.dht;
  if (ts > SON_PAKET.ts) SON_PAKET.ts = ts;
}

//: Kartlarda gösterilen ve yaşı izlenen kanallar.
const OLCUM_KANALLARI = ["hava_sicaklik", "hava_nem", "toprak_nem",
                         "basinc", "bmp_sicaklik", "rakim"];

//: En son görülen paketin zamanı ve o paketin bildirdiği DHT modeli.
const SON_PAKET = { ts: 0, dht: "" };

/** Bir kanalın son okuması: {deger, ham, yas} ya da hiç ölçülmediyse null. */
function okuma(ad) {
  const o = SON_OKUMA[ad];
  if (!o) return null;
  return { deger: o.deger, ham: o.ham, yas: Math.max(0, SON_PAKET.ts - o.ts) };
}

function kanallariTara(kaynak) {
  let yeni = false;
  for (const [ad, deger] of Object.entries(kaynak || {})) {
    if (deger !== null && deger !== undefined && !KANAL_VAR[ad] && ad !== "ts" && ad !== "kip") {
      KANAL_VAR[ad] = true;
      yeni = true;
    }
  }
  return yeni;
}

function gorunurlukGuncelle() {
  $$("[data-kanallar]").forEach((el) => {
    const varMi = el.dataset.kanallar.split(",").some((k) => KANAL_VAR[k.trim()]);
    el.classList.toggle("gizli", !varMi);
  });
  // Grafik açıklamasında olmayan seriyi de göstermeyelim.
  $$("[data-kanal]").forEach((el) => el.classList.toggle("gizli", !KANAL_VAR[el.dataset.kanal]));

  const hicbiri = !$$("[data-kanallar]:not(.gizli)").length;
  $("#veri-yok").classList.toggle("gizli", !hicbiri);
  // Gizliyken yeniden boyutlanan grafik yanlış ölçüde kalıyor.
  Object.values(S.grafikler).forEach((g) => g.resize());
}

/* ------------------------------------------------------- tıkla-çalış jog */
// PLC'nin jog bitleri MANDAL: 1 yazılınca eksen durmaz. Düğmeyi basılı tutmak
// yerine tıklayıp bırakmak, "parmağını çekince durur" güvencesini ortadan
// kaldırıyor — o yüzden koruma tamamen ajana bindi:
//   · panel açık kaldığı sürece yenileme gider; sekme gizlenir, pencere odağı
//     giderse ya da soket koparsa yenileme durur ve eksen 1,2 sn'de durur
//   · yumuşak sınıra yaklaşan ekseni ajanın bekçisi kendiliğinden durdurur
//   · her yenilemede yasak bölge ileri-bakışı tekrarlanır
const JOG_YENILEME_MS = 300;

function jogYolla(eksen, yon, basili) {
  if (!S.ws || S.ws.readyState !== WebSocket.OPEN) return;
  S.ws.send(JSON.stringify({ tip: "jog", eksen, yon, basili }));
}

function jogAcKapa(eksen, yon, dugme) {
  const a = S.jogAktif;
  if (a && a.eksen === eksen && a.yon === yon) { jogDurdur(); return; }
  // Aynı anda tek eksen: başka bir yöne geçmeden önce mevcut jog kapanır.
  if (a) jogDurdur();
  if (dugme && dugme.disabled) return;

  S.jogAktif = { eksen, yon, dugme };
  if (dugme) dugme.classList.add("basili");
  jogYolla(eksen, yon, true);
  S.jogSayac = setInterval(() => jogYolla(eksen, yon, true), JOG_YENILEME_MS);
}

function jogDurdur() {
  if (!S.jogAktif) return;
  const { eksen, yon, dugme } = S.jogAktif;
  clearInterval(S.jogSayac);
  S.jogSayac = null;
  S.jogAktif = null;
  if (dugme) dugme.classList.remove("basili");
  // İki kez: tek "bırak" paketi düşerse eksen kiranın dolmasını bekler.
  jogYolla(eksen, yon, false);
  setTimeout(() => jogYolla(eksen, yon, false), 60);
}

/* -------------------------------------------------------------- eksen penceresi
 *
 * SORUN: Chart.js y eksenini varsayılan olarak VERİYE göre sıkıştırıyor.
 * Ortam sabitken basınç 906,5 ile 907,1 arasında geziniyor; eksen o 0,6
 * hPa'ya yakınlaşınca sensör gürültüsü ekranı baştan başa kaplayan bir dağ
 * silsilesi gibi görünüyor. Grafik teknik olarak doğru, söylediği şey
 * yanlış: "basınç çok oynuyor" diyor, oysa basınç neredeyse sabit.
 *
 * ÇÖZÜM: her kanalın ANLAMLI bir en küçük penceresi var. Veri o pencerenin
 * içinde kalıyorsa eksen küçülmüyor; dışına çıkarsa pencere büyüyor ama
 * asla en küçüğün altına inmiyor. Yani grafiğin dikey ölçeği "bu kanalda
 * kaç birimlik değişim önemlidir" sorusunun cevabı oluyor.
 */

/** 1-2-5 merdiveninden yuvarlak adım. 0,37 -> 0,5; 23 -> 20; 1400 -> 1000. */
function guzelAdim(kaba) {
  if (!(kaba > 0)) return 1;
  const us = Math.pow(10, Math.floor(Math.log10(kaba)));
  const n = kaba / us;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * us;
}

/** Adıma göre kaç ondalık gösterilsin. 5 -> 0, 0,5 -> 1, 0,05 -> 2. */
const adimBasamak = (adim) => (adim >= 1 ? 0 : adim >= 0.1 ? 1 : 2);

/**
 * @param veriAlt/veriUst  verinin gerçek en küçük/en büyük değeri
 * @param enAz             bu kanalın göreceği EN KÜÇÜK pencere
 * @param sinir            [alt, üst] fiziksel sınır ya da null
 *                         (nem %0-100'ün, açı 0-180'in dışına çıkamaz)
 * @returns {alt, ust, adim} — hepsi `adim`ın tam katı
 */
function eksenPenceresi(veriAlt, veriUst, enAz, sinir) {
  if (!isFinite(veriAlt) || !isFinite(veriUst)) return null;
  // Veri kenara yapışmasın diye %20 pay; ama en küçük pencere yine kural.
  const aralik = Math.max((veriUst - veriAlt) * 1.2, enAz);
  const orta = (veriAlt + veriUst) / 2;
  // Hedef 4-6 aralık: daha azında eksen okunmuyor, daha çoğunda etiketler
  // birbirine giriyor.
  const adim = guzelAdim(aralik / 5);
  let alt = Math.floor((orta - aralik / 2) / adim) * adim;
  let ust = Math.ceil((orta + aralik / 2) / adim) * adim;
  if (sinir) {
    const [sAlt, sUst] = sinir;
    // Sınırın dışına taşan payı öbür tarafa aktarıyoruz: pencere daralmıyor,
    // yalnız kayıyor. Daraltsaydık "en az şu kadar görünsün" kuralı bozulurdu.
    if (sAlt != null && alt < sAlt) { ust += sAlt - alt; alt = sAlt; }
    if (sUst != null && ust > sUst) {
      const kayma = ust - sUst;
      ust = sUst;
      alt = sAlt == null ? alt - kayma : Math.max(sAlt, alt - kayma);
    }
    alt = Math.floor(alt / adim) * adim;
    ust = Math.ceil(ust / adim) * adim;
    if (sAlt != null) alt = Math.max(alt, sAlt);
    if (sUst != null) ust = Math.min(ust, sUst);
  }
  // Yuvarlama her ikisini de aynı değere getirdiyse (tek noktalı veri)
  // en az bir adım aç.
  if (ust <= alt) ust = alt + adim;
  return { alt, ust, adim };
}
