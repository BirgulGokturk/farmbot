/* Olay bağlama — panelin bir parçası.
 *
 * Sekmeler, düğmeler ve girdiler tek yerde bağlanıyor. Dağıtmak yerine
 * burada toplu durması bilinçli: "bu düğmeye basınca ne oluyor"
 * sorusunun tek bir cevap yeri var.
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

/* ------------------------------------------------------------------ olaylar */
function olaylariBagla() {
  $$("nav.sekmeler button").forEach((dugme) => {
    dugme.onclick = () => {
      $$("nav.sekmeler button").forEach((b) => b.classList.remove("etkin"));
      $$(".sayfa").forEach((s) => s.classList.remove("etkin"));
      dugme.classList.add("etkin");
      $(`#sayfa-${dugme.dataset.sayfa}`).classList.add("etkin");
      const oncekiSekme = S.sekme;
      S.sekme = dugme.dataset.sayfa;
      // Bahçe kendi ses motorunu taşıyor; ikisi aynı anda çalmasın.
      // Sekmeye basmak aynı zamanda ilk kullanıcı dokunuşu: tarayıcı
      // ses bağlamını ancak bundan sonra açtırıyor.
      if (window.Ses) { Ses.uyandir(); Ses.sekme(S.sekme); }
      localStorage.setItem("farmbot_sekme", S.sekme);
      // KAMERA ve BAHÇE sekmeleri canlı akışı açıp kapatıyor (biri 5,
      // öteki 1 kare/sn). Canlı akış panelin en pahalı yolu; kimse
      // bakmıyorken Pi'yi meşgul etmesinin sebebi yok.
      //
      // ÖNCE ÇIKIŞ, SONRA GİRİŞ. Ters sıra sessiz bir hataydı: bahçeden
      // kameraya geçerken önce kamera akışı 5'e çıkıyor, hemen ardından
      // bahçenin çıkış işlemi aynı kamerayı KAPATIYORDU. Sonuç, üst
      // kameranın kendi sekmesinde hiç akmaması.
      if (oncekiSekme === "kamera" && S.sekme !== "kamera") kamSekmesi(false, S.sekme);
      if (window.Bahce && oncekiSekme === "bahce" && S.sekme !== "bahce") {
        window.Bahce.sekme(false);
      }
      // İZLE DE AKIŞ İSTİYOR. Sahnedeki yüzen kutular orada; sabit
      // kameranın akışı durunca o kutu hiç açılmıyordu.
      if (oncekiSekme === "izle" && S.sekme !== "izle") izleSekmesi(false, S.sekme);
      if (S.sekme === "kamera") kamSekmesi(true);
      if (window.Bahce && S.sekme === "bahce") window.Bahce.sekme(true);
      if (S.sekme === "izle") izleSekmesi(true);
      // Sekme adı panelin başlığına yazılıyor: sekme çubuğu artık üstte,
      // panelin kendisi hangi sayfada olduğunu söylemeli.
      const ad = $("#sol-panel-ad");
      if (ad) ad.textContent = (dugme.textContent || "").trim() || dugme.dataset.sayfa;
      // Katlı panelde sekmeye basmak "aç" demek; yoksa tıklama sessiz kalırdı.
      solPanelKatla(false);
      // Gizliyken çizilen grafik yanlış ölçüde kalıyor; sekmeye dönünce tazele.
      Object.values(S.grafikler).forEach((g) => g.resize());
      // SAHNE KAYBOLMUYOR: arka planda duruyor, sekmeden bağımsız. Yalnız
      // yeniden ölçülmesini istiyoruz (telefonda sahne şeridi kayabiliyor).
      // Bahçe sekmesi ayrık: orada sahne ekranda hiç değil ve arka planda
      // çizmesinin sebebi yok — küçük bir bilgisayarda o boş çizim ısı.
      if (window.Tarla) window.Tarla.gorunurluk(S.sekme !== "bahce");
      // Panel kendi içinde kaydırılıyor; sayfa değil.
      const govde = $("#sol-panel-govde");
      if (govde) govde.scrollTop = 0;
      window.scrollTo({ top: 0 });
    };
  });

  /* SOL PANEL — katlanabilir ve genişletilebilir.
   *
   * Katlamak sahneyi BÜYÜTMÜYOR: sahne zaten bütün kabuğu kaplıyor, panel
   * yalnız üstünden çekiliyor. Bu yüzden katlarken tuvale dokunmaya da
   * gerek yok — WebGL bağlamı ve kamera açısı olduğu gibi kalıyor. */
  const solPanel = $("#sol-panel");
  function solPanelKatla(katli) {
    if (!solPanel) return;
    solPanel.classList.toggle("katli", katli);
    localStorage.setItem("farmbot_sol_panel", katli ? "katli" : "acik");
    const d = $("#d-sol-katla");
    if (d) d.setAttribute("aria-expanded", String(!katli));
    // Telefonda panel akışın içinde: katlanınca sahne şeridi yer değiştiriyor.
    if (window.Tarla) window.Tarla.gorunurluk(true);
  }
  if (solPanel) {
    $("#d-sol-katla").onclick = () => solPanelKatla(true);
    $("#d-sol-ac").onclick = () => solPanelKatla(false);
    if (localStorage.getItem("farmbot_sol_panel") === "katli") solPanelKatla(true);
  }

  // "?" açıklama düğmeleri — her biri kendinden sonraki .yardim-metin'i açar.
  // Tek tek bağlamak yerine tek kural: yeni bir bölüm eklendiğinde JS'e
  // dokunmak gerekmesin.
  $$(".yardim").forEach((d) => {
    d.onclick = (o) => {
      o.stopPropagation();
      // Metni bulmanın iki yolu: açıkça aria-controls verilmişse o, yoksa
      // başlığın hemen ardındaki paragraf. Bölüm başlıkları artık bir
      // düğme olduğu için "?" onların DIŞINDA duruyor ve eski kural
      // (h3'ün kardeşi) tek başına yetmiyor.
      const hedef = d.getAttribute("aria-controls");
      const metin = hedef ? document.getElementById(hedef)
                          : (d.closest("h3, h4, .bolum-ust") || {}).nextElementSibling;
      if (!metin || !metin.classList.contains("yardim-metin")) return;
      const acik = metin.classList.toggle("gizli");
      d.setAttribute("aria-expanded", String(!acik));
    };
  });

  // Olay günlüğü şeridi — açık/kapalı tercihi hatırlanıyor.
  const serit = $("#gunluk-serit");
  // Varsayılan KAPALI. Şerit yapışkan olduğu için açıkken sayfanın alt ~140
  // pikselini örtüyor; testte bir tıklamayı yutması bunu gösterdi. Kapalıyken
  // tek satırlık özet son olayı yine gösteriyor, açmak kullanıcının kararı.
  if (localStorage.getItem("farmbot_gunluk") !== "acik") serit.classList.add("kapali");
  $("#d-gunluk-ac").setAttribute("aria-expanded", String(!serit.classList.contains("kapali")));
  $("#d-gunluk-ac").onclick = () => {
    serit.classList.toggle("kapali");
    const kapali = serit.classList.contains("kapali");
    localStorage.setItem("farmbot_gunluk", kapali ? "kapali" : "acik");
    $("#d-gunluk-ac").setAttribute("aria-expanded", String(!kapali));
  };

  /* AÇILIR PANELLER — katman rafı ve harita ayarı sahnenin üstünde sürekli
   * durmuyor, çubuktaki düğmeden açılıyor. Sürekli açık bir liste, bakılan
   * şeyin bir kısmını kapatıyor; asıl iş sahnede.
   *
   * Aynı anda tek panel: ikisi birden açıkken üst üste biniyorlardı. */
  function acilirKapat(hepsi) {
    (hepsi || ["#katman-kutu", "#harita-ayar"]).forEach((sec) => {
      const k = $(sec);
      if (!k) return;
      k.hidden = true;
      k.classList.add("gizli");
      const d = $(`[aria-controls="${sec.slice(1)}"]`);
      if (d) { d.setAttribute("aria-expanded", "false"); d.classList.remove("secili"); }
    });
  }

  function acilirBagla(secici, dugmeSecici) {
    const kutu = $(secici), dugme = $(dugmeSecici);
    if (!kutu || !dugme) return;
    acilirKapat([secici]);
    dugme.onclick = () => {
      const acikti = !kutu.hidden && !kutu.classList.contains("gizli");
      acilirKapat();
      if (acikti) return;
      kutu.hidden = false;
      kutu.classList.remove("gizli");
      dugme.setAttribute("aria-expanded", "true");
      dugme.classList.add("secili");
    };
  }
  const kamKutuDugme = $("#d-kamera-kutu");
  if (kamKutuDugme) {
    kamKutuDugme.onclick = () => {
      /* Hâl KUTULARDAN okunuyor, bayraktan değil: ekranda ne
         görünüyorsa durum odur (aynı gerekçe `kamKutusuAcKapa`da
         yazılı). Biri bile açıksa düğme "kapat" yapıyor. */
      const acik = kamListe().some((k) => !S.kamKutuKapali[k.ad]);
      kamKutulariniGoster(!acik);
    };
  }
  acilirBagla("#katman-kutu", "#d-katman-ac");
  acilirBagla("#harita-ayar", "#d-harita-ayar");

  /* Bitki simgeleri — eskiden bir onay kutusuydu; sahne çubuğunda etiketli
   * bir kutu, ikonlu düğmelerin arasında yamalı duruyordu. Rol yine
   * onay kutusu (ekran okuyucu için aria-checked), görünüşü düğme. */
  const simgeDugme = $("#tarla-simge");
  if (simgeDugme) {
    simgeDugme.onclick = () => {
      const acik = simgeDugme.getAttribute("aria-checked") !== "true";
      simgeDugme.setAttribute("aria-checked", String(acik));
      simgeDugme.classList.toggle("secili", acik);
      if (window.Tarla) window.Tarla.noktalarDegisti(true);
    };
  }
  $$(".acilir-kapat").forEach((d) => {
    const hedef = d.getAttribute("data-hedef");
    d.onclick = () => acilirKapat([hedef]);
  });
  /* Boşluğa tıklayınca KAPANMIYOR — bilerek. Bu paneller sahneye BAKARKEN
   * kullanılıyor: bir katmanı kapat, sahneye bak, bir tane daha kapat.
   * Her sahne tıklamasında kapanan bir panel, her seferinde yeniden
   * açılmayı gerektiriyordu. Kapatmak için: aynı düğme, ✕ ya da Esc. */
  document.addEventListener("keydown", (o) => { if (o.key === "Escape") acilirKapat(); });

  /* KATLANABİLİR BÖLÜMLER — panel bir form yığını değil, bölüm listesi.
   * Aynı anda en fazla üç blok görünsün diye "Gelişmiş" katlı başlıyor;
   * kullanıcının açtığı/kapattığı her bölüm hatırlanıyor. */
  $$(".bolum").forEach((bolum) => {
    const basDugme = bolum.querySelector(".bolum-bas");
    if (!basDugme) return;
    const anahtar = "farmbot_bolum_" + bolum.id;
    const kayitli = localStorage.getItem(anahtar);
    if (kayitli === "kapali") bolum.classList.add("kapali");
    if (kayitli === "acik") bolum.classList.remove("kapali");
    const yaz = () => basDugme.setAttribute(
      "aria-expanded", String(!bolum.classList.contains("kapali")));
    yaz();
    basDugme.onclick = () => {
      bolum.classList.toggle("kapali");
      localStorage.setItem(anahtar, bolum.classList.contains("kapali") ? "kapali" : "acik");
      yaz();
      Object.values(S.grafikler).forEach((g) => g.resize());
    };
  });

  // Geniş ekranda sahne zaten tam boy; telefonda şerit hâlinde ve "Büyüt"
  // onu tam boya çıkarıyor. Düğme yalnız dar ekranda görünüyor.
  const haritaKutu = $("#harita");
  const buyutDugme = $("#d-harita-buyut");
  if (haritaKutu && buyutDugme) {
    buyutDugme.onclick = () => {
      const buyuk = haritaKutu.classList.toggle("buyuk");
      buyutDugme.textContent = buyuk ? "Küçült" : "Büyüt";
      buyutDugme.setAttribute("aria-expanded", String(buyuk));
      // Tuval yüksekliği CSS'ten değişti; çizici yeni ölçüyü öğrenmeli.
      if (window.Tarla) window.Tarla.gorunurluk(true);
    };
  }

  // Son kalınan sekmeye dön: sayfa yenilendiğinde İzle'ye düşmek, uzun bir
  // işin ortasında can sıkıcı.
  const kayitli = $(`nav.sekmeler button[data-sayfa="${S.sekme}"]`);
  if (kayitli && S.sekme !== "izle") kayitli.click();
  else {
    // İzle'deysek yukarıdaki tıklama hiç olmuyor; başlığı yine de yaz.
    const ad = $("#sol-panel-ad"), ilk = $('nav.sekmeler button.etkin');
    if (ad && ilk) ad.textContent = (ilk.textContent || "").trim();
    // Akış isteği de olmuyordu: açılışta İzle'de duran kullanıcı sabit
    // kameranın kutusunu hiç görmüyordu. Kamera listesi henüz gelmemiş
    // olabilir; `kameralarYaz` liste gelince bir kez daha çağırıyor.
    izleSekmesi(true);
  }

  $$(".aralik").forEach((dugme) => {
    dugme.onclick = () => {
      $$(".aralik").forEach((b) => b.classList.remove("secili"));
      dugme.classList.add("secili");
      S.dakika = Number(dugme.dataset.dakika);
      gecmisYukle();
    };
  });

  $$(".jog").forEach((dugme) => {
    dugme.onclick = () => jogAcKapa(dugme.dataset.eksen, Number(dugme.dataset.yon), dugme);
  });

  // Sekme gizlenirse, pencere odağı giderse ya da sayfa kapanırsa jog biter.
  // Tıkla-çalış kipinde bu daha da önemli: ekrana bakan kimse kalmadığında
  // eksenin kendi başına gitmeye devam etmesini istemiyoruz.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) jogDurdur();
    /* SEKME GİZLENİNCE AKIŞ DA DURUYOR. İzle sekmesindeki kutu, tarayıcı
     * sekmesi arkada kalınca hiç kimseye görünmüyor ama Pi kare üretmeye
     * devam ediyordu — dizüstü kapatılıp gidildiğinde saatlerce. Geri
     * dönünce akış yeniden isteniyor. */
    if (S.sekme !== "izle") return;
    if (document.hidden) izleSekmesi(false);
    else izleSekmesi(true);
  });
  window.addEventListener("blur", jogDurdur);
  window.addEventListener("pagehide", jogDurdur);

  $("#d-home").onclick = () => komutGonder("home");
  // Eksen bazli referans: ajan zaten {"eksen":"x"} kabul ediyordu,
  // eksik olan yalnizca dugmelerdi. Z korumasi ajanda.
  $$("[data-home]").forEach((b) => {
    b.onclick = () => komutGonder("home", { eksen: b.dataset.home });
  });
  $("#d-dur").onclick = () => { jogDurdur(); komutGonder("dur"); };
  /* TEK DÜĞME, İKİ ADIM. Acil durdurmadan sonra mandal açık kalıyor ve
   * `enable` komutu mandal açıkken reddediliyor. Kullanıcının niyeti
   * "makineyi geri aç" — mandalı ayrıca temizlemek o niyetin
   * parçasıydı, ayrı bir karar değil. Düğme sırayla ikisini yapıyor.
   *
   * SIRA ÖNEMLİ ve sonuç denetleniyor: temizleme başarısızsa `enable`
   * gönderilmiyor, yoksa panelde iki ret üst üste düşerdi ve ikincisi
   * birincinin sebebini gizlerdi. */
  $("#d-enable").onclick = async () => {
    if (!S.enable && S.acilMandal) {
      const t = await komutGonder("acil_temizle");
      if (!t || t.ok === false) return;
    }
    komutGonder("enable", { deger: !S.enable });
  };
  // Kameranın aç/kapa anahtarı artık her kameranın kendi yarısında
  // (Kamera sekmesi) ve orada bağlanıyor — bkz. `kamYariBagla`.
  /* Yüzen kamera kutuları — kamera başına bir tane, hepsi bağımsız.
   * Kurulum `kamKutulariKur()` içinde; kamera listesi değiştikçe yeniden
   * çalışıyor. Burada yalnız ilk kurulumu tetikliyoruz. */
  kamKutulariKur();

  const kalibKaydet = $("#d-eksen-kalib-kaydet");
  if (kalibKaydet) kalibKaydet.onclick = () => eksenKalibGonder();
  const kalibGeri = $("#d-kalib-geri");
  if (kalibGeri) {
    // Kutulara yazılmış ama kaydedilmemiş değerleri atar: ajandan gelen
    // hâle döner.
    kalibGeri.onclick = () => {
      S.kalibElle = {}; S.kalibImza = "";
      gunluk("Kalibrasyon kutuları geri alındı");
    };
  }

  const hizKaydet = $("#d-eksen-hiz-kaydet");
  if (hizKaydet) {
    hizKaydet.onclick = () => {
      // Boş alan "bu eksende genel hız geçerli" demek — sıfır değil null.
      const oku = (e) => {
        const el = $("#hiz-" + e);
        const v = el ? el.value.trim() : "";
        return v === "" ? null : Number(v);
      };
      komutGonder("hiz_eksen",
        { x: oku("x"), y: oku("y"), z: oku("z"), t: oku("t") });
    };
  }


  // Kameranın aç/kapa, canlı ve aralık denetimleri artık her kameranın
  // KENDİ yarısında (Kamera sekmesi) ve orada bağlanıyor — bkz.
  // `kamYariBagla`. Burada bağlanacak tek kopya kalmadı.
  $("#d-buraya").onclick = () => {
    ["x", "y", "z", "t"].forEach((eksen) => {
      if (!$(`#k-${eksen}`) || !$(`#h-${eksen}`)) return;
      const metin = $(`#k-${eksen}`).textContent.replace(/[^\d.,-]/g, "").replace(",", ".");
      if (metin) $(`#h-${eksen}`).value = parseFloat(metin);
    });
  };
  $("#d-acil").onclick = () => {
    // confirm() bilerek yok: acil durdurma bir soru sormaz, uygular.
    jogDurdur();
    komutGonder("acil");
    S.roleDurum = { su_pompasi: false, hava_pompasi: false, isik: false };
    $$(".role").forEach((b) => {
      b.classList.remove("acik");
      const e = b.querySelector(".role-durum");
      if (e) e.textContent = "kapalı";
    });
  };

  $("#d-nokta-kaydet").onclick = noktaKaydet;
  // ÇALIŞAN DİZİYİ DURDURMA. Program editörüyle birlikte gitmedi: dizi
  // sulamayı da çalıştırıyor ve yanlış başlayan bir sulamayı acil
  // durdurmaya basmadan kesebilmek gerekiyor. Düğme ilerleme şeridinin
  // içinde, yani ancak koşan bir dizi varken görünüyor.
  const diziDur = $("#d-dizi-durdur");
  if (diziDur) diziDur.onclick = () => komutGonder("dizi_durdur");

  const gozEkle = $("#d-goz-satir-ekle");
  if (gozEkle) {
    gozEkle.onclick = () => {
      const l = gozTablosuTopla();
      // Yeni göz, son gözün 40 mm yanına: tohumluk gözleri sırada ve
      // aynı Y'de duruyor, sıfırdan koordinat yazdırmak gereksiz.
      const son = l[l.length - 1];
      l.push({ ad: `s${l.length + 1}`,
               x: son ? Number(son.x) + 40 : 0,
               y: son ? son.y : 0, z: son ? son.z : 0,
               tohum: "", dolu: true });
      gozTablosuCiz(l);
      S.gozDuzenleniyor = true;
    };
  }
  const gozKaydet = $("#d-goz-tablo-kaydet");
  if (gozKaydet) gozKaydet.onclick = gozTablosuKaydet;

  $$("details.uc-ayar input, details.uc-ayar select").forEach((el) => {
    el.oninput = () => { S.ucAyarDuzenleniyor = true; };
  });
  const basKaydetD = $("#d-bas-kaydet");
  if (basKaydetD) basKaydetD.onclick = basKaydet;
  const ayarKaydetD = $("#d-uc-ayar-kaydet");
  if (ayarKaydetD) ayarKaydetD.onclick = basKaydet;

  // ÜÇ BAŞ İÇİN "BU BAŞI ŞU NOKTAYA GÖTÜR". Kaymanın ne yaptığını
  // okumak yerine görmenin en kısa yolu: aynı X/Y'ye üç düğme, üç
  // ayrı makine koordinatı.
  /* BİR BAŞLIĞI BİR NOKTAYA GÖTÜR — HER BAŞLIK İÇİN AYRI DÜĞME.
     Üç başlık üç ayrı noktada duruyor ve kaymaları farklı; tek düğme
     ikisini yanlış yere götürürdü. (Bir ara taret sanılıp tek düğmeye
     indirilmişti — dönme olmadığı için o varsayım geçersizdi.) */
  $$("#bas-git [data-bas]").forEach((d) => {
    d.onclick = async () => {
      const x = Number(($("#bg-x") || {}).value);
      const y = Number(($("#bg-y") || {}).value);
      const not = $("#bas-git-not");
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        if (not) not.textContent = "Önce X ve Y yazın.";
        return;
      }
      const b = ((S.ucDurum || {}).baslar || {})[d.dataset.bas] || {};
      const dx = Number(b.dx) || 0, dy = Number(b.dy) || 0;
      const mx = x + dx, my = y + dy;
      if (not) {
        not.innerHTML = `${kacisli(d.textContent.trim())}: hedef `
          + `<b>X${x} Y${y}</b> → makine <b>X${mx.toFixed(1)} `
          + `Y${my.toFixed(1)}</b> (kayma ${dx.toFixed(0)}/${dy.toFixed(0)})`;
      }
      await komutGonder("git", { x: mx, y: my });
    };
  });

  // UÇ SEÇİCİ. Komut ajana gidiyor; Z kilidi ve açı denetimi ORADA,
  // panelde ikinci bir kopyası yok — iki yerde iki kural, biri
  // güncellenmeyince sessizce ayrışır.
  $$("#uc-secici .uc-sec").forEach((d) => {
    d.onclick = () => komutGonder("uc_sec", { bas: d.dataset.bas });
  });

  /* SERVO DENEMESİ. İSTENEN DURUM gönderiliyor, "değiştir" değil:
   * düğmenin gördüğü hâl kartınkinden bir an geride olabilir ve
   * "değiştir" o anda ters yöne çalışırdı. Kart `TEST 1`/`TEST 0` ile
   * durumu kesin kuruyor; zaten o hâldeyse hiçbir şey yapmıyor. */
  const servoTest = $("#d-servo-test");
  if (servoTest) {
    servoTest.onclick = () => komutGonder(
      "servo_test", { acik: !servoTest.classList.contains("acik") });
  }

  /* ELLE AÇI. Uç açılarını ölçmenin yolu: bir açı sürüp hangi başın
   * indiğine bakmak. Doğrulama BURADA DA yapılıyor (ajan ve kart da
   * yapıyor) çünkü boş bir alanla düğmeye basmak en sık hata ve cevabı
   * gidiş-dönüş beklemeden vermek gerekiyor. */
  /* SES AÇ/KAPA. Düğmenin yazısı gerçek hâlden geliyor; localStorage'da
   * saklanıyor, yani sekme yenilense de seçim duruyor. */
  const sesDugme = $("#d-ses");
  if (sesDugme && window.Ses) {
    const sesYaz = () => {
      sesDugme.textContent = Ses.acikMi() ? "🔊 Açık" : "🔇 Kapalı";
      sesDugme.classList.toggle("acik", Ses.acikMi());
    };
    sesYaz();
    sesDugme.onclick = () => { Ses.degistir(); sesYaz(); };
  }

  const aciDugme = $("#d-servo-aci");
  if (aciDugme) {
    aciDugme.onclick = () => {
      const not = $("#servo-aci-durum");
      const derece = Number((($("#servo-aci-derece") || {}).value));
      if (!Number.isFinite(derece) || derece < 0 || derece > 180) {
        if (not) not.textContent = "0 ile 180 arasında bir açı yazın.";
        return;
      }
      if (not) not.textContent = "";
      komutGonder("servo_aci_sur", { derece: Math.round(derece) });
    };
  }

  /* HAZIR AÇILAR. Elle açı kutusuyla AYNI komutu gönderiyorlar; ayrı bir
   * yol açmak, iki yerde iki kural demekti. Basılan açı kutuya da
   * yazılıyor: bir sonraki "Sür" oradan devam etsin ve ekranda hangi
   * açıda olunduğu tek yerden okunsun. */
  $$("[data-servo-aci]").forEach((b) => {
    b.onclick = () => {
      const derece = Number(b.dataset.servoAci);
      const alan = $("#servo-aci-derece");
      if (alan) alan.value = derece;
      const not = $("#servo-aci-durum");
      if (not) not.textContent = "";
      komutGonder("servo_aci_sur", { derece });
    };
  });

  // TOHUM UCUNUN KENDİ EKSENİ — elle indir/kaldır.
  const tIn = $("#d-t-in");
  if (tIn) {
    tIn.onclick = async () => {
      const mm = Number(($("#t-mm") || {}).value);
      if (!Number.isFinite(mm)) {
        const n = $("#t-eksen-not");
        if (n) n.textContent = "Önce T değeri yazın.";
        return;
      }
      await komutGonder("tohum_ucu", { mm });
    };
  }
  const tKalk = $("#d-t-kalk");
  if (tKalk) tKalk.onclick = () => komutGonder("tohum_ucu", { yukari: true });

  $("#d-bolge-ekle").onclick = () => {
    const liste = bolgeleriTopla();
    liste.push({ ad: `bölge ${liste.length + 1}`, x1: 0, y1: 0, x2: 100, y2: 100,
                 izin_kosulu: "z>=safe_z", yuva: false, aktif: true });
    bolgeleriCiz(liste);
    S.bolgeDuzenleniyor = true;
  };
  $("#d-bolge-kaydet").onclick = async () => {
    await bolgeleriKaydet();
    S.bolgeDuzenleniyor = false;
  };
  $("#bolge-liste").addEventListener("input", () => { S.bolgeDuzenleniyor = true; });

  $("#d-dikim-ekle").onclick = () => {
    const liste = dikimTopla();
    /* Varsayılan: yatağın orta yarısı. Sıfırdan başlayan bir dikdörtgen
     * çoğu kurulumda kabın dışına düşüyor ve kullanıcı dört sayıyı birden
     * değiştirmek zorunda kalıyordu. */
    const sx = (S.sinirlar && S.sinirlar.x) || { min: 0, max: 425 };
    const sy = (S.sinirlar && S.sinirlar.y) || { min: 0, max: 550 };
    const enX = sx.max - sx.min, enY = sy.max - sy.min;
    liste.push({
      ad: `alan ${liste.length + 1}`,
      x1: Math.round(sx.min + enX * 0.15), y1: Math.round(sy.min + enY * 0.15),
      x2: Math.round(sx.max - enX * 0.15), y2: Math.round(sy.min + enY * 0.45),
    });
    dikimCiz(liste);
  };
  $("#d-dikim-kaydet").onclick = dikimKaydet;

  $("#d-izgara-onizle").onclick = izgaraOnizle;
  $("#d-izgara-uygula").onclick = izgaraUygula;
  const tt = $("#d-tursuz-tara");
  if (tt) tt.onclick = tursuzTara;
  const ts = $("#d-tursuz-sec");
  if (ts) ts.onclick = tursuzSec;
  const tsil = $("#d-tursuz-sil");
  if (tsil) tsil.onclick = tursuzSil;
  const tSec = $("#tepsi-secim");
  if (tSec) tSec.onchange = () => { S.tepsiSecim = []; tepsiCiz(); };
  const bagla = (kimlik, is) => { const e = $(kimlik); if (e) e.onclick = is; };
  bagla("#d-tepsi-tazele", tepsiYukle);
  bagla("#d-tepsi-ek", () => tepsiGozYaz(false));
  bagla("#d-tepsi-bosalt", () => tepsiGozYaz(true));
  bagla("#d-tepsi-ekim", () => tepsiTopluIslem("ek"));
  bagla("#d-tepsi-sula", () => tepsiTopluIslem("sula"));
  bagla("#d-tepsi-secim-temizle", () => { S.tepsiSecim = []; tepsiCiz(); });
  bagla("#d-tepsi-kayma", tepsiKaymaGonder);
  bagla("#d-sh-dene", sulamaHizalaDene);
  bagla("#d-sh-uygula", sulamaHizalaUygula);
  // `addEventListener`, `oninput =` DEĞİL. Bu iki kutuya aşağıda
  // (`details.uc-ayar input`) zaten bir işleyici bağlanıyor ve o işleyici
  // "kullanıcı düzenliyor" bayrağını kaldırıyor — atama yapsaydık onu
  // ezerdik ve kutuya yazılan sayı, sonraki durum paketinde ajanın eski
  // değeriyle geri silinirdi. (Ölçüldü: dx'e 50 yazıp dy'ye geçince dx
  // sıfıra dönüyordu.)
  $$("#ua-sb-dx, #ua-sb-dy").forEach((g) => {
    g.addEventListener("input", sulamaOfsetOrnek);
  });
  const izTur = $("#iz-tur");
  if (izTur) izTur.onchange = izgaraTurYaz;
  const izListe = $("#iz-liste");
  if (izListe) izListe.oninput = () => {
    // Liste değişti: eski önizleme başka bir şeyi anlatıyor.
    $("#izgara-onizleme").classList.add("gizli");
    $("#d-izgara-uygula").classList.add("gizli");
  };
  // Form değişince eski önizleme yanıltıcı olur; "Uygula" o değerlerle
  // çalışmıyor artık.
  $$(".izgara-form input").forEach((g) => {
    g.oninput = () => {
      $("#izgara-onizleme").classList.add("gizli");
      $("#d-izgara-uygula").classList.add("gizli");
    };
  });
  $("#nokta-ad").onkeydown = (o) => { if (o.key === "Enter") noktaKaydet(); };

  const hizKaydirac = $("#hiz-kaydirac");
  hizKaydirac.oninput = () => { $("#hiz-etiket").textContent = `${hizKaydirac.value} mm/s`; };
  hizKaydirac.onchange = () => komutGonder("hiz", { mm_s: Number(hizKaydirac.value) });

  $("#d-git").onclick = () => {
    const arg = {};
    ["x", "y", "z", "t"].forEach((eksen) => {
      const el = $(`#h-${eksen}`);
      if (!el) return;
      const deger = el.value;
      if (deger !== "") arg[eksen] = Number(deger);
    });
    if (!Object.keys(arg).length) { gunluk("✕ En az bir eksen değeri girin", "hata"); return; }
    komutGonder("git", arg);
  };

  $$(".role").forEach((dugme) => {
    dugme.onclick = async () => {
      const ad = dugme.dataset.role;
      const yeni = !S.roleDurum[ad];
      const etiket = dugme.querySelector(".role-durum");
      // Tıklayınca hemen değişsin: kart durumu 2 saniyede bir bildiriyor ve
      // o iki saniye boyunca "bastım mı, basmadım mı" hissi veriyordu.
      // Kart yanıt verince roleDurumSenkron zaten doğrusunu yazıyor —
      // yani bu geçici gösterim yanlışsa kendiliğinden düzeliyor.
      if (etiket) etiket.textContent = yeni ? "AÇIK" : "kapalı";
      dugme.classList.toggle("acik", yeni);
      const sonuc = await komutGonder("role", { ad, durum: yeni });
      if (sonuc && sonuc.ok) {
        S.roleDurum[ad] = yeni;
      } else {
        // Komut gitmediyse eski görünüme dön.
        if (etiket) etiket.textContent = S.roleDurum[ad] ? "AÇIK" : "kapalı";
        dugme.classList.toggle("acik", !!S.roleDurum[ad]);
      }
    };
  });

  // Klavye: ok tuşları X/Y, PageUp/Down Z — düğmelerle aynı, tıkla-çalış.
  // Aynı tuşa tekrar basmak durdurur; Esc her hâlükârda durdurur.
  // Boşluk acil durdurma.
  /* MEDYA TUŞLARI. Raspberry'ye bağlı küçük klavyede PageUp/PageDown yok
   * ama ses ve parça tuşları var; Z ile pompaları oradan sürüyoruz.
   *
   * UYARI: bu tuşlar tarayıcıya ULAŞMAYABİLİR. Masaüstü ortamı çoğu
   * sistemde onları kendi yakalıyor ve sayfaya hiç geçmiyor. O yüzden
   * eski bağlamalar (PageUp/PageDown) DURUYOR — medya tuşu geçmezse
   * makine yine sürülebilsin. Hangisinin çalıştığı denenerek görülür. */
  /* TUŞ SEÇİMİ, sahadaki klavyeye göre.
   *
   * Makinede Rii tipi kablosuz mini klavye var: sağda ok takımı, solda
   * medya tuşları. Medya tuşları DENENDİ VE ULAŞMADI — o tuşlar HID
   * "consumer control" kodu gönderiyor ve masaüstü ortamı onları kendi
   * yakalayıp tarayıcıya hiç vermiyor. Bağlamaları duruyor ama onlara
   * güvenmiyoruz.
   *
   * Z için `+` ve `-` seçildi: klavyenin sol alt köşesinde, sağ başparmak
   * ok takımındayken sol başparmakla basılıyor. Bunlar sıradan tuşlar,
   * her sistemde sayfaya ulaşıyor.
   *
   * Aynı tuşun iki yazılışı da bağlı: `=` ve `+` fiziksel olarak aynı tuş
   * (Shift'li/Shift'siz), kullanıcı hangisine basarsa bassın çalışsın. */
  /* FİZİKSEL TUŞA bağlıyoruz (`event.code`), ürettiği harfe değil.
   *
   * İlk sürüm `key` ile bağlanmıştı ve sahada çalışmadı: klavyenin
   * üstünde `-` ve `=+` yazıyor ama Türkçe Q düzeninde o tuşlar `*` ve
   * `-` üretiyor. `key` düzenle birlikte değişiyor, `code` değişmiyor —
   * `Minus` her düzende aynı fiziksel tuş.
   *
   * Ok tuşlarında ikisi de aynı olduğu için orada fark yoktu; sorun
   * yalnız harf/işaret tuşlarında çıkıyor. */
  const KOD_TUS = {
    ArrowRight: ["x", 1], ArrowLeft: ["x", -1],
    ArrowUp: ["y", 1], ArrowDown: ["y", -1],
    // Klavyede `-` ve `=+` yazan tuşlar. Etiketiyle uyumlu: eksi aşağı.
    Equal: ["z", 1], Minus: ["z", -1],
    NumpadAdd: ["z", 1], NumpadSubtract: ["z", -1],
    PageUp: ["z", 1], PageDown: ["z", -1],
  };
  /* Harfe göre yedek: bazı tarayıcılar/uzaktan masaüstü katmanları `code`
   * doldurmuyor. İkisi birden bakılıyor, hangisi tutarsa. */
  const TUS = {
    "+": ["z", 1], "=": ["z", 1], "*": ["z", 1],
    "-": ["z", -1], _: ["z", -1],
    AudioVolumeUp: ["z", 1], AudioVolumeDown: ["z", -1],
  };
  /* TUŞ SINAYICI. Hangi tuşun tarayıcıya ULAŞTIĞI cihazdan cihaza
   * değişiyor: medya tuşları sahadaki klavyede hiç gelmedi. Tahmin
   * etmek yerine ölçmek için, kutuya odaklanıp bir tuşa basınca o tuşun
   * tarayıcıdaki ADI yazılıyor. Bize o adı söyleyen kullanıcı, istediği
   * tuşu bağlatabiliyor. */
  const sinaKutu = $("#tus-sinama");
  if (sinaKutu) {
    sinaKutu.addEventListener("keydown", (o) => {
      o.preventDefault();
      sinaKutu.value = `${o.key}   (code: ${o.code})`;
    });
  }

  const jogDugmesi = (eksen, yon) =>
    document.querySelector(`.jog[data-eksen="${eksen}"][data-yon="${yon}"]`);

  /** KLAVYE ADIMLI SÜRÜYOR, düğmeler eskisi gibi sürekli.
   *
   * Ok tuşu `jogAcKapa` çağırıyordu: bir basış hareketi BAŞLATIYOR, ikinci
   * basış durduruyordu. Fare ile bu iyi çalışıyor — düğme basılı görünüyor
   * ve durdurmak için aynı yere basılıyor. Klavyede ise geri bildirim yok:
   * kullanıcı bir kez basıyor ve makine sınıra kadar gidiyor.
   *
   * Artık her basış SABİT BİR ADIM: konum + yön × adım. Hedef yumuşak
   * sınırın dışına düşerse sınıra kırpılıyor, yani son adım kısalıyor ama
   * komut reddedilmiyor.
   *
   * Adım yalnız KLAVYE için; ekrandaki jog düğmeleri sürekli hareket
   * davranışını koruyor. İkisi farklı işler: düğme "gözümle takip ederek
   * götür", tuş "ölçülü bir miktar ilerlet".
   */
  const adimAt = (eksen, yon) => {
    // Konumun tutulduğu yer `S.sonKonum` — durum paketinden yazılıyor.
    const k = S.sonKonum || {};
    const simdi = Number(k[eksen]);
    if (!Number.isFinite(simdi)) {
      gunluk("Konum bilinmiyor — makine bağlı mı?", "uyari");
      return;
    }
    const adim = tusAdimi();
    const s = (S.sinirlar && S.sinirlar[eksen]) || {};
    let hedef = simdi + yon * adim;
    if (s.min != null) hedef = Math.max(Number(s.min), hedef);
    if (s.max != null) hedef = Math.min(Number(s.max), hedef);
    if (Math.abs(hedef - simdi) < 0.05) {
      gunluk(`${eksen.toUpperCase()} zaten sınırda`, "uyari");
      return;
    }
    komutGonder("git", { [eksen]: Number(hedef.toFixed(2)) });
  };

  /** Tuş adımı (mm) — kutudan, tarayıcıda saklanıyor. */
  const tusAdimi = () => {
    const el = $("#tus-adimi");
    const v = el ? Number(String(el.value).replace(",", ".")) : NaN;
    return Number.isFinite(v) && v > 0 ? Math.min(200, v) : 10;
  };
  const adimKutu = $("#tus-adimi");
  if (adimKutu) {
    try {
      const kayit = localStorage.getItem("farmbot_tus_adimi");
      if (kayit) adimKutu.value = kayit;
    } catch { /* boş */ }
    adimKutu.addEventListener("change", () => {
      try { localStorage.setItem("farmbot_tus_adimi", adimKutu.value); } catch { /* boş */ }
    });
  }

  document.addEventListener("keydown", (olay) => {
    // Kısayollar yalnızca Sür sekmesinde: başka sekmede yazı yazarken ok
    // tuşunun makineyi hareket ettirmesi kabul edilemez.
    // Yazı yazarken hiçbir kısayol çalışmıyor — bu her şeyden önce gelir.
    if (olay.target.tagName === "INPUT" || olay.target.tagName === "SELECT"
        || olay.target.isContentEditable) return;

    /* ACİL DURDURMA HER SAYFADA. Önce sayfa denetiminin ARDINDA duruyordu,
     * yani Tarla ya da Ayarlar'dayken boşluk hiçbir şey yapmıyordu. Acil
     * durdurmanın "yanlış sekmedesiniz" diye çalışmaması kabul edilemez;
     * makine sürerken kullanıcının hangi sekmede olduğu tesadüf. */
    if (olay.code === "Space") { olay.preventDefault(); $("#d-acil").click(); return; }

    // Kalan kısayollar yalnız Sür sekmesinde: başka sekmede ok tuşu
    // sayfayı kaydırmak için kullanılıyor olabilir.
    if (!$("#sayfa-sur").classList.contains("etkin")) return;
    if (olay.key === "Escape") { olay.preventDefault(); jogDurdur(); return; }
    /* Pompalar ve panel kısayolları.
     *
     * Pompa AÇIP KAPATIYOR, yani tek tuşla su akıtabiliyor. Bilerek
     * böyle: kullanıcı makinenin başında ve elini klavyeden kaldırmadan
     * pompayı kesebilmek istiyor. Ne olduğu günlüğe yazılıyor — sessizce
     * açılan bir pompa fark edilmezse taşma demek. */
    // Harf tuşları da FİZİKSEL koddan: `KeyS` her düzende aynı tuş.
    // Türkçe Q'da S ve H yerinde duruyor ama kural aynı kalsın.
    const ROLE_KOD = { KeyS: "su_pompasi", KeyH: "hava_pompasi" };
    const ROLE_TUS = {
      s: "su_pompasi", S: "su_pompasi",
      h: "hava_pompasi", H: "hava_pompasi",
      MediaTrackNext: "su_pompasi",
      MediaTrackPrevious: "hava_pompasi",
    };
    const role = ROLE_KOD[olay.code] || ROLE_TUS[olay.key];
    if (role) {
      olay.preventDefault();
      if (olay.repeat) return;
      const d = $(`.dugme.role[data-role="${role}"]`);
      if (d) { d.click(); gunluk(`⌨ ${role} tuşla değiştirildi`, "bilgi"); }
      return;
    }

    /* İşlev tuşları — makineyi HAREKET ETTİRMEYEN işler.
     *
     * F1, F5, F11 ve F12 tarayıcının kendi işleri (yardım, yenile, tam
     * ekran, geliştirici araçları) ve engellenmeleri güvenilir değil;
     * onlara dokunmuyoruz. Kalanlar boş.
     *
     * Hiçbiri makineyi sürmüyor: tek tuşla ekseni yürütmek ok tuşlarında
     * bilinçli bir tercih ama işlev tuşlarında kaza olur. */
    const ISLEV = {
      // F2/F3 kamera sekmesine ve ORADAKİ ilk kameranın çözümle
      // düğmesine gidiyor; kamera denetimleri artık orada.
      F2: ['nav.sekmeler button[data-sayfa="kamera"]', "Kamera sekmesi"],
      F4: ["#d-gorunum-2b", "2B görünüm"],
      F6: ["#d-gorunum-3b", "3B görünüm"],
    };
    const islev = ISLEV[olay.key];
    if (islev) {
      olay.preventDefault();
      if (olay.repeat) return;
      const e = $(islev[0]);
      if (e) { e.click(); gunluk(`⌨ ${islev[1]}`, "bilgi"); }
      else gunluk(`⌨ ${islev[1]} bu sayfada yok`, "uyari");
      return;
    }

    const eslesme = KOD_TUS[olay.code] || TUS[olay.key];
    if (!eslesme) return;
    olay.preventDefault();
    if (olay.repeat) return;
    adimAt(eslesme[0], eslesme[1]);
  });
}
