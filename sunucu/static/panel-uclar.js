/* Uçlar ve başlar — panelin bir parçası.
 *
 * Uç değiştirme, tohum ucu, prox ayarı, uç seçici servo (D12), baş
 * tablosu ve göz tablosu.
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

function ucGuncelle(u) {
  if (!u) return;
  S.ucDurum = u;

  // Tohumluk gözleri — aynı kural: kullanıcı düzenlerken üzerine yazma.
  // Burada fazladan bir sebep var: ekim dizisi süregelirken gözler
  // ajanda boş işaretleniyor ve tablo yenilenmezse kullanıcı dolu
  // görmeye devam ederdi.
  const gozler = u.tohumluk_gozleri || [];
  // İmzaya TÜR SAYISI da giriyor: türler durum paketlerinden sonra
  // yükleniyor ve yalnız gözlere baksaydık tohum listesi ilk çizimdeki
  // boş hâliyle kalırdı.
  const turAdet = Object.keys(
    (window.Tarla && Tarla.turler && Tarla.turler()) || {}).length;
  const gozImza = JSON.stringify(gozler) + "|" + turAdet;
  if (!S.gozDuzenleniyor && gozImza !== S.sonGozler) {
    S.sonGozler = gozImza;
    gozTablosuCiz(gozler);
    // Ekim noktaları formundaki tür listesi de aynı katalogdan doluyor
    // ve aynı sebeple gecikiyor: türler durum paketlerinden sonra
    // yükleniyor, ilk çizimde liste boş kalırdı.
    izgaraTurYaz();
  }

  // UÇ SEÇİCİ VE ÜÇ BAŞLIK. Kullanıcı düzenlerken üzerine yazmıyoruz.
  if (!S.ucAyarDuzenleniyor) {
    basTablosuCiz(u.baslar || {}, u.bas_bilgi || {});
    const yaz = (sec, deger) => {
      const el = $(sec);
      if (el && document.activeElement !== el) {
        el.value = deger == null ? "" : deger;
      }
    };
    const us = u.uc_secici || {};
    yaz("#us-guvenli-z", us.guvenli_z);
    yaz("#us-sure", us.sure_ms);
    if (u.ayar) {
      yaz("#ua-safe_z", u.ayar.safe_z);
      yaz("#ua-guvenli_z_ofset", u.ayar.guvenli_z_ofset);
      yaz("#ua-guvenli_t", u.ayar.guvenli_t);
    }
    /* Proksimite eşleşmesi. Seçenekler baş listesinden kuruluyor, elle
     * yazılmıyor: başların adı `bas_bilgi`den geliyor ve iki yerde iki
     * liste tutmak, biri değişince sessizce ayrışmak demekti. */
    const pb = u.prox_baslar || [];
    const bilgi = u.bas_bilgi || {};
    const kimlikler = Object.keys(bilgi);
    $$(".ua-prox").forEach((sel) => {
      const secili = String(pb[Number(sel.dataset.sira)] || "");
      sel.innerHTML = `<option value=""${secili ? "" : " selected"}>—</option>`
        + kimlikler.map((k) => `<option value="${kacisli(k)}"${
          k === secili ? " selected" : ""}>${kacisli((bilgi[k] || {}).simge || "")} ${
          kacisli((bilgi[k] || {}).ad || k)}</option>`).join("");
    });
    yaz("#ua-z_safe_reg", u.z_safe_reg);
  }
  basOrnekYaz();
}

/** Tohum ucu ekseninin hâli — kalibre mi, nerede, kilitli mi.
 *
 * Kalibrasyon `gantry_calib.json`ın dördüncü satırından geliyor ve
 * panelden düzenlenmiyor: yanlış bir `cpm` "gitmeyi reddediyor" değil
 * YANLIŞ MESAFE gitmek demek. Girilmemişse eksen kilitli ve düğmeler
 * kapalı — sebebi burada yazıyor.
 */
function tohumUcuYaz(d) {
  // T'nin "yukarı" ucu ne varsayılıyor — panelde YAZILI duruyor.
  // Yazılım hangi ucun çekilmiş olduğunu ÖLÇEMİYOR; kalibrasyonun
  // home'unu yukarı sayıyor. Ters bağlıysa güvenlik kuralı tersine döner
  // ve uç aşağıdayken X/Y serbest kalır — bu yüzden varsayım gizli değil.
  const t = (d && d.tohum_ucu) || {};
  const hal = $("#t-hal");
  const uyari = $("#t-uyari");
  const kilit = !t.kalibre;
  if (hal) {
    hal.textContent = kilit ? "kalibre edilmedi"
      : `${Number(t.mm || 0).toFixed(1)} mm · ${t.yukarida ? "yukarıda" : "AŞAĞIDA"}`;
  }
  if (uyari) {
    uyari.textContent = kilit
      ? "Eksen kilitli — gantry_calib.json'a dördüncü satırı (cpm, dir, home, min, max) ekleyin."
      : (t.yukarida ? "" : "Aşağıdayken X/Y hareketi yapılmıyor.");
    uyari.classList.toggle("gizli", !uyari.textContent);
  }
  const not = $("#t-eksen-not");
  if (not) {
    not.textContent = kilit
      ? "T ekseni kalibre edilmedi — indirme/kaldırma kapalı."
      : `${t.yukarida ? "Uç yukarıda." : "Uç AŞAĞIDA — X/Y kilitli."}`
        + ` Yukarı = T ${Number(t.yukari_mm || 0).toFixed(1)} mm`
        + " (ters ise Ayarlar → Başlar'dan değiştirin).";
  }
  ["#d-t-in", "#d-t-kalk", "#t-mm", "#d-home-t"].forEach((sec) => {
    const el = $(sec);
    if (el) el.disabled = kilit;
  });
  $$('.jog[data-eksen="t"]').forEach((b) => { b.disabled = kilit; });
}

/* ================================================= UÇ SEÇİCİ SERVO (D12)
 *
 * BURADA GÖRÜNEN ŞEY KOMUT EDİLEN DEĞER, ÖLÇÜM DEĞİL. Servoda geri
 * besleme yok: kart ne yazdığını bilir, horn'un nerede olduğunu bilmez.
 * Panel bunu gizlemiyor — "komut edilen" yazısı her zaman görünür.
 *
 * BİLİNMİYOR AYRI BİR HÂL. Kart açılışta ve her sıfırlanmada (röle
 * notundaki besleme çökmesi bunu düzenli yapıyor) konumu unutuyor;
 * `secili` null geliyor ve panel sıfırıncı ucu değil "bilinmiyor"
 * yazıyor. İş de o hâlde başlamıyor (kapı ajanda).
 */
/* PROKSİMİTE = "O BAŞ YUKARIDA MI".
 *
 * Anahtar kapalıyken (lamba YANIYOR) o baş yukarıda, yerinde duruyor.
 * Bir baş aşağı inince kendi anahtarının bağlantısı kesiliyor ve lambası
 * SÖNÜYOR; öteki ikisi yanmaya devam ediyor. Yani ekranda sönük olan
 * tek lamba, o an inmiş olan baştır.
 *
 * EŞLEŞME AYARDAN GELİYOR (Ayarlar → "Sulama başlığını hizala ve genel
 * ayarlar"). Hangi anahtarın hangi başa gittiği KABLOLAMA gerçeği ve
 * makineye göre değişiyor; burada sabit tutmak, ters bağlanmış bir
 * makinede yanlış başı göstermek demekti. Aşağıdaki liste yalnızca ajan
 * bu alanı hiç bildirmiyorsa (eski sürüm) devreye giriyor.
 *
 * Lambanın yanında giriş adı (X0/X5/X6) yazılı: eşleşmeyi ekrandan
 * doğrulamanın yolu, bir başı indirip hangi lambanın söndüğüne bakmak.
 */
const PROX_BAS_VARSAYILAN = ["sulama", "nem", "tohum"];

/** Proksimite lambaları — PLC girişlerinin yansıması.
 *
 *  ÜÇ HÂL VAR, İKİ DEĞİL: yanıyor (baş yukarıda), sönük (baş inmiş) ve
 *  BİLİNMİYOR. Modbus okuması düşerse ajan `acik: null` gönderiyor ve
 *  lamba soru işaretine dönüyor. Sönük saymak, kopmuş bir kabloyu
 *  "baş aşağıda" diye göstermek olurdu — tam ters yönde bir yalan.
 */
function proxYaz(d) {
  const el = $("#prox-durum");
  if (!el) return;
  const liste = (d && d.prox) || [];
  if (!liste.length) { el.textContent = "kart bildirmiyor"; return; }
  const bilgi = ((d && d.uc) || {}).bas_bilgi || {};
  el.innerHTML = liste.map((p, i) => {
    /* EŞLEŞME AYARDAN. Ayarlar → "Sulama başlığını hizala ve genel
     * ayarlar" bölümünde düzenleniyor; ajan bildirmiyorsa (eski sürüm)
     * eski sabit sıra devreye giriyor. */
    const esleme = ((d && d.uc) || {}).prox_baslar || PROX_BAS_VARSAYILAN;
    const kimlik = esleme[i] || "";
    const b = bilgi[kimlik] || {};
    const ad = b.ad || kimlik || p.ad;
    const simge = b.simge || "";
    const bilinmiyor = p.acik == null;
    const sinif = bilinmiyor ? "prox-yok" : (p.acik ? "prox-acik" : "prox-inik");
    const hal = bilinmiyor ? "bilinmiyor"
      : (p.acik ? "yukarıda" : "AŞAĞIDA — anahtar açık");
    return `<span class="prox-lamba ${sinif}" title="${kacisli(ad)} · ${hal}`
      + ` · giriş ${kacisli(p.giris)} · D${p.reg}`
      + `${p.ham == null ? "" : ` · ham ${p.ham}`}">`
      + `<i class="prox-isik"></i>${kacisli(simge)} ${kacisli(p.giris)}</span>`;
  }).join("");
}

function ucSeciciYaz(d) {
  const kutu = $("#uc-secici");
  if (!kutu) return;
  const s = ((d && d.uc) || {}).secici || {};
  const baslar = ((d && d.uc) || {}).baslar || {};
  const bilgi = ((d && d.uc) || {}).bas_bilgi || {};
  const engel = String(s.engel || "");
  const bagli = !!(d && d.bagli);

  // Düğme kilidi: Z aşağıdayken (engel) ya da açısı girilmemişken.
  // Kilidin sebebi HER ZAMAN yazılı — sessizce kapalı düğme, bozuk
  // düğmeden ayırt edilemiyor.
  const sebepler = [];
  if (!bagli) sebepler.push("Robot bağlı değil.");
  if (engel) sebepler.push(engel);
  kutu.querySelectorAll(".uc-sec").forEach((b) => {
    const k = b.dataset.bas;
    const aciYok = (baslar[k] || {}).servo_aci == null;
    b.disabled = !bagli || !!engel || aciYok;
    b.classList.toggle("secili", s.secili_bas === k);
    b.title = aciYok
      ? "Servo açısı girilmemiş — Ayarlar → Başlar ve tohumluk"
      : (engel || `${(bilgi[k] || {}).ad || k} ucunu seç`);
    if (aciYok) sebepler.push(`${(bilgi[k] || {}).ad || k}: servo açısı girilmemiş.`);
  });

  /* ELLE AÇI DÜĞMESİ AYNI KİLİDE TABİ — ama `aciYok` ONU KİLİTLEMİYOR.
   * Açının girilmemiş olması bu düğmenin var oluş sebebi: açıyı onunla
   * buluyorsunuz. Uç düğmeleriyle birlikte kilitlemek, ölçüm aracını tam
   * ölçüm gerektiği anda kapatmak olurdu.
   * Bağlantı ve Z engeli ise geçerli: horn dönerken inmiş bir başlık
   * toprağın içinden sürüklenir ve elle açı ararken horn tam da uçlarla
   * eşleşmeyen yerlere gidiyor. */
  const aciDugme = $("#d-servo-aci");
  if (aciDugme) {
    aciDugme.disabled = !bagli || !!engel;
    aciDugme.title = engel
      || (bagli ? "Servoyu bu açıya sür" : "Robot bağlı değil.");
  }
  /* Hazır açı düğmeleri aynı komuta gidiyor, aynı kilide tabi. Ayrı
   * bırakmak, kilitli bir "Sür"ün yanında çalışan dört düğme demekti. */
  $$("[data-servo-aci]").forEach((b) => {
    b.disabled = !bagli || !!engel;
    b.title = engel || (bagli ? `Servoyu ${b.dataset.servoAci}° açıya sür`
                              : "Robot bağlı değil.");
  });

  const durum = $("#uc-secici-durum");
  if (durum) {
    if (s.secili == null) {
      /* "BİR UÇ SEÇİN" DEMİYORUZ ARTIK. İş başlatıldığında ajan
       * gereken başlığı kendisi indiriyor (`_uc_hazirla`); kullanıcıyı
       * yapması gerekmeyen bir adıma yollamak yanlış olurdu. Yazan şey
       * yalnız kartın bildirdiği hâl. */
      durum.textContent = "uç konumu bilinmiyor — iş başlarken seçilecek";
    } else {
      const ad = (bilgi[s.secili_bas] || {}).ad || s.secili_bas || "?";
      durum.textContent = `komut edilen: ${ad}`
        + (s.aci == null ? "" : ` · ${Number(s.aci).toFixed(0)}°`)
        + (s.hareket ? " · gidiyor…" : "");
    }
  }
  const not = $("#uc-secici-not");
  if (not) {
    not.textContent = (sebepler.length ? sebepler.join(" ") + " " : "")
      + "Servoda geri besleme yok: burada yazan, kartın komut ettiği "
      + "değer — mekanizmanın ölçülmüş konumu değil. Kart sıfırlanınca "
      + "konum yeniden bilinmiyora düşer.";
  }
}

/* ------------------------------------------------------------- başlar
 *
 * ÜÇÜ BİRDEN TABLODA. Asıl bilgi tek bir başın kayması değil, üçünün
 * BİRBİRİNE GÖRE nerede olduğu: "sulama sağda 60, tohum solda 55" bir
 * bakışta okunuyor, üç ayrı kutuda okunmuyor.
 */
/* ÜÇ BAŞLIK TEK PARÇADA AMA DÖNMÜYORLAR.
 *
 * Her başlık kendi sabit yerinde, yan yana duruyor. Servo hiçbir şeyi
 * bir yerden başka yere taşımıyor; yalnız sırası gelen başlığı AŞAĞI
 * İNDİRİYOR. Servo açısı = hangi başlığın indirileceği. Z ekseni de
 * eskisi gibi bütün grubu aşağı yukarı taşıyor.
 *
 * KAYMA BAŞ BAŞINA. Bir ara bu mekanizma taret sanılmış ("üç başlık
 * dönüp aynı noktaya geliyor") ve baş başına kayma kaldırılıp tek bir
 * taret kayması konmuştu. Dönme olmadığı için o varsayım geçersiz: üç
 * başlık üç AYRI noktada ve tek kayma ikisini yanlış yere koyar.
 * Sulama başlığında birkaç mm önemsiz, tohum ucunda tohum yanlış
 * deliğe gider.
 */
const BAS_ALANLARI = [
  ["dx", "X kayması", "mm", 0.1,
   "Bu başlığın makine referansına göre yeri. Makine hedef + kayma "
   + "noktasına gidiyor, yani kayma başlığın yerinin TERSİ. Ölçmek için: "
   + "bilinen bir koordinata sürün, başlığın yatakta gerçekte nereye denk "
   + "geldiğini okuyun; kayma = komut edilen − gerçek."],
  ["dy", "Y kayması", "mm", 0.1,
   "Bu başlığın makine referansına göre yeri. Makine hedef + kayma "
   + "noktasına gidiyor, yani kayma başlığın yerinin TERSİ. Ölçmek için: "
   + "bilinen bir koordinata sürün, başlığın yatakta gerçekte nereye denk "
   + "geldiğini okuyun; kayma = komut edilen − gerçek."],
  ["servo_aci", "Servo açısı", "°", 1,
   "Bu başlığı İNDİREN servo açısı. Ölçerek girin: horn dişlisi hiçbir "
   + "zaman tam 0/90/180'e hizalanmıyor. Boş = bu başlık serviste yok."],
  ["z_min", "Z tabanı", "mm", 1,
   "Bu başlığın inebileceği en alçak mutlak Z — çarpma sınırı."],
  ["derinlik_mm", "Derinlik", "mm", 1,
   "İşini yaparken toprak yüzeyinin ne kadar altına iniyor."],
];

/** Etiketli bir sayı kutusu. Etiket ÜSTTE: yan yana etiket, 380 px'lik
 *  panelde kutuya bir rakamlık yer bırakıyordu (bkz. stil.css). */
function basAlani(alan, ad, birim, adim, ipucu, deger, ekOzellik) {
  return `<div class="alan" title="${kacisli(ipucu)}">
    <label>${kacisli(ad)}${birim ? ` (${kacisli(birim)})` : ""}</label>
    <input type="number" step="${adim}" data-alan="${kacisli(alan)}"
      ${ekOzellik || ""} value="${deger == null ? "" : deger}"></div>`;
}

function basTablosuCiz(baslar, bilgi) {
  const kap = $("#bas-tablo");
  if (!kap) return;
  const sira = ["sulama", "nem", "tohum"];
  kap.innerHTML = sira.map((k) => {
    const b = baslar[k] || {};
    const i = bilgi[k] || {};
    return `<div class="bas-blok" data-bas="${kacisli(k)}">
      <span class="bas-ad" title="${kacisli(i.aciklama || "")}">${
        kacisli(i.simge || "")} ${kacisli(i.ad || k)}</span>
      <div class="alan-izgara bas-alanlar">${
        BAS_ALANLARI.map(([alan, ad, birim, adim, ipucu]) =>
          basAlani(alan, ad, birim, adim, ipucu, b[alan],
                   alan === "servo_aci" ? 'min="0" max="180"' : "")).join("")
      }${
        /* T ALANI ÜÇ BAŞLIKTA DA VAR.
           Burada "yalnız tohum ucunun böyle bir ekseni var" yazıyordu ve
           alan öteki ikisinde hiç gösterilmiyordu. Makinede öyle değil:
           ana Z bütün grubu indiriyor, SEÇİLİ BAŞLIĞI İŞE SOKAN hareket
           T. Sulama ve nem ölçümü de konuma varınca T'yi indiriyor.
           Alan gizli kaldığı sürece o derinlik girilemiyordu — nem probu
           toprağa hiç dalmadan "ölçtü" sayılıyordu.
           BOŞ BIRAKILABİLİR: boşsa o başlıkta T hiç sürülmüyor. */
        basAlani("t_asagi_mm", "T aşağı", "mm", 0.5,
                 "Bu başlık iş yaparken T ekseninin (PLC'de j4) ineceği "
                 + "konum. Boş bırakılırsa T sürülmez.",
                 b.t_asagi_mm)
        + (k !== "tohum" ? "" :
           basAlani("t_yukari_mm", "T yukarı", "mm", 0.5,
                    "Aynı eksenin tam çekilmiş konumu. Ortak eksen, bir "
                    + "kez giriliyor.", b.t_yukari_mm))
      }</div></div>`;
  }).join("");
  kap.querySelectorAll("input").forEach((el) => {
    el.oninput = () => { S.ucAyarDuzenleniyor = true; basOrnekYaz(); };
  });
}

function basTablosuTopla() {
  const cikti = {};
  $$("#bas-tablo .bas-blok").forEach((blok) => {
    const k = blok.dataset.bas;
    cikti[k] = cikti[k] || {};
    blok.querySelectorAll("input").forEach((el) => {
      cikti[k][el.dataset.alan] = el.value === "" ? null : Number(el.value);
    });
  });
  return cikti;
}

/** Uç seçici MEKANİZMASININ alanları — kayma yok, o baş başına.
 *  Buradaki iki sayı da başlığa değil mekanizmaya ait. */
function ucSeciciTopla() {
  const oku = (sec) => {
    const el = $(sec);
    return !el || el.value === "" ? null : Number(el.value);
  };
  return { guvenli_z: oku("#us-guvenli-z"), sure_ms: oku("#us-sure") };
}

/** Sayının NE YAPTIĞI, yazıldığı anda. İşaretin yönünü anlatan bir
 *  cümle okumak yerine örneği görmek daha hızlı. Üç başlık üç ayrı
 *  noktada olduğu için üç ayrı satır. */
function basOrnekYaz() {
  const el = $("#bas-ornek");
  if (!el) return;
  const b = basTablosuTopla();
  const bilgi = ((S.ucDurum || {}).bas_bilgi) || {};
  const satir = (k, yedek) => {
    const o = b[k] || {};
    const dx = Number(o.dx) || 0, dy = Number(o.dy) || 0;
    const ad = (bilgi[k] || {}).ad || yedek;
    return `${kacisli(ad)}: X300 Y150 hedefine makine `
         + `<b>X${(300 + dx).toFixed(0)} Y${(150 + dy).toFixed(0)}</b>'ye gider`;
  };
  el.innerHTML = "Örnek — " + [satir("sulama", "Sulama"), satir("nem", "Nem"),
    satir("tohum", "Tohum")].join(" · ");
}

async function basKaydet() {
  const ayar = { baslar: basTablosuTopla(), uc_secici: ucSeciciTopla() };
  const sz = $("#ua-safe_z");
  if (sz && sz.value !== "") ayar.safe_z = Number(sz.value);
  const zr = $("#ua-z_safe_reg");
  if (zr && zr.value !== "") ayar.z_safe_reg = Number(zr.value);
  // Z GÜVENLİ YÜKSEKLİK PAYI. "Z güvenli mi" kıyaslamasının toleransı;
  // koda gömülü 1 mm'ydi ve hiçbir yerden değiştirilemiyordu.
  const zo = $("#ua-guvenli_z_ofset");
  if (zo && zo.value !== "") ayar.guvenli_z_ofset = Number(zo.value);
  const gt = $("#ua-guvenli_t");
  if (gt && gt.value !== "") ayar.guvenli_t = Number(gt.value);
  // Üçü birlikte gidiyor: tek anahtarı göndermek ötekileri silerdi.
  const prox = $$(".ua-prox");
  if (prox.length === 3) {
    ayar.prox_baslar = prox
      .slice()
      .sort((a, b) => Number(a.dataset.sira) - Number(b.dataset.sira))
      .map((s2) => s2.value || "");
  }
  const sonuc = await komutGonder("uc_kaydet", { ayar });
  if (sonuc && sonuc.ok) {
    S.ucAyarDuzenleniyor = false;
    gunluk("✓ Başlık kaymaları ve uç seçici ayarları kaydedildi", "ok");
  }
}

function tohumSecenekleri(secili) {
  const turler = (window.Tarla && Tarla.turler && Tarla.turler()) || {};
  const liste = Object.values(turler)
    .slice()
    .sort((a, b) => String(a.name_tr).localeCompare(String(b.name_tr), "tr"));
  const s = String(secili || "");
  let cikti = `<option value=""${s ? "" : " selected"}>— belirsiz —</option>`;
  cikti += liste.map((t) =>
    `<option value="${kacisli(t.slug)}"${t.slug === s ? " selected" : ""}>${
      kacisli(t.icon || "🌱")} ${kacisli(t.name_tr)}</option>`).join("");
  if (s && !turler[s]) {
    cikti += `<option value="${kacisli(s)}" selected>⚠ ${kacisli(s)} (bilinmeyen)</option>`;
  }
  return cikti;
}

function gozTablosuCiz(gozler) {
  const kutu = $("#goz-tablo");
  if (!kutu) return;
  const liste = gozler || [];
  if (!liste.length) {
    kutu.innerHTML = '<p class="alt-not">Tanımlı tohum haznesi yok.</p>';
    return;
  }
  /* SATIR BAŞINA İKİ SIRA. Tek sıraya sığdırmayı denedim: yan panel 380
   * piksel ve yedi sütun oraya girmiyor — sayılar "60!" diye kırpılıyor,
   * tür adı ise hiç görünmüyordu (yalnız açılır listenin oku). Kırpılmış
   * bir koordinat, yanlış okunan bir koordinattır.
   *
   * Üstte koordinatlar (başlıkları var), altta tür + dolu + sil. Alt
   * sıranın başlığı yok çünkü kendini anlatıyor: listede türün adı
   * yazılı, kutunun yanında "dolu" etiketi duruyor. */
  kutu.innerHTML = `<div class="goz-baslik">
      <span>Hazne</span><span>X mm</span><span>Y mm</span><span>Z mm</span><span>T mm</span>
    </div>` + liste.map((g, i) => `
    <div class="goz-satir${g.dolu ? "" : " goz-bos"}" data-i="${i}" data-ad="${kacisli(g.ad || "")}">
      <div class="goz-hucreler">
        <input class="gz-ad" value="${kacisli(g.ad || "")}" maxlength="24">
        <input type="number" class="gz-x" step="0.1" value="${g.x != null ? g.x : ""}">
        <input type="number" class="gz-y" step="0.1" value="${g.y != null ? g.y : ""}">
        <input type="number" class="gz-z" step="0.1"
               title="Gözün dibi — vakum ucu bu Z'ye iniyor"
               value="${g.z != null ? g.z : ""}">
        <input type="number" class="gz-t" step="0.1"
               title="Tohum ucunun bu haznede kendi ekseniyle ineceği T. BOŞ BIRAKILABİLİR: boş 'bu hazneye T ile inme' demek, sıfır ise 'uç tamamen çekili' demek — ikisi ayrı."
               placeholder="—" value="${g.t != null ? g.t : ""}">
      </div>
      <div class="goz-alt">
        <select class="gz-tohum"
                title="Bu gözde hangi tür var — liste tür kataloğundan geliyor">
          ${tohumSecenekleri(g.tohum)}
        </select>
        <label class="goz-dolu-etiket"
               title="Haznede tohum kaldı mı. Ekim bunu DEĞİŞTİRMİYOR — bir tohum almakla hazne bitmiyor. Yalnız siz 'bitti' dediğinizde kapanıyor.">
          <input type="checkbox" class="gz-dolu" ${g.dolu ? "checked" : ""}> dolu
        </label>
        <button class="ut-sil gz-sil" title="Bu hazneyi sil">✕</button>
      </div>
      <div class="goz-uyari gizli"></div>
    </div>`).join("");

  // ULAŞILABİLİR Mİ — KOORDİNAT GİRİLİRKEN. Bunu ekim başlarken söylemek
  // geç: Y645'e tanımlanmış bir hazne günlerce fark edilmiyor, sonra
  // ekim başlamayınca sebebi aranıyor. Sınırlar ajandan geliyor; ajan
  // yoksa denetim YAPILMIYOR ve bu "sorun yok" demek değil.
  gozSinirDenetle();

  $$("#goz-tablo .gz-sil").forEach((d) => {
    d.onclick = () => {
      const l = gozTablosuTopla();
      l.splice(Number(d.closest(".goz-satir").dataset.i), 1);
      gozTablosuCiz(l);
      S.gozDuzenleniyor = true;
    };
  });
  // Dolu kutusu ANINDA yazıyor: "işaretledim ama kaydetmeyi unuttum"
  // durumunda dizi boş göze inerdi.
  $$("#goz-tablo .gz-dolu").forEach((k) => {
    k.onchange = async () => {
      const satir = k.closest(".goz-satir");
      const ad = satir.dataset.ad;
      const sonuc = await komutGonder("goz_isaretle", { ad, dolu: k.checked });
      if (!sonuc || !sonuc.ok) { k.checked = !k.checked; return; }
      satir.classList.toggle("goz-bos", !k.checked);
      gunluk(`'${ad}' gözü ${k.checked ? "dolu" : "boş"} işaretlendi`, "ok");
    };
  });
  kutu.querySelectorAll("input:not(.gz-dolu), select").forEach((g) => {
    g.oninput = () => { S.gozDuzenleniyor = true; gozSinirDenetle(); };
  });
}

/** Hazne koordinatlarını makine sınırlarına göre denetler — YAZILIRKEN.
 *
 * Aynı denetim sunucuda da var (`ekim.hazne_denetle`) ve ekimi
 * durduruyor. Buradaki kopya onu gereksiz yapmıyor: asıl derdi
 * kullanıcının sınır dışı bir sayıyı yazdığı ANDA görmesi. Kullanıcı
 * bugün Y645'e bir hazne tanımladı ve bunu ancak ekim başlamayınca,
 * günlüğü okuyarak öğrendi.
 *
 * Sınırlar ajandan (`durum.sinirlar`). Ajan yoksa denetim yok ve bunu
 * "sorun yok" diye göstermiyoruz — hiç göstermiyoruz.
 */
function gozSinirDenetle() {
  const sinir = S.sinirlar || {};
  $$("#goz-tablo .goz-satir").forEach((satir) => {
    const kutu = satir.querySelector(".goz-uyari");
    if (!kutu) return;
    const sorun = [];
    [["x", "X"], ["y", "Y"], ["z", "Z"]].forEach(([eksen, ad]) => {
      const girdi = satir.querySelector(".gz-" + eksen);
      const deger = Number(girdi.value);
      const s = sinir[eksen] || {};
      const disarida = girdi.value !== "" && s.min != null && s.max != null
        && (deger < Number(s.min) - 0.5 || deger > Number(s.max) + 0.5);
      girdi.classList.toggle("hatali", !!disarida);
      if (disarida) {
        sorun.push(`${ad}${Math.round(deger)} makine sınırının dışında `
          + `(${Math.round(Number(s.min))}–${Math.round(Number(s.max))})`);
      }
    });
    // Güvenli yükseklik ayrı bir şart: hazneye inebilmek için Z'sinin
    // güvenli Z'nin ALTINDA olması gerekiyor (büyük Z = yukarısı).
    const gz = satir.querySelector(".gz-z");
    if (gz.value !== "" && S.guvenliZ != null && Number(gz.value) >= S.guvenliZ) {
      sorun.push(`Z${Math.round(Number(gz.value))} güvenli yükseklikten `
        + `(${Math.round(S.guvenliZ)}) aşağıda değil — makine hazneye inemez`);
      gz.classList.add("hatali");
    }
    kutu.textContent = sorun.length ? "⚠ " + sorun.join(" · ") : "";
    kutu.classList.toggle("gizli", !sorun.length);
  });
}

function gozTablosuTopla() {
  return $$("#goz-tablo .goz-satir").map((el) => ({
    ad: el.querySelector(".gz-ad").value.trim(),
    x: Number(el.querySelector(".gz-x").value),
    y: Number(el.querySelector(".gz-y").value),
    z: Number(el.querySelector(".gz-z").value),
    // T BOŞ KALABİLİR ve boş sıfır DEĞİL: sıfır "uç tamamen çekili" diye
    // geçerli bir hedef, boş ise "bu hazneye T ile inme". `Number("")`
    // sıfır verdiği için burada açıkça ayırıyoruz.
    t: el.querySelector(".gz-t").value.trim() === ""
      ? null : Number(el.querySelector(".gz-t").value),
    tohum: el.querySelector(".gz-tohum").value.trim(),
    dolu: el.querySelector(".gz-dolu").checked,
  })).filter((g) => g.ad);
}

async function gozTablosuKaydet() {
  const gozler = gozTablosuTopla();
  const sonuc = await komutGonder("uc_kaydet", { ayar: { tohumluk: { gozler } } });
  if (sonuc && sonuc.ok) {
    S.gozDuzenleniyor = false;
    S.sonGozler = null;          // bir sonraki durumda ajanın hâli çizilsin
    gunluk(`✓ ${gozler.length} tohum haznesi kaydedildi`, "ok");
  }
}

