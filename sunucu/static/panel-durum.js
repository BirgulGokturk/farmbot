/* Küçük durum parçaları — panelin bir parçası.
 *
 * Kamera seçimi, eğriler, geri alma kutusu, bağlantı tanıları ve dizi
 * şeridi. Tek başına dosya olacak kadar büyük değiller, konuları da
 * ortak: kullanıcıya o anki durumu söylüyorlar.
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

/* ====================================================== kamera secimi
 *
 * KALİBRASYON VE GÖRÜNTÜ İŞLEME BURADAYDI, İKİSİ DE KALDIRILDI.
 * Ölçüm yöntemleri, elle giriş, filiz bulma, bitki ölçümü, görüntü
 * çözümleme ve maske katmanı birlikte silindi; sunucudaki karşılıkları
 * da (`kalibrasyon.py`, `tespit.py`, `goruntu.py`, `filiz.py`,
 * `bitkiolcum.py`, `gorus/`, `tanima.py`) gitti. Mimari baştan
 * kurulacak.
 *
 * Burada kalan tek iş: panelin hangi kameraya baktığını yönetmek.
 */

/** Panelin kamera seçimini değiştirir; kart ve görüntü bölümü hep
 *  aynı kameraya bakıyor. */
function kamSecimDegistir(ad) {
  if (!ad || ad === S.kamSecim) return;
  S.kamSecim = ad;
}

/* ============================================================== eğriler
 *
 * Sabit "günde X ml" yerine bitkinin YAŞINA göre değer. Değerlendirme
 * sunucuda (`egriler.py`); panelin işi yalnız listeyi taşımak.
 *
 * DÜZENLEYİCİ KALDIRILDI. Kurulum sekmesindeki eğri kartı — şablon seçici,
 * grafik, nokta tablosu — kullanılmıyordu. EĞRİLERİN KENDİSİ DURUYOR:
 * sulama deseni ve bitkinin yaşa göre yayılım/yükseklik hesabı onlara
 * bakıyor (`sulama.guncel_yaricap_mm`), 3B sahne de aynı listeden çiziyor.
 * Giden yalnız düzenleme arayüzü; veri, sunucu hesabı ve çizim yerinde.
 */
async function egrileriYukle() {
  try {
    const y = await apiIste("/api/egriler");
    S.egriler = y.egriler || [];
    // Sahne bitkinin yaşa göre çapını bu listeden çiziyor.
    if (window.Tarla && window.Tarla.egrilerDegisti) window.Tarla.egrilerDegisti(S.egriler);
  } catch (hata) { /* eğri yoksa sorun değil */ }
}


/* ============================================================== geri alma
 *
 * Silme HEMEN uygulanıyor — yarı silinmiş bir nokta diziye, sınır denetimine
 * ve haritaya "var" görünürdü. Kayıtlar sunucuda 30 saniye bekliyor; bu şerit
 * o pencereyi gösteriyor ve geri sayım bitince kendini kapatıyor.
 *
 * Onay penceresinin yerine geçiyor: "12 nokta silinecek, emin misiniz?"
 * sorusu hangi 12 olduğunu göstermiyor, geri alma ise gösteriyor.
 */
const GERI = { kimlik: null, biter: 0, sayac: null };

function geriAlKapat() {
  GERI.kimlik = null;
  if (GERI.sayac) { clearInterval(GERI.sayac); GERI.sayac = null; }
  const serit = $("#geri-al-serit");
  if (serit) serit.classList.add("gizli");
}

/** Sunucudan gelen `geri_al` özetini şeride koyuyor. */
function geriAlGoster(parti) {
  if (!parti || !parti.kimlik) return;
  const serit = $("#geri-al-serit");
  if (!serit) return;
  if (GERI.sayac) clearInterval(GERI.sayac);

  GERI.kimlik = parti.kimlik;
  GERI.biter = Date.now() + (Number(parti.kalan_sn) || 0) * 1000;

  const adlar = (parti.adlar || []).filter(Boolean);
  const kuyruk = parti.adet > adlar.length ? ` … ve ${parti.adet - adlar.length} tane daha` : "";
  $("#geri-al-metin").innerHTML =
    `<b>${kacisli(parti.aciklama)}</b>` +
    (adlar.length ? ` <span class="alt-not">${kacisli(adlar.join(", "))}${kacisli(kuyruk)}</span>` : "");
  serit.classList.remove("gizli");

  const tik = () => {
    const kalan = Math.max(0, Math.ceil((GERI.biter - Date.now()) / 1000));
    $("#geri-al-sayac").textContent = `${kalan} sn`;
    if (kalan <= 0) geriAlKapat();
  };
  tik();
  GERI.sayac = setInterval(tik, 250);
}

async function geriAlUygula() {
  const kimlik = GERI.kimlik;
  if (!kimlik) return;
  geriAlKapat();
  try {
    const y = await apiIste("/api/geri-al", {
      method: "POST", body: JSON.stringify({ kimlik }),
    });
    gunluk(`✓ ${y.mesaj}`, "ok");
    await noktalariYukle();
  } catch (hata) {
    gunluk(`✕ Geri alınamadı: ${hata.message}`, "hata");
  }
}


/* ======================================================= bağlantı tanıları
 *
 * Panel eskiden ham hatayı gösteriyordu:
 *
 *     PLC ile konuşulamadı (192.168.1.88:502): timed out
 *
 * Bu cümle neyin koptuğunu söylüyor ama ne yapılacağını söylemiyor. Metinler
 * artık ajandaki `tani.py` tablosunda; ajan durum paketiyle hazır hâlde
 * gönderiyor, panel yalnız çiziyor. Aynı tablodan `tanila.py` de okuduğu
 * için komut satırındaki ipucu ile buradaki hiçbir zaman ayrışmıyor.
 *
 * TEK istisna aşağıdaki: ajan sunucuya bağlanamadığında ajandan bir şey
 * gelemez, o yüzden bu arızayı panel kendi biliyor.
 */
const TANI_YEREL = {
  ajan_yok: {
    kimlik: "ajan_yok",
    baslik: "Raspberry Pi sunucuya bağlı değil",
    ne_koptu: "Panel sunucusu çalışıyor ama ajandan haber gelmiyor — " +
              "makineye hiçbir komut ulaşmıyor.",
    sebepler: [
      "Pi kapalı, uyanmamış ya da ağdan düşmüş.",
      "Ajan servisi çalışmıyor ya da çökmüş.",
      "Pi'nin internet erişimi yok (bulut sunucusuna ulaşamıyor).",
      "AJAN_JETONU sunucudakiyle aynı değil — bağlantı reddediliyor.",
    ],
    adimlar: [
      // Adresi sabit yazmak yanlis yonlendiriyordu: Pi yeniden kurulunca
      // Tailscale adresi degisti ve tani olu bir adresi onermeye devam etti.
      // Tarayici zaten dogru adresten baglandi; onu soyluyoruz.
      `Pi'ye bağlanın:  ssh batupi@${location.hostname}`,
      "Servisi kontrol edin:  systemctl status farmbot-ajan",
      "Günlüğe bakın:  journalctl -u farmbot-ajan -n 50",
      "Pi'nin internetini deneyin:  ping -c3 1.1.1.1",
      "Jetonu karşılaştırın: ayarlar.json'daki `jeton` ile sunucudaki " +
      "AJAN_JETONU aynı olmalı.",
    ],
  },
};

function taniKarti(t) {
  const liste = (dizi, sinif) => (dizi || []).length
    ? `<ul class="${sinif}">${dizi.map((x) => `<li>${kacisli(x)}</li>`).join("")}</ul>` : "";
  // Katlanabilir: acikken tani ekranin yarisini yiyip sahneyi kose sikistiriyordu.
  // Ozet satiri neyin koptugunu zaten soyluyor; ayrinti isteyen aciyor.
  return `<details class="tani">
    <summary class="tani-bas">⚠ ${kacisli(t.baslik)} <span class="tani-ne">${kacisli(t.ne_koptu)}</span></summary>
    ${t.ham ? `<div class="tani-ham"><code>${kacisli(t.ham)}</code></div>` : ""}
    <div class="tani-govde">
      <div><span class="tani-etiket">Olası sebep</span>${liste(t.sebepler, "tani-sebep")}</div>
      <div><span class="tani-etiket">Ne yapmalı</span>${liste(t.adimlar, "tani-adim")}</div>
    </div>
  </details>`;
}

/** Etkin tanıları çiziyor. Boşsa bant hiç görünmüyor. */
function tanilariCiz(d) {
  const bant = $("#tani-bant");
  if (!bant) return;
  const hepsi = [];
  // Ajan bağlı değilse ajandan tanı gelemez — bunu panel kendi söylüyor.
  if (!d || !d.bagli) hepsi.push(TANI_YEREL.ajan_yok);
  else (d.tanilar || []).forEach((t) => t && t.baslik && hepsi.push(t));

  const imza = hepsi.map((t) => t.kimlik + (t.ham || "")).join("|");
  if (imza === S.taniImzasi) return;      // aynı tanı — DOM'a dokunma
  S.taniImzasi = imza;

  bant.classList.toggle("gizli", !hepsi.length);
  $("#tani-liste").innerHTML = hepsi.map(taniKarti).join("");
}

/* ------------------------------------------------------- çalışan dizi
 *
 * Sulama, ekim ve "sırayla gez" hep bir DİZİ olarak koşuyor: makineye
 * gönderilen şey adım listesi. Bu gösterge o dizinin kaçıncı adımda
 * olduğunu ve hata verirse nerede durduğunu yazıyor.
 *
 * SAYFA SEVİYESİNE ÇIKTI. Eskiden Kurulum sekmesindeki program kartının
 * içindeydi. Program editörü kaldırıldı, ama gösterge onun parçası
 * değildi: sulama Bahçe sekmesinden başlatılıyor ve ilerlemesi başka
 * bir sekmede duruyordu. Şerit artık üst bantlarla aynı yerde, hangi
 * sekmede olursanız olun görünüyor.
 */
function diziGuncelle(d) {
  if (!d) return;
  const bant = $("#dizi-bant"), kutu = $("#dizi-ilerleme");
  if (!bant || !kutu) return;
  if (d.calisiyor || d.hata) {
    const oran = d.toplam ? Math.round((d.adim / d.toplam) * 100) : 0;
    kutu.innerHTML =
      (d.calisiyor
        ? `<b>${kacisli(d.ad)}</b> — adım ${d.adim}/${d.toplam}` +
          (d.tekrar > 1 ? ` · tur ${d.tur}/${d.tekrar}` : "") +
          `<br><span class="ornek" style="margin-top:4px;display:block">${kacisli(d.aciklama || "")}</span>
           <div class="adim-cubuk"><i style="width:${oran}%"></i></div>`
        : "") +
      (d.hata ? `<div class="rozet-uyari" style="display:block;margin-top:8px">
                   <button type="button" id="dizi-hata-kapat" title="uyarıyı kapat"
                           aria-label="uyarıyı kapat"
                           style="float:right;background:none;border:0;color:inherit;
                                  cursor:pointer;font-size:15px;line-height:1;
                                  padding:0 2px">×</button>
                   ✕ Dizi ${d.adim}. adımda durdu: ${kacisli(d.hata)}</div>` : "");
    bant.classList.remove("gizli");
    /* ŞERİT KAPATILABİLİR OLDU. Hata yalnız YENİ bir dizi başlayınca
       temizleniyordu; o güne kadar uyarı ekranda kalıyor ve ajan yeniden
       başlatılmadan gitmiyordu. Üstelik "Diziyi durdur" hatayı yazıyor,
       yani durdurmak silinemeyen bir uyarı üretiyordu.

       KAPATMA AJANA GİDİYOR, yalnız gizlemiyor: durum paketi saniyede bir
       geliyor ve yerel olarak gizlenen şerit bir sonraki pakette geri
       gelirdi. */
    const kapat = $("#dizi-hata-kapat");
    if (kapat) kapat.onclick = () => komutGonder("dizi_hata_temizle", {});
  } else {
    bant.classList.add("gizli");
  }
}


/* ------------------------------------------------------------------ kamera */
// Kamera bir eklenti: kapaliyken makinenin hicbir islevi etkilenmiyor.
// Dugme calisma anini degistiriyor, ayar dosyasina yazmiyor — panelden
// yapilan gecici bir deneme yeniden baslatmada surpriz olmasin.