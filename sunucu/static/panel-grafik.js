/* Grafikler ve ölçüm kartları — panelin bir parçası.
 *
 * Düzleştirme (aykırı değer eleme), grafik kurulumu, geçmiş yükleme,
 * ölçüm kartları ve özet.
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

/* --------------------------------------------------- grafik düzleştirmesi
 * Grafikler ham seriyi değil, düzleştirilmiş seriyi çiziyor: önce aykırı
 * değerler ayıklanıyor, sonra 10'luk hareketli ortalama alınıyor. Sensör
 * gürültüsü grafikte gerçek bir olay gibi görünüyordu.
 *
 * YALNIZ GRAFİKTE. Kartlardaki anlık değer ve tablo ham kalıyor, veritabanına
 * da ham giriyor. Düzleştirme bir görüntüleme kararı; veriyi değiştirirse
 * "sensör ne dedi" sorusunun cevabı kaybolur.
 *
 * Aykırı ölçütü: noktanın KENDİSİ HARİÇ önceki pencerenin ortalamasından
 * 2 standart sapmadan fazla sapması. Normal dağılımda ±2σ ≈ %95,4 — sizin
 * dediğiniz %96'nın karşılığı bu. (±3σ %99,7'dir; "altı sigma" adı ±6σ'dan
 * gelir ve pratikte hiçbir şeyi elemez.) Kendisini hesaba katmamak önemli:
 * aykırı değer kendi eşiğini şişirirdi.
 */
const DUZ_PENCERE = 10;      // kaç ölçümün ortalaması
const DUZ_SIGMA   = 2;       // ±2σ ≈ %95,4
const DUZ_ARDISIK = 3;       // bu kadar üst üste elenen nokta artık gürültü değil

function duzlestir(dizi, taban) {
  const gecerli = (x) => x !== null && x !== undefined && !Number.isNaN(x);
  const temiz = [];
  let ardisikElenen = 0;

  for (let i = 0; i < dizi.length; i++) {
    const x = Number(dizi[i]);
    if (!gecerli(dizi[i])) { temiz.push(null); continue; }

    // Kendisi hariç, en yakın geçerli DUZ_PENCERE değer.
    const onceki = [];
    for (let j = i - 1; j >= 0 && onceki.length < DUZ_PENCERE; j--) {
      if (temiz[j] !== null) onceki.push(temiz[j]);
    }

    // Dört noktanın altında standart sapma anlamlı değil; eleme yapmıyoruz.
    if (onceki.length >= 4) {
      const ort = onceki.reduce((a, b) => a + b, 0) / onceki.length;
      const sapma = Math.sqrt(
        onceki.reduce((a, b) => a + (b - ort) * (b - ort), 0) / onceki.length);
      /* TABAN ŞART. DHT11 tam sayı basıyor; sensör bir süre aynı değeri
       * verirse sapma tam olarak 0 oluyor ve o andan sonra HER nokta
       * "aykırı" sayılıp grafik donuyordu. Taban, kanalın çözünürlüğü
       * kadar bir sapmayı her zaman normal kabul ediyor. */
      const esik = Math.max(DUZ_SIGMA * sapma, taban);

      /* Ve kademe değişimi elenmemeli. Sulama sonrası nem gerçekten
       * sıçrıyor; bunu aykırı sayıp atarsak pencere eski değerlerde
       * takılı kalıyor ve serinin GERİ KALANI tamamen eleniyor —
       * grafik o noktadan sonra ölüyor. Üst üste birkaç nokta aynı
       * yöne kaçtıysa bu gürültü değil, yeni gerçek. */
      if (Math.abs(x - ort) > esik && ardisikElenen < DUZ_ARDISIK) {
        ardisikElenen++;
        temiz.push(null);
        continue;
      }
    }
    ardisikElenen = 0;
    temiz.push(x);
  }

  // 10'luk hareketli ortalama — nokta kendisi dahil, geriye doğru.
  return temiz.map((_, i) => {
    const p = [];
    for (let j = i; j >= 0 && p.length < DUZ_PENCERE; j--) {
      if (temiz[j] !== null) p.push(temiz[j]);
    }
    return p.length ? p.reduce((a, b) => a + b, 0) / p.length : null;
  });
}

/* Kanalın çözünürlüğü — düzleştirmenin eleme tabanı. Bu kadarlık bir
 * sapma sensörün kendi adım büyüklüğü, gürültü değil. */
const DUZ_TABAN = { sicaklik: 1.0, nem: 1.0, basinc: 0.3 };

/* ------------------------------------------------------------------ grafikler */
function grafikYap(kimlik, seriler, birim, basamak = 1, eksen = {}) {
  const ctx = document.getElementById(kimlik);
  // Bu kanalın en küçük penceresi ve varsa fiziksel sınırları.
  const enAz = eksen.enAz || 1;
  const sinir = eksen.sinir || null;
  return new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: seriler.map((seri, sira) => ({
        label: seri.ad,
        data: [],
        borderColor: [RENK.seri1, RENK.seri2, RENK.seri3][sira] || RENK.seri2,
        backgroundColor: "transparent",
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,          // 8 px çap — dokunmatikte de tutulabilir
        pointHoverBorderWidth: 2,
        pointHoverBorderColor: RENK.yuzey,   // üst üste binen noktalar ayrışsın
        pointHoverBackgroundColor: [RENK.seri1, RENK.seri2, RENK.seri3][sira] || RENK.seri2,
        tension: 0.25,
        spanGaps: true,               // sensör bir tur okunamazsa çizgi kopmasın
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,               // canlı veride animasyon titreme yapıyor
      // index + intersect:false = imleç nereye gelirse gelsin o dikeydeki
      // tüm serilerin değeri görünür. Nokta üstüne gelmeyi beklemek,
      // seyrek noktalı bir grafikte ipucunu neredeyse kullanılmaz kılıyor.
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },   // açıklama HTML tarafında, başlığın altında
        tooltip: {
          backgroundColor: "#26262499",
          borderColor: "#44443f",
          borderWidth: 1,
          padding: 10,
          titleColor: "#fff",
          bodyColor: "#e6e5dc",
          callbacks: {
            label: (bag) => ` ${bag.dataset.label}: ${sayi(bag.parsed.y, basamak)} ${birim}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: RENK.cizgi },
          ticks: { color: RENK.metin3, maxTicksLimit: 7, maxRotation: 0, font: { size: 11 } },
        },
        y: {
          grid: { color: RENK.cizgi },
          border: { display: false },
          /* Eksen sınırını Chart.js'in veriye göre hesapladığı değerden
           * DEVRALIYORUZ. `min`/`max` seçenek olarak sabitlenseydi eksen
           * hiç büyümezdi; burada büyüyebiliyor ama en küçüğün altına
           * inemiyor. */
          afterDataLimits(olcek) {
            const p = eksenPenceresi(olcek.min, olcek.max, enAz, sinir);
            if (!p) return;
            olcek.min = p.alt;
            olcek.max = p.ust;
            // Etiketler adımın tam katlarında: 25, 30, 35 — 26,37 değil.
            olcek.options.ticks.stepSize = p.adim;
            olcek._basamak = adimBasamak(p.adim);
          },
          ticks: {
            color: RENK.metin3,
            font: { size: 11 },
            // Birim BURADA YAZMIYOR: başlıkta bir kez yazıyor (bkz.
            // index.html "Sıcaklık °C"). Her etikete iliştirmek ekseni
            // gereksiz yere kalabalıklaştırıyor.
            callback(v) { return sayi(v, this._basamak != null ? this._basamak : basamak); },
          },
        },
      },
    },
  });
}

function grafikleriKur() {
  /* EN KÜÇÜK PENCERE — her kanal için "kaç birimlik değişim önemlidir".
   *
   *   sıcaklık  10 °C : seranın gün içinde gerçekten gezindiği aralık.
   *                     ±2 °C'lik DHT11 gürültüsü bunun içinde düz kalıyor.
   *   nem       %20   : DHT11'in doğruluğu zaten ±%5; %20'nin altındaki bir
   *                     pencere sensörün ayırt edemediği farkı büyütür.
   *   basınç    10 hPa: hava olaylarının ölçeği. Sabit ortamda gördüğümüz
   *                     0,5 hPa'lık gezinme bu pencerede düz bir çizgi.
   *   vana      90°   : kapalı ile açık arası. Tek bir konumda takılı kalsa
   *                     bile eksen "0 ile 90 arası bir şey" diyor.
   *
   * SINIR: nem yüzde, açı derece — fiziksel olarak dışına çıkamayacakları
   * bir aralık var; pencere büyürken oraya taşmasın. */
  S.grafikler.sicaklik = grafikYap("g-sicaklik", [{ ad: "DHT11" }, { ad: "BMP180" }], "°C", 1,
                                   { enAz: 10 });
  S.grafikler.nem = grafikYap("g-nem", [{ ad: "Hava nemi" }, { ad: "Toprak nemi" }], "%", 0,
                              { enAz: 20, sinir: [0, 100] });
  S.grafikler.basinc = grafikYap("g-basinc", [{ ad: "Basınç" }], "hPa", 1,
                                 { enAz: 10 });
}

async function gecmisYukle() {
  const yanit = await fetch(`/api/gecmis?dakika=${S.dakika}&jeton=${encodeURIComponent(S.jeton)}`);
  if (!yanit.ok) { gunluk("✕ Geçmiş verisi alınamadı", "hata"); return; }
  const v = await yanit.json();
  // Geçmişte bir kez bile değer görülen kanal "var" sayılıyor.
  for (const [ad, dizi] of Object.entries(v)) {
    if (ad !== "ts" && Array.isArray(dizi) && dizi.some((x) => x !== null && x !== undefined)) {
      KANAL_VAR[ad] = true;
    }
  }

  // Grafik ve tablo TEK kaynaktan besleniyor. Ayrı beslendiklerinde ikisi
  // farklı uzunlukta pencere tutuyordu ve düzleştirme yalnız birine
  // uygulanabiliyordu.
  S.satirlar = v.ts.map((ts, i) => ({
    ts,
    hava_sicaklik: v.hava_sicaklik[i], bmp_sicaklik: v.bmp_sicaklik[i],
    hava_nem: v.hava_nem[i], toprak_nem: v.toprak_nem[i],
    basinc: v.basinc[i],
  })).slice(-SATIR_SINIRI);
  grafikleriYaz();
  S.sonZaman = v.ts.length ? v.ts[v.ts.length - 1] : 0;

  /* KARTLARI DA GEÇMİŞTEN DOLDUR. Kartlar yalnız canlı paketle
   * güncelleniyordu; sunucu yeni başladıysa ya da ajan o an susuyorsa
   * panel açılışta grafiği dolu, kartları boş gösteriyordu. Aynı veri,
   * iki farklı cevap. Geçmişteki son gerçek okuma da bir ölçüm — yaşıyla
   * birlikte kartta durması gerekiyor.
   *
   * Canlı paket sonra gelirse zaten üstüne yazar: `okumalariSakla` yalnız
   * DEĞERİ OLAN kanalı güncelliyor, bu tohumlama onu bozmuyor. */
  if (v.ts.length) {
    if (v.ts[v.ts.length - 1] > SON_PAKET.ts) SON_PAKET.ts = v.ts[v.ts.length - 1];
    for (const ad of OLCUM_KANALLARI) {
      const dizi = v[ad];
      if (!Array.isArray(dizi)) continue;
      for (let i = dizi.length - 1; i >= 0; i--) {
        if (dizi[i] === null || dizi[i] === undefined) continue;
        // Ham değer geçmişte saklanmıyor (depo yalnız düzeltilmişi yazıyor);
        // ham yerine null geçiyoruz — "bilmiyoruz" doğru cevap.
        if (!SON_OKUMA[ad] || v.ts[i] > SON_OKUMA[ad].ts) {
          SON_OKUMA[ad] = { deger: dizi[i], ts: v.ts[i], ham: null };
        }
        break;
      }
    }
    kartlariGuncelle({});
  }

  gorunurlukGuncelle();
}

/* Ekrandaki nokta sayısı: sekme saatlerce açık kalırsa dizi büyümeye devam
 * eder ve hem grafik hem düzleştirme yavaşlar. Tablo zaten son 100'ü
 * gösteriyor, grafik bu pencerenin tamamını. */
const SATIR_SINIRI = 900;

function noktaEkle(olcum) {
  S.satirlar.push(olcum);
  if (S.satirlar.length > SATIR_SINIRI) S.satirlar.shift();
  grafikleriYaz();
}

/* Grafikleri S.satirlar'dan baştan yazıyor.
 *
 * Her yeni noktada seriyi baştan hesaplamak israf gibi duruyor ama değil:
 * hareketli ortalama ve aykırı elemesi son noktayı ÖNCEKİLERE bakarak
 * belirliyor, yani sona tek değer eklemek yetmiyor — eleme kararı sonraki
 * noktalarla değişebiliyor. 900 nokta × 5 seri iki saniyede bir, tarayıcı
 * için önemsiz bir iş. */
function grafikleriYaz() {
  if (!S.grafikler.sicaklik) return;
  const uzun = S.dakika > 720;
  const etiketler = S.satirlar.map((s) => saatEtiketi(s.ts, uzun));
  const al = (ad) => S.satirlar.map((s) => (s[ad] === undefined ? null : s[ad]));

  const yaz = (grafik, diziler, taban) => {
    grafik.data.labels = etiketler;
    diziler.forEach((dizi, sira) => {
      grafik.data.datasets[sira].data = duzlestir(dizi, taban);
    });
    grafik.update("none");
  };

  yaz(S.grafikler.sicaklik, [al("hava_sicaklik"), al("bmp_sicaklik")], DUZ_TABAN.sicaklik);
  yaz(S.grafikler.nem,
      [al("hava_nem"), al("toprak_nem").map(toprakYuzde)], DUZ_TABAN.nem);
  yaz(S.grafikler.basinc, [al("basinc")], DUZ_TABAN.basinc);
}

/* SON ÖLÇÜMLER TABLOSU KALDIRILDI. İzle sekmesinde grafiğin altında
 * aynı verinin sayı hâli duruyordu — kendi yardım metni de "grafikteki
 * aynı veri, sayı olarak" diyordu. Aynı şeyi iki kez göstermek sekmeyi
 * uzatmaktan başka bir işe yaramıyordu. Ölçümlerin kendisi duruyor:
 * grafik onları çiziyor, `S.satirlar` de yerinde. */

/* ----------------------------------------------------------------- kartlar */

//: Bir okumanın "gerideki paketten" sayılması için gereken yaş (sn).
//  Paketler ~2 sn'de bir geliyor; 15 sn, arada bir düşen okumayı değil
//  ÜST ÜSTE düşenleri yakalar — yoksa kart iki saniyede bir yanıp söner.
const ESKI_OKUMA_SN = 15;

/** Bir ölçüm kartını yazar.
 *
 *  `bicim` sayıyı metne çeviriyor (toprak nemi ham ADC'den yüzdeye
 *  dönüyor, ötekiler doğrudan). `not` sensörün adını veriyor. Yaş notu
 *  ve soluklaştırma burada, tek yerde. */
function olcumKarti(kimlik, kanal, birim, bicim, not_) {
  const kutu = $(kimlik);
  if (!kutu) return;
  const kart = kutu.closest(".olcum");
  const r = okuma(kanal);
  const eski = !!r && r.yas >= ESKI_OKUMA_SN;

  kutu.innerHTML = `${r ? bicim(r.deger) : "—"}<span class="birim">${birim}</span>`;
  if (kart) kart.classList.toggle("eski", eski);
  return { r, eski, yasNotu: eski ? ` · ${yasKisa(r.yas)} önce` : "" };
}

function kartlariGuncelle(o) {
  if (!o) return;
  roleDurumSenkron(o);
  servoTestSenkron(o);
  okumalariSakla(o);
  if (kanallariTara(o)) gorunurlukGuncelle();

  // Sensör adı sabit yazılmıyor: Arduino hangi DHT'yi bulduysa onu bildiriyor.
  // "DHT11" yazan bir kartın altında DHT22 durması, ölçüm tutmadığında yanlış
  // yerde hata aramaya yol açıyordu.
  const dhtAd = SON_PAKET.dht || "DHT";
  /* HAM DEĞER. Kartta gösterilen sayı düzeltilmiş: sensörün çözünürlüğüne
   * yuvarlanmış ve son birkaç örneğin medyanı alınmış (ajan/arduino.py,
   * Duzeltici). Sensörün o an ne dediği kaybolmasın diye ham okuma alttaki
   * küçük yazıda duruyor — düzeltilmiş değerle ham arasında sürekli fark
   * varsa sensörde bir sorun var demektir, bunu görebilmek gerekiyor.
   * Ham, değerin KENDİ okumasından geliyor: gösterilen sayı 40 sn önceki
   * okumadan ise ham da o okumanın hamı olmalı, yoksa ikisi farklı anları
   * anlatır. */
  // Birim tekrar edilmiyor: kartın büyük sayısında zaten yazıyor. Küçük
  // yazı tek satıra sığmalı — iki satıra taşan bir kart, ızgaradaki bütün
  // satırı uzatıp kartları eşitsiz gösteriyor.
  const hamEk = (r, basamak = 0) =>
    !r || r.ham == null ? "" : ` ham ${sayi(r.ham, basamak)}`;

  const sic = olcumKarti("#d-sicaklik", "hava_sicaklik", "°C", (d) => sayiCoz(d));
  const nem = olcumKarti("#d-nem", "hava_nem", "%", (d) => sayiCoz(d));
  const top = olcumKarti("#d-toprak", "toprak_nem", "%",
                         (d) => sayi(toprakYuzde(d), 0));
  const bas = olcumKarti("#d-basinc", "basinc", "hPa", (d) => sayi(d));

  const bmpSic = okuma("bmp_sicaklik");
  const rakim = okuma("rakim");

  $("#a-nem").textContent = dhtAd + hamEk(nem.r) + nem.yasNotu;
  // Ham değer BURADA görünmeli: kalibrasyon ham ölçekte tanımlı ve
  // "yüzde saçma" derken bakılacak ilk sayı bu.
  $("#a-toprak").textContent = !top.r ? "Uca takılı prob"
    : `Prob${hamEk(top.r)}${top.yasNotu}`;
  // "BMP180" yerine "BMP": sıcaklık kartında da öyle kısaltılıyor ve
  // satır tek satırda kalıyor.
  $("#a-rakim").textContent = !rakim ? "BMP180"
    : `BMP${hamEk(bas.r, 2)} · ${sayi(rakim.deger, 0)} m${bas.yasNotu}`;
  $("#a-sicaklik").textContent = !bmpSic
    ? dhtAd + hamEk(sic.r) + sic.yasNotu
    : `${dhtAd}${hamEk(sic.r)} · BMP ${sayi(bmpSic.deger)}${sic.yasNotu}`;

  olcumOzetiYaz();
}

/* Bölüm başlığındaki not: veri hâlâ geliyor mu, geliyorsa hangi kanal
 * geride kalmış. Kartlardaki yaş notu tek tek doğruyu söylüyor ama bölüm
 * kapalıyken görünmüyor — özet kapalıyken de görünen tek satır. */
function olcumOzetiYaz() {
  const kutu = $("#olcum-ozet");
  if (!kutu) return;
  const geride = ["hava_sicaklik", "hava_nem", "toprak_nem", "basinc"]
    .filter((ad) => KANAL_VAR[ad])
    .filter((ad) => { const r = okuma(ad); return !r || r.yas >= ESKI_OKUMA_SN; });
  if (!SON_PAKET.ts) { kutu.textContent = ""; return; }

  /* AKIŞIN TAMAMI DURDUYSA ÖNCE ONU SÖYLE.
   *
   * `okuma().yas` bir kanalın EN SON PAKETE göre geriliğini ölçüyor;
   * kanallar arasındaki farkı yakalıyor ama hepsi birlikte susarsa
   * hepsinin yaşı sıfır kalıyor ve hiçbir şey geride görünmüyordu.
   * Özet de yalnız paketin saatini yazıyordu — 38 saat önceki bir
   * okuma "01:15" diye çıkıyor ve bugünmüş gibi okunuyordu. Sahada
   * tam olarak bu oldu: Arduino sustu, panel taze görünmeye devam
   * etti ve kimse fark etmedi.
   *
   * Sınır 300 sn: ölçüm normalde saniyeler aralıkla geliyor. */
  const yas = Math.round(Date.now() / 1000 - SON_PAKET.ts);
  if (yas > 300) {
    const sure = yas < 5400 ? `${Math.round(yas / 60)} dk`
      : yas < 172800 ? `${Math.round(yas / 3600)} saat`
      : `${Math.round(yas / 86400)} gün`;
    kutu.textContent = `⚠ ölçüm durmuş — ${sure} önce`;
    kutu.classList.add("uyari");
    return;
  }
  kutu.classList.remove("uyari");
  kutu.textContent = geride.length
    ? `${geride.length} okuma geride` : saatEtiketi(SON_PAKET.ts, false);
}

/* ------------------------------------------------- rölelerin gerçek durumu
 * Düğmeler eskiden panelin kendi tahminini gösteriyordu. Tahmin bir kez
 * yanlışa düşünce düzelmiyordu: kart yeniden başlayınca bütün röleler
 * kapanıyor, panel hâlâ "açık" sanıyor, sonraki tıklama "kapat" gönderiyor
 * ve hiçbir şey olmuyor — düğme bozuk sanılıyordu. Artık doğruyu kart
 * söylüyor, panel yalnızca ona uyuyor.
 */