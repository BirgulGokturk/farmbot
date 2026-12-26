/* Makine durumu — panelin bir parçası.
 *
 * Servo denemesi, röleler, eksen hızı, bağlantı rozeti, durum paketinin
 * işlenmesi ve WebSocket bağlantısı.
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

/* SERVO DENEME DÜĞMESİ. Düğmenin hâli KARTTAN geliyor.
 *
 * Panelin kendi tahminini tutmak, röle düğmelerinde bir kez yanlışa
 * düşünce düzelmeyen bir duruma yol açmıştı (bkz. `roleDurumSenkron`).
 * Burada aynısı daha kolay olurdu: kart pompa çekişinde sıfırlanıyor,
 * sıfırlanınca deneme duruyor ama panel "çalışıyor" demeye devam
 * ederdi. Kart `servo_test` alanını her pakette gönderiyor.
 *
 * Alan HİÇ gelmiyorsa (karttaki yazılım eski) düğme kapalı kalıyor ve
 * sebebi yazıyor — "başlat"a basıp hiçbir şey olmamasından iyi. */
function servoTestSenkron(o) {
  const dugme = $("#d-servo-test");
  const durum = $("#servo-test-durum");
  if (!dugme || !durum) return;
  const deger = o.servo_test;
  if (deger === undefined || deger === null) {
    dugme.disabled = true;
    durum.textContent = "kart bildirmiyor — firmware güncel mi?";
    return;
  }
  const acik = Number(deger) === 1;
  dugme.disabled = false;
  dugme.classList.toggle("acik", acik);
  dugme.textContent = acik ? "■ Durdur" : "▶ Başlat";
  /* GÜÇ DURUMU DA YAZILIYOR. Servo hedefe varınca kart sinyali kesiyor
   * (`detach`) — 0 dışındaki açılarda sürekli tork uygulanması, ısınma
   * ve titreme bu yüzdendi. Ama güç kesikken TUTMA TORKU DA YOK: horn'a
   * dışarıdan bir kuvvet binerse kayar ve kart bunu göremez, `uc_aci`
   * komut edilen değeri göstermeye devam eder. Kullanıcının bu ikisini
   * ayırt edebilmesi için hâl yazılı.
   *
   * Alan hiç gelmiyorsa (kartta eski firmware) hiçbir şey yazmıyoruz:
   * "güç açık" diye varsaymak, bilmediğimizi bilinen gibi göstermek. */
  const guc = o.servo_guc;
  const gucYazi = guc === undefined || guc === null
    ? ""
    : (Number(guc) === 1 ? " · güç açık (horn tutuluyor)"
                         : " · güç kesik (horn serbest)");
  durum.textContent = (acik
    ? "açıları süpürüyor — uç konumu bilinmez oluyor"
    : "kapalı") + gucYazi;
}

//: Arduino'nun sürdüğü röleler. Panelin komut adları da bunlar; kart
//  durumu `r_<ad>` alanlarıyla geliyor.
//
//  BURADA DURUYOR, çünkü tek kullanıcısı aşağıdaki senkron. Eskiden program
//  düzenleyicisinin yanındaydı; düzenleyici silinince bu sabit de gitti ve
//  `roleDurumSenkron` tanımsız bir ada başvurur oldu. Sonucu sessiz
//  değildi ama görünmezdi: senkron `kartlariGuncelle`nin İLK satırı, o
//  yüzden her ölçüm paketinde kartları yazan kod ReferenceError'a düşüp
//  duruyordu — ölçüm kartları "—"de donuyor, canlı nokta grafiğe
//  eklenmiyordu. Grafik yine de dolu görünüyordu: onu açılışta geçmiş
//  besliyor. "Grafik gösteriyor ama üstte yazmıyor" tam olarak buydu.
/* `isik` LISTEDE AMA DUGMESI YOK: durumu buradan senkron tutuluyor
 * (`S.roleDurum.isik`) ve isik karti onu okuyor. Elle acma orada,
 * cunku takvimle carpismamasi icin sunucudan gecmesi gerekiyor —
 * duz bir role dugmesi, 30 saniye sonra takvimin geri aldigi bir
 * dugme olurdu. */
const ROLELER = ["su_pompasi", "hava_pompasi", "isik"];

function roleDurumSenkron(o) {
  // Kart yeniden başladıysa çalışma süresi geriye gider. Sessizce
  // düzeltmek yetmez: röleler kendiliğinden kapandı, sebebini söylemek
  // gerekiyor — pompa çekişinde besleme çökerse tam bu görülüyor.
  if (o.calisma_sn !== undefined) {
    const sn = Number(o.calisma_sn);
    if (S.arduinoCalisma !== null && sn < S.arduinoCalisma) {
      gunluk("<b>Arduino yeniden başladı</b> — röleler kapandı. "
             + "Pompa çekerken besleme çöküyor olabilir.", "uyari");
    }
    S.arduinoCalisma = sn;
  }

  // Düğmenin gösterdiği şey kartın bildirdiği GERÇEK durum. Panel kendi
  // tahminini tutmuyor: tahmin bir kez şaşınca düzelmiyordu.
  for (const ad of ROLELER) {
    const deger = o["r_" + ad];
    if (deger === undefined) continue;
    const acik = Number(deger) === 1;
    /* SES KARTIN DURUMUNDAN, KOMUTTAN DEĞİL. "Sulama komutu gönderdim,
     * demek akıyordur" demek, pompa gerçekte çalışmadığında su sesi
     * duyurmak olurdu — 3B sahnedeki huzmenin düştüğü hatanın aynısı.
     * Durum her pakette geldiği için `su(false)` da kendiliğinden
     * geliyor: pompa kapandığı an ses kesiliyor. */
    const oncekiHal = S.roleDurum[ad];
    S.roleDurum[ad] = acik;
    if (window.Ses && oncekiHal !== acik) {
      if (ad === "su_pompasi") Ses.su(acik);
      else if (ad === "hava_pompasi") Ses.hava(acik);
    }
    const dugme = $(`.dugme.role[data-role="${ad}"]`);
    if (!dugme) continue;
    dugme.classList.toggle("acik", acik);
    dugme.setAttribute("aria-pressed", acik ? "true" : "false");
    const etiket = dugme.querySelector(".role-durum");
    if (etiket) etiket.textContent = acik ? "AÇIK" : "kapalı";
  }
}

/** Eksen hızı kutuları — kaynak ajan, panel kendi kopyasını tutmuyor.
 *
 * Kullanıcı bir kutuya yazarken üstüne yazmıyoruz; yarım kalan bir sayı
 * yarım saniyede bir silinirse alan doldurulamaz hâle geliyor. */
function eksenHizYaz(d) {
  const ozet = $("#eksen-hiz-ozet");
  const genel = d.hiz != null ? Math.round(Number(d.hiz)) : null;
  ["x", "y", "z", "t"].forEach((e) => {
    const el = $("#hiz-" + e);
    if (!el || document.activeElement === el) return;
    const v = d["hiz_" + e];
    el.value = v == null ? "" : Math.round(Number(v));
  });
  if (ozet) {
    const yaz = (e) => (d["hiz_" + e] == null ? "genel" : Math.round(Number(d["hiz_" + e])));
    ozet.textContent = d.hiz == null ? "—"
      : `X ${yaz("x")} · Y ${yaz("y")} · Z ${yaz("z")} · T ${yaz("t")}  (genel ${genel})`;
  }
}

/** Bir durum ışığı — renk ve (üstüne gelince çıkan) ad.
 *
 * Metin artık çubukta durmuyor: dört rozet dört kelimeyle üst çubuğun
 * yarısını yiyordu ve dördü de aynı görsel ağırlıktaydı. Işık ancak
 * bozulduğunda dikkat çekmeli; adı merak eden üstüne geliyor. Ad `title`
 * olarak da yazılıyor ki dokunmatikte ve ekran okuyucuda kaybolmasın. */
function rozetYaz(kimlik, sinif, metin) {
  const el = $(kimlik);
  if (!el) return;
  el.className = `isik ${sinif}`;
  el.title = metin;
  const ad = el.querySelector(".ad");
  if (ad) ad.textContent = metin;
}

let _sonHata = "";

function durumGuncelle(d) {
  if (!d) return;
  if (d.toprak_kalib) S.toprakKalib = d.toprak_kalib;
  eksenHizYaz(d);
  rozetYaz("#rozet-ajan", d.bagli ? "canli" : "kopuk", d.bagli ? "Raspberry Pi bağlı" : "Raspberry Pi çevrimdışı");

  const acilAcik = d.acil && d.acil.acik;
  // Düğme mandalı kendisi temizliyor; hâli burada saklanıyor.
  S.acilMandal = !!acilAcik;
  const plcSinif = d.plc === "bagli" ? (acilAcik ? "kopuk" : "canli") : d.plc === "kopuk" ? "kopuk" : "";
  const plcMetin = d.plc !== "bagli" ? `PLC: ${d.plc}`
    : acilAcik ? "PLC: ACİL DURDURMA"
    : d.hareket ? "PLC: hareket ediyor"
    : d.enable ? "PLC: hazır" : "PLC: sürücüler kapalı";
  rozetYaz("#rozet-plc", plcSinif, plcMetin);

  // Kamera listesi (`durum.kameralar`) tek kaynak; `d.kamera` tekili eski
  // ajanlar için duruyor ve ilk kameranın hâli.
  kameralarYaz(d.kameralar || (d.kamera && d.kamera.ad ? [d.kamera] : []));
  hailoDurumYaz(d.hailo);

  S.ajanBagli = !!d.bagli;
  S.sonKonum = d.konum || null;
  if (d.guvenli_z != null) S.guvenliZ = Number(d.guvenli_z);
  // Sınırlar değişirse (kalibrasyon güncellendi, ajan yeniden bağlandı)
  // nokta listesindeki "sınır dışı" işaretleri de tazelenmeli.
  const yeniSinir = JSON.stringify(d.sinirlar || null);
  if (yeniSinir !== JSON.stringify(S.sinirlar || null)) {
    S.sinirlar = d.sinirlar || null;
    if (S.noktalar.length) noktalariCiz();
    // Hazne tablosundaki "ulaşılamaz" uyarıları da sınırlara bağlı:
    // ajan yeni bağlandıysa denetim ancak şimdi yapılabiliyor.
    gozSinirDenetle();
  }

  const k = d.konum || {};
  // Birim ayrı bir eleman: satır içi stil yerine sınıf kullanıyoruz ki dar
  // ekranda ölçüsünü CSS ayarlayabilsin.
  const birimli = (deger) =>
    deger == null ? "—" : `${sayi(deger, 2)}<span class="birim"> mm</span>`;
  /* Ondalık varsa GÖSTERİLİYOR, yoksa gösterilmiyor.
   *
   * Sınırlar 0 basamağa, konum 1 basamağa yuvarlanıyordu. Z'nin referansı
   * 414.23 ve ekranda "414" ile "414.2" görünüyordu: kullanıcı kalibrasyona
   * 414,23 yazıyor, kaydediliyor, ama panel hiçbir zaman o sayıyı
   * göstermiyor — "yazdım ama düzelmedi" tam olarak bu.
   *
   * Tam sayılara gereksiz ".00" eklemiyoruz: X'in sınırı "0 – 535 mm"
   * olarak kalıyor, yalnız ondalıklı olan açılıyor. */
  const kisaSayi = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    return Number.isInteger(n) ? sayi(n, 0) : sayi(n, 2);
  };
  // T DE BURADA. Tohum ucunun kendi ekseni; nerede durduğunu görmeden
  // "uç yukarıda mı" sorusunun cevabı yok ve yatay kilit tam o sayıya
  // bakıyor. Kutu yoksa (eski sayfa) sessizce atlanıyor.
  ["x", "y", "z", "t"].forEach((eksen) => {
    if (!$(`#k-${eksen}`)) return;
    $(`#k-${eksen}`).innerHTML = birimli(k[eksen]);
    const sinir = (d.sinirlar || {})[eksen];
    $(`#s-${eksen}`).textContent = sinir
      ? `${kisaSayi(sinir.min)} – ${kisaSayi(sinir.max)} mm` : "";
    const kutu = $(`#k-${eksen}`).parentElement;
    kutu.classList.toggle("jogluyor", (d.jog || []).some((j) => j[0].toLowerCase() === eksen));
  });

  // Acil durdurma mandalı
  /* MANDAL BANDI YOK ARTIK. Mandalın açık olduğu üstteki PLC rozetinde
   * yazıyor ("PLC: ACİL DURDURMA") ve "Sürücüleri aç" düğmesi mandalı
   * kendisi temizliyor — ayrı bir şerit ve ayrı bir temizle düğmesi,
   * aynı niyeti iki adıma bölüyordu. */

  // Z güvenlik kilidi: X/Y jog düğmelerini de kapatıyoruz ki basıp
  // "neden hareket etmiyor" diye düşünülmesin — sebebi kutuda yazıyor.
  const zSorunlu = d.plc === "bagli" && d.z_guvenli === false;
  $("#z-uyari").classList.toggle("gizli", !zSorunlu);

  // Bölgeler ajandan geliyor. Kullanıcı düzenlerken listeyi yeniden çizmek
  // yazdığını silerdi; o yüzden yalnız düzenleme yokken tazeleniyor.
  if (Array.isArray(d.bolgeler) && !S.bolgeDuzenleniyor
      && JSON.stringify(d.bolgeler) !== JSON.stringify(S.bolgeler)) {
    S.bolgeler = d.bolgeler;
    bolgeleriCiz(S.bolgeler);
  }
  $("#bolge-esnetme").classList.toggle("gizli", !d.esnetme_acik);

  ucGuncelle(d.uc);
  tohumUcuYaz(d);
  ucSeciciYaz(d);
  proxYaz(d);
  diziGuncelle(d.dizi);
  kalibrasyonCiz(d);
  tanilariCiz(d);
  // Tarla sahnesi yatak ölçüsünü ve robot konumunu buradan alıyor.
  if (window.Tarla) window.Tarla.durumDegisti(d);
  // Bahçedeki robot da: ekranda yürüyorsa makine gerçekten hareket
  // ediyor demek. Bahçe kapalıyken bu çağrı hemen dönüyor.
  if (window.Bahce) window.Bahce.durumDegisti(d);

  S.enable = !!d.enable;
  /* YAZI KISA, AÇIKLAMA `title`DA. Üst şeritte yer dar (bkz. index.html)
   * ve uzun yazı Bahçe sekmesinin kendi şeridiyle çakışıyordu. */
  $("#d-enable").textContent = d.enable ? "⏻ Kapat" : "⏻ Aç";
  $("#d-enable").title = d.enable
    ? "Sürücüleri kapat — eksenler serbest kalır"
    : "Sürücüleri aç" + (S.acilMandal ? " (acil durdurma mandalı da temizlenir)" : "");
  $("#d-enable").classList.toggle("secili", !!d.enable);

  if (d.hiz && !$("#hiz-kaydirac").matches(":active")) {
    $("#hiz-kaydirac").value = d.hiz;
    $("#hiz-etiket").textContent = `${sayi(d.hiz, 0)} mm/s`;
  }

  // Ajan yokken hareket düğmelerini kapatıyoruz: basılıp hiçbir şey olmaması,
  // "gönderdim sandım" hatasının en sık kaynağı.
  const kilit = !d.bagli || acilAcik;
  $$("#d-git, #d-home, [data-home], #d-dur, .role").forEach((b) => { b.disabled = kilit; });
  $$(".nokta-git").forEach((b) => {
    // Sınır dışı olduğu için kapatılmış düğmeyi geri açmıyoruz.
    if (!b.dataset.sinirDisi) b.disabled = kilit;
  });
  $$(".jog").forEach((b) => {
    const xy = b.dataset.eksen !== "z";
    b.disabled = kilit || (xy && zSorunlu);
  });
  /* MANDAL AÇIKKEN DE BASILABİLİR. Eskiden burada kilitliydi ve önce
   * bandın "Mandalı temizle"sine basmak gerekiyordu; o düğme kalktığına
   * göre kilit de kalkmalı — yoksa acil durdurmadan sonra makineyi
   * açmanın hiçbir yolu kalmaz. Temizlemeyi düğmenin kendisi yapıyor. */
  $("#d-enable").disabled = !d.bagli;
  $("#d-acil").disabled = !d.bagli;


  // Aynı hata her durum paketinde tekrarlanıyor; günlüğü doldurmasın.
  if (d.hata && d.hata !== _sonHata) gunluk(`⚠ ${d.hata}`, "hata");
  _sonHata = d.hata || "";
}

/* --------------------------------------------------------------- websocket */
function wsBagla() {
  const protokol = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${protokol}://${location.host}/ws/panel?jeton=${encodeURIComponent(S.jeton)}`);
  S.ws = ws;

  ws.onopen = () => {
    rozetYaz("#rozet-sunucu", "canli", "Sunucu bağlı");
    gunluk("Sunucuya bağlanıldı");
    // Onay bekleyen bir ekim varken panel yenilenmiş ya da kopmuş
    // olabilir. Soket paketleri yalnız DEĞİŞİMİ taşıyor; o anki hâli
    // uçtan okuyoruz, yoksa makine sizi beklerken ekran boş kalırdı.
    ekimOnayYukle();
    tepsiYukle();
  };

  ws.onmessage = (olay) => {
    const m = JSON.parse(olay.data);
    if (m.tip === "anlik") { durumGuncelle(m.durum); kartlariGuncelle(m.olcum); }
    else if (m.tip === "olcum") { kartlariGuncelle(m.veri); noktaEkle(m.veri); }
    else if (m.tip === "durum") durumGuncelle(m.durum);
    else if (m.tip === "kare") kareyiTazele(m.ts, false, m.kamera);
    else if (m.tip === "canli") kareyiTazele(m.ts, true, m.kamera);
    else if (m.tip === "ekim") {
      ekimOnayYaz(m.ekim);
      if (window.Bahce) window.Bahce.ekimDegisti(m.ekim);
    }
    else if (m.tip === "bahce") {
      if (window.Bahce) window.Bahce.kuyrukDegisti(m.kuyruk, m.tazele);
    }
    // Göz durumu değişti (ekildi, sulandı, tepsi kaydı). Panel kendi
    // isteğiyle çekiyor: paket yalnız "değişti" haberi taşıyor.
    else if (m.tip === "tepsi") tepsiYukle();
    else if (m.tip === "gunluk") gunluk(m.metin, m.seviye === "hata" ? "hata" : "");
  };

  ws.onclose = (o) => {
    // 4401: oturum bitti ya da başka cihazdan kapatıldı. Yeniden bağlanmayı
    // sonsuza dek denemek yerine giriş ekranına dönülüyor.
    if (o.code === 4401) { jogDurdur(); location.reload(); return; }
    // Soket kapandıysa "bırak" paketi gidemez; düğmeyi görsel olarak da
    // bırakıyoruz. Eksen zaten ajanın kira bekçisiyle 1,2 sn'de duruyor.
    jogDurdur();
    rozetYaz("#rozet-sunucu", "kopuk", "Sunucu bağlantısı yok");
    // Sabit 3 saniye yeterli: sunucu Render'da uyandırılıyorsa birkaç deneme
    // sürebilir ama kullanıcı sayfayı yenilemek zorunda kalmaz.
    setTimeout(wsBagla, 3000);
  };
  ws.onerror = () => ws.close();
}
