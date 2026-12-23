/* Kamera sekmesi — panelin bir parçası.
 *
 * Kamera kayıt defteri, yarılar, yüzen kutular, canlı akış, izleme
 * sekmesi, FPS ölçümü ve Hailo durumu. Kamera AYARLARI ayrı dosyada
 * (`panel-kamera-ayar.js`) — burası gösterimi, orası yapılandırmayı
 * tutuyor.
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

/* Kamera kayıt defteri — panelin "hangi kameralar var" tek kaynağı.
 *
 * Ajan `durum.kameralar` diye SIRALI bir liste veriyor; sahnedeki yüzen
 * kutular ve Ayarlar'daki sekmeler bu listeden üretiliyor. Kamera sayısı
 * ya da adı değişince (panelden kaydedildiğinde) kutular yeniden
 * kuruluyor — HTML'e iki kutu elle yazmıyoruz, yoksa üçüncü kamera
 * eklemek iki dosyada değişiklik olurdu. */
const kamListe = () => S.kameralar || [];
const kamBilgi = (ad) => kamListe().find((k) => k.ad === ad) || null;
const kamEtiket = (ad) => (kamBilgi(ad) || {}).etiket || ad || "Kamera";
/** Kamera hareketli mi — bilinmiyorsa hareketli varsayıyoruz: uç kamerası
 *  ilk kamera ve tek kameralı kurulumun davranışı değişmemeli. */
const kamHareketli = (ad) => {
  const k = kamBilgi(ad);
  return k ? !!k.hareketli : true;
};
/** Ayarlar kartının işlediği kamera. Seçim kaybolduysa (kamera silindi)
 *  ilkine düşüyor — boş bir seçimle karta bakmak hiçbir şey göstermezdi. */
function kamSecili() {
  const hepsi = kamListe();
  if (!hepsi.length) return "";
  if (S.kamSecim && hepsi.some((k) => k.ad === S.kamSecim)) return S.kamSecim;
  S.kamSecim = hepsi[0].ad;
  return S.kamSecim;
}

/* ================================================= KAMERA SEKMESİ — YARILAR
 *
 * Her kamera bir YARI: görüntüsü, denetimleri ve AYARLARI aynı yerde.
 * Yarılar `#kam-yari-sablon` şablonundan üretiliyor, çünkü kamera sayısı
 * ayardan geliyor; HTML'e iki yarı elle yazsaydık üçüncü kamera eklemek
 * iki dosyada değişiklik olurdu ve içerideki id'ler ikiye katlanırdı.
 * Bu yüzden yarının içinde id değil `data-rol` var.
 *
 * SIRA: solda ÜST kamera, sağda UÇ kamerası. Ajanın listesi "uc, ust"
 * sırasında geldiği için sırayı burada kuruyoruz — istenen yerleşim
 * ajanın iç sırasına bağlı olmamalı.
 */
const KAM_YARI = new Map();      // kamera adı -> yarı öğesi
//: Soldan sağa istenen sıra. Listede olmayan ad atlanıyor, listede olup
//: burada olmayan kamera sona ekleniyor — üçüncü bir kamera eklenirse
//: kaybolmasın.
const KAM_SIRA = ["ust", "uc"];

function kamYariSirasi() {
  const adlar = kamListe().map((k) => k.ad);
  const once = KAM_SIRA.filter((a) => adlar.includes(a));
  return once.concat(adlar.filter((a) => !once.includes(a)));
}

/** Bir yarının içindeki öğe. */
function kamRol(ad, rol) {
  const y = KAM_YARI.get(ad);
  return y ? y.querySelector(`[data-rol="${rol}"]`) : null;
}

function kameraGoruntuTemizle(ad) {
  // Kamera kapaninca ekranda eski kare kalmamali: "kapali" yazip yaninda
  // canliymis gibi duran bir goruntu birakmak yanlis bilgi.
  // YALNIZ O KAMERANIN görüntüsü siliniyor: biri kapanırken ötekinin
  // karesi ekranda kalmalı.
  delete S.sonKare[ad];
  delete S.kamFps[ad];
  const img = kamRol(ad, "kare");
  if (img) { img.removeAttribute("src"); img.classList.add("gizli"); }
  const yok = kamRol(ad, "yok");
  if (yok) { yok.textContent = "Kamera kapalı."; yok.classList.remove("gizli"); }
  const zaman = kamRol(ad, "zaman");
  if (zaman) zaman.textContent = "";
  const fps = kamRol(ad, "fps");
  if (fps) fps.textContent = "";
  const kutu = KAM_KUTU.get(ad);
  if (kutu) kutu.classList.add("gizli");
  // Görüntü gitti, tespit kutuları da gitmeli: boş bir kutuda asılı
  // kalan kutular neyin üstünde olduğu bilinmeyen kutulardır.
  }

/* ------------------------------------------- YÜZEN KUTULARIN HATIRLANMASI
 * Kutular sahnenin parçası ve her sayfa açılışında kendiliğinden
 * geliyorlardı: `S.kamKutuKapali` yalnız bellekteydi, yenileyince
 * sıfırlanıyor ve kutular geri düşüyordu. Kullanıcının "gizle" kararı
 * bir kereliktir diye davranmak, aynı düğmeye her açılışta yeniden
 * bastırmak demekti.
 *
 * VARSAYILAN KAPALI. Kutular sahnenin sağ alt köşesini kaplıyor ve
 * çoğu işte (ekim, sulama, katman inceleme) bakılan şey yatak. Açmak
 * tek tık; kapatmak için önce fark etmek gerekiyordu. */
const KAM_KUTU_ANAHTAR = "farmbot_kam_kutu_kapali";

function kamKutuTercihOku() {
  try {
    const ham = localStorage.getItem(KAM_KUTU_ANAHTAR);
    if (ham) return JSON.parse(ham) || {};
  } catch (h) { /* depolama yoksa varsayılan geçerli */ }
  return null;                    // hiç kayıt yok: çağıran varsayılanı koysun
}

function kamKutuTercihYaz() {
  try {
    localStorage.setItem(KAM_KUTU_ANAHTAR, JSON.stringify(S.kamKutuKapali || {}));
  } catch (h) { /* depolama yoksa tercih oturumluk kalıyor */ }
}

/** Sahne çubuğundaki düğmenin hâli — kutulardan biri açıksa basılı. */
function kamKutuDugmeYaz() {
  const d = document.getElementById("d-kamera-kutu");
  if (!d) return;
  const acik = kamListe().some((k) => !S.kamKutuKapali[k.ad]);
  d.setAttribute("aria-checked", acik ? "true" : "false");
  d.classList.toggle("secili", acik);
}

/** Hepsini aç ya da kapat — sahne çubuğundaki düğme buradan geçiyor. */
function kamKutulariniGoster(goster) {
  kamListe().forEach((k) => kamKutusuAcKapa(k.ad, goster, true));
  kamKutuTercihYaz();
  kamKutuDugmeYaz();
  gunluk(`Kamera kutuları ${goster ? "açıldı" : "gizlendi"}`);
}

/** Yüzen kamera kutusunu açar/kapatır. `goster` verilmezse tersine çevirir.
 *
 *  DÜĞME DE BAHÇE PANELİ DE BURADAN GEÇİYOR. Kutuyu gizlemenin yan
 *  işleri var (akış isteğini tazelemek, geri açarken içini doldurmak ve
 *  ekrana sığdırmak); ikinci bir yerde tekrar yazmak ikisinin
 *  ayrışması demekti.
 *
 *  `sessiz` günlüğe yazmayı kapatıyor: bahçe sekmesi açılırken kutular
 *  toptan gizleniyor ve her biri için bir günlük satırı düşmesi,
 *  kullanıcının kendi yaptığı işi günlükte kaybetmek olurdu.
 */
function kamKutusuAcKapa(ad, goster, sessiz) {
  const kutu = KAM_KUTU.get(ad);
  /* DURUM BAYRAKTAN DEĞİL KUTUDAN OKUNUYOR.
   *
   * `S.kamKutuKapali` sayfa yenilenince sıfırlanıyor ve o an
   * `undefined` oluyordu; `!undefined` true, yani YENİLEMEDEN SONRAKİ
   * İLK BASIŞ HER ZAMAN GİZLE demekti. Kutu zaten görünmez olduğu
   * için ekranda hiçbir şey değişmiyor, günlüğe "gizlendi"
   * düşüyordu. Kullanıcı "açamıyorum" dedi; düğme gerçekten
   * açmıyordu.
   *
   * Kutunun kendi görünürlüğü tek doğru kaynak: ekranda ne
   * görünüyorsa durum odur. */
  const suAnKapali = kutu ? kutu.classList.contains("gizli")
                          : !!S.kamKutuKapali[ad];
  const kapali = goster === undefined ? !suAnKapali : !goster;
  // İstenen hâl zaten geçerliyse dokunmuyoruz: gereksiz akış isteği
  // ve günlük satırı üretmesin.
  if (goster !== undefined && kapali === suAnKapali) return kapali;
  S.kamKutuKapali[ad] = kapali;
  if (kutu) {
    kutu.classList.toggle("gizli", kapali);
    if (kapali) kutu.classList.remove("buyuk");
    if (!kapali) {
      /* İÇİNİ HEMEN DOLDURUYORUZ.
       *
       * Kutu şimdiye kadar YALNIZCA yeni bir kare geldiğinde
       * görünür oluyordu (`kareyiTazele`). Canlı akış Kamera
       * sekmesinden çıkınca duruyor, yani İzle sekmesindeyken sabit
       * kameradan yeni kare gelmiyor — düğmeye basılıyor, kutu
       * açılıyor ama içi boş kalıyor ve gelmeyecek bir kareyi
       * bekliyor. Kullanıcının gördüğü şey "hiç açılmadı".
       *
       * Elimizde her zaman son kare var; kurulum sırasında da
       * ondan dolduruluyordu. Aynı şeyi burada da yapıyoruz. */
      const son = S.sonKare[ad];
      if (son) {
        const im = kutu.querySelector('[data-rol="kare"]');
        if (im && !im.src) im.src = son.adres;
        const z = kutu.querySelector('[data-rol="zaman"]');
        if (z) {
          z.textContent = (son.canli ? "canlı " : "")
            + new Date(son.ts * 1000).toLocaleTimeString("tr-TR");
        }
      } else {
        /* Hiç kare gelmemişse boş bir kutu açmak, kullanıcıya
         * "bozuk" diye görünür. Sebebi söylüyoruz. */
        gunluk(`${kamEtiket(ad)} kutusu açıldı ama henüz kare yok — `
               + "Kamera sekmesini bir kez açıp kare gelmesini bekleyin",
               "uyari");
      }
      /* GERİ AÇARKEN EKRANA SIĞDIRIYORUZ. Kutu daha önce kenara
       * sürüklendiyse ya da pencere küçüldüyse, "gizli" sınıfını
       * kaldırmak onu GÖRÜNÜR yapıyor ama ekranın DIŞINDA
       * bırakıyordu. */
      (KAM_SINIRLA.get(ad) || (() => {}))();
    }
  }
  kamSahnedeYaz(ad);
  kamKutuDugmeYaz();
  /* TEK KUTU DEĞİŞSE DE TERCİH SAKLANIYOR: Kamera sekmesindeki
     "Sahnede" düğmesiyle gizlenen kutu, yenilemeden sonra geri
     gelmemeli. */
  kamKutuTercihYaz();
  // Gizli kutu için akış istemiyoruz, geri açılınca istiyoruz.
  izleAkisTazele();
  if (!sessiz) {
    gunluk(`${kamEtiket(ad)} sahnede ${kapali ? "gizlendi" : "gösteriliyor"}`);
  }
  return kapali;
}

/** "Sahnede" düğmesinin hâli — yüzen kutu gizli mi değil mi. */
function kamSahnedeYaz(ad) {
  const d = kamRol(ad, "sahnede");
  if (!d) return;
  const acik = !S.kamKutuKapali[ad];
  d.classList.toggle("secili", acik);
  d.setAttribute("aria-pressed", acik ? "true" : "false");
  d.title = acik
    ? "İzle sahnesindeki yüzen kutuyu gizle"
    : "İzle sahnesinde yüzen kutu olarak göster";
}

/** Ajandan gelen kamera listesi — yarıları ve yüzen kutuları tazeler. */
function kameralarYaz(liste) {
  const yeni = Array.isArray(liste) ? liste : [];
  const imza = yeni.map((k) => `${k.ad}:${k.etiket}:${k.hareketli ? 1 : 0}`).join("|");
  if (imza !== S.kamImza) {
    S.kamImza = imza;
    S.kameralar = yeni;
    /* TERCİH BURADA UYGULANIYOR: kutular ancak kamera listesi gelince
       yaratılıyor, o yüzden saklanan hâl de ilk o anda biliniyor.
       Kayıt yoksa VARSAYILAN KAPALI — kutular sahnenin sağ alt
       köşesini kaplıyor ve çoğu işte bakılan şey yatak. */
    const saklanan = kamKutuTercihOku();
    yeni.forEach((k) => {
      if (S.kamKutuKapali[k.ad] === undefined) {
        S.kamKutuKapali[k.ad] = saklanan ? !!saklanan[k.ad] : true;
      }
    });
    kamYarilariKur();
    kamKutulariKur();
    kamKutuDugmeYaz();
    // LİSTE SONRADAN GELİYOR. Sayfa açıldığında kamera listesi henüz
    // yoktu, dolayısıyla açılıştaki `izleSekmesi(true)` hiçbir kameraya
    // ulaşamıyordu. Liste değiştiği anda akış isteğini yineliyoruz;
    // ajan yeniden bağlandığında da bu yoldan geçiyor.
    if (S.sekme === "izle") izleSekmesi(true);
  } else {
    S.kameralar = yeni;
  }
  /* AKIŞ ÖLDÜYSE YENİDEN İSTE. Ajan yeniden başladığında canlı akış
   * duruyor ama kamera listesi değişmiyor; kurulum yolu çalışmadığı için
   * İzle'deki kutu bir daha hiç tazelenmiyordu. */
  if (S.sekme === "izle" && Date.now() - IZLE_AKIS.son > IZLE_YINELEME_MS
      && yeni.some((k) => k.acik && k.canli_var && !k.canli
                          && S.kamCanliElle[k.ad] !== false
                          && izleKutuAcikMi(k.ad))) {
    izleAkisTazele();
  }

  // Her yarı KENDİ kamerasının hâlini yazıyor.
  yeni.forEach((k) => {
    kameraDurumYaz(k);
    const kutu = KAM_KUTU.get(k.ad);
    if (kutu) {
      const zaman = kutu.querySelector('[data-rol="zaman"]');
      if (zaman && !S.sonKare[k.ad]) {
        zaman.textContent = k.acik ? "kare bekleniyor" : "kapalı";
      }
    }
    // Kamera kapandıysa görüntüsü de gitmeli: asılı kalan son kare,
    // kapalı bir kamerayı açık gösterir.
    if (!k.acik) kameraGoruntuTemizle(k.ad);
  });
}

/** Yarıları kurar; var olanları KORUYOR.
 *
 * Durum paketi saniyede iki kez geliyor; yarıyı her seferinde yeniden
 * yaratmak açık bırakılan ayar kutusunu kapatır, yazılan değeri siler ve
 * görüntüyü bir an karartırdı. Yalnız listeden düşenler kaldırılıyor,
 * yeniler ekleniyor. */
function kamYarilariKur() {
  const tahta = $("#kam-tahta");
  const sablon = $("#kam-yari-sablon");
  if (!tahta || !sablon) return;
  const adlar = kamYariSirasi();

  [...KAM_YARI.keys()].forEach((ad) => {
    if (adlar.includes(ad)) return;
    const eski = KAM_YARI.get(ad);
    if (eski && eski.parentNode) eski.parentNode.removeChild(eski);
    KAM_YARI.delete(ad);
  });

  adlar.forEach((ad) => {
    let yari = KAM_YARI.get(ad);
    if (!yari) {
      yari = sablon.content.firstElementChild.cloneNode(true);
      yari.dataset.kam = ad;
      KAM_YARI.set(ad, yari);
      kamYariBagla(yari, ad);
    }
    // Sırayı her seferinde uyguluyoruz: kamera adı değişse de solda üst,
    // sağda uç kalsın.
    tahta.appendChild(yari);
    const bas = yari.querySelector('[data-rol="ad"]');
    if (bas) { bas.textContent = kamEtiket(ad); bas.title = kamEtiket(ad); }
  });
  kamAyarKartlariYaz();
  }

/** Bir yarının denetimleri. */
function kamYariBagla(yari, ad) {
  const rol = (r) => yari.querySelector(`[data-rol="${r}"]`);

  const acik = rol("acik");
  if (acik) {
    acik.onchange = () => {
      if (!acik.checked) kameraGoruntuTemizle(ad);   // beklemeden kapansın
      komutGonder("kamera", { kamera: ad, acik: acik.checked });
    };
  }
  const canli = rol("canli");
  if (canli) {
    canli.onclick = () => {
      const suan = canli.classList.contains("secili");
      // Elle kapatmak SAYFA AÇIKKEN de geçerli: kendiliğinden açma
      // yalnız sayfaya girerken çalışıyor, kullanıcının kararını
      // ezmiyor (bkz. `kamCanliIste`).
      S.kamCanliElle[ad] = !suan;
      komutGonder("kamera", { kamera: ad, canli: !suan, fps: KAM_FPS });
    };
  }
  // İzle sahnesindeki yüzen kutu. Kutunun kendi × düğmesi onu gizliyor;
  // geri açmanın tek yeri burası. Eskiden İzle'deki kamera bölümündeydi,
  // o bölüm bu sekmeye taşınınca düğme de buraya geldi — ayarın iki
  // yerde durmaması demek, hiçbir yerde durmaması değil.
  const sahnede = rol("sahnede");
  if (sahnede) {
    sahnede.onclick = () => kamKutusuAcKapa(ad);
  }

  yari.querySelectorAll(".kam-aralik").forEach((d) => {
    // Aralık komutu kamerayı da açık tutuyor: kapalıyken aralık seçmek
    // "hiçbir şey olmadı" demek olurdu.
    d.onclick = () => komutGonder("kamera",
      { kamera: ad, acik: true, aralik_sn: Number(d.dataset.saniye) });
  });

  // --- o kameranın AYARLARI ---
  const kaydet = rol("kaydet");
  const hata = rol("hata");
  const hataYaz = (metin) => {
    if (!hata) return;
    hata.textContent = metin || "";
    hata.classList.toggle("gizli", !metin);
  };
  if (kaydet) {
    kaydet.onclick = async () => {
      hataYaz("");
      // BÜTÜN kameralar birlikte kaydediliyor: ajan tanımları liste
      // olarak alıyor ve yalnız birini yollamak ötekini silerdi.
      const sonuc = await komutGonder("kamera_kaydet",
                                      { kameralar: kamAyarTaslak() });
      if (sonuc && sonuc.ok === false) {
        hataYaz(sonuc.mesaj || "Kaydedilemedi");
        return;
      }
      S.kamAyarTaslak = null;   // ajandan geri gelsin
      S.kamImza = "";           // yarılar ve kutular yeniden kurulsun
      gunluk("✓ Kamera tanımları kaydedildi", "ok");
    };
  }
  const geri = rol("geri");
  if (geri) {
    geri.onclick = () => {
      S.kamAyarTaslak = null;
      hataYaz("");
      kamAyarKartlariYaz();
      gunluk("Kamera tanımları geri alındı");
    };
  }
  const tara = rol("cihazlar");
  if (tara) tara.onclick = kamCihazTara;
}

/** Sistemdeki video cihazlarını listeler — cihaz adı kutusuna öneri. */
async function kamCihazTara() {
  const sonuc = await komutGonder("kamera_cihazlar", {});
  const liste = (sonuc && sonuc.cihazlar) || [];
  const dl = $("#kam-cihaz-listesi");
  if (dl) {
    // Görüntü düğümleri (index 0) önce: UVC kameralar bir de meta veri
    // düğümü açıyor ve o kare vermiyor.
    const adlar = [...new Set(liste.filter((c) => c.index === 0)
                                   .map((c) => c.ad).filter(Boolean))];
    dl.innerHTML = adlar.map((a) => `<option value="${kacisli(a)}"></option>`).join("");
  }
  const not = $("#kam-cihaz-not");
  if (not) {
    not.textContent = liste.length
      ? "Bağlı: " + liste.map((c) => `${c.yol} (${c.ad || "adsız"})`).join(", ")
      : "Sistemde video cihazı görünmüyor.";
  }
}

function kameraDurumYaz(k) {
  if (!k || !k.ad) return;
  const ad = k.ad;
  const acikKutu = kamRol(ad, "acik");
  const rozet = kamRol(ad, "rozet");
  if (!acikKutu || !rozet) return;
  const acik = !!k.acik;
  // Kullanici anahtari surukluyorken altindan degistirmeyelim.
  if (document.activeElement !== acikKutu) acikKutu.checked = acik;
  acikKutu.disabled = !S.ajanBagli;

  const sn = k.aralik_sn || 3600;
  const aralik = sn >= 3600 ? `${Math.round(sn / 3600)} saatte`
    : sn >= 60 ? `${Math.round(sn / 60)} dakikada`
    : `${Math.round(sn)} saniyede`;
  const canli = !!k.canli;
  const dondu = !!(S.kamDondu && S.kamDondu[ad]);
  rozet.textContent = !acik ? "kapalı"
    : canli ? `canlı · ${k.yontem || "?"}`
    : `açık · ${k.yontem || "?"} · ${aralik} bir kare`;
  rozet.className = "kam-rozet "
    + (!acik ? "kapali" : dondu ? "donuk" : canli ? "canli" : "");
  rozet.title = dondu
    ? "Çözümlenen kare ekranda duruyor; akış arkada sürüyor."
    : (k.cihaz || "");


  const canliD = kamRol(ad, "canli");
  if (canliD) {
    canliD.classList.toggle("secili", canli);
    // Akış yapamayan bir yolda düğmeyi tıklanabilir bırakmak, basıp hata
    // almak demek; sebebini söyleyip kapatmak daha dürüst.
    canliD.disabled = !k.canli_var;
    canliD.title = k.canli_var
      ? "Canlı akış — bu sayfa açıkken kendiliğinden açılıyor"
      : "Bu kamera yönteminde canlı akış yok (picamera2, rpicam ya da "
        + "ffmpeg gerekiyor)";
  }
  // Canlı akışta aralık düğmelerinin anlamı yok: kareler aralıkla değil
  // akıştan geliyor.
  const yari = KAM_YARI.get(ad);
  if (yari) {
    yari.querySelectorAll(".kam-aralik").forEach((d) => {
      d.classList.toggle("secili",
        !canli && Math.round(sn) === Number(d.dataset.saniye));
    });
  }

  kamSahnedeYaz(ad);

  const yok = kamRol(ad, "yok");
  if (!acik) {
    kameraGoruntuTemizle(ad);
  } else if (k.hata) {
    rozet.textContent = "kare alınamıyor";
    rozet.className = "kam-rozet hata";
    if (yok && !S.sonKare[ad]) {
      // Cihaz bulunamadıysa sebebi BU: "kare alınamıyor" tek başına
      // kullanıcıyı kamerayı sökmeye götürüyordu, oysa yalnızca
      // /dev/video numarası değişmiş olabilir.
      yok.textContent = k.cihaz_not && !k.cihaz
        ? `Kare alınamıyor — ${k.cihaz_not}`
        : "Kare alınamıyor — ayrıntı olay günlüğünde.";
      yok.classList.remove("gizli");
    }
  } else if (yok && !S.sonKare[ad]) {
    yok.textContent = "Kare bekleniyor…";
    yok.classList.remove("gizli");
  }
}

/* CANLI AKIŞ — SAYFA AÇIKKEN, İKİSİ BİRDEN.
 *
 * "İkisini de aynı anda net göreyim" isteğinin karşılığı bu: Kamera
 * sekmesine girince her kamera canlıya alınıyor, çıkınca durduruluyor.
 * Sayfadan çıkınca durdurmak şart — canlı akış panelin en pahalı yolu
 * (Pi'de kare başına JPEG) ve kimse bakmıyorken CPU yakmasının sebebi yok.
 *
 * Kullanıcının ELLE kapattığı kamera geri açılmıyor: kendiliğinden açma
 * bir kolaylık, kararı ele geçirmesi değil. */
const KAM_FPS = 5;

function kamCanliIste(ac) {
  kamListe().forEach((k) => {
    if (!k.canli_var) return;                 // akış yapamıyor
    if (ac && S.kamCanliElle[k.ad] === false) return;   // kullanıcı kapattı
    // AÇARKEN HER ZAMAN GÖNDERİYORUZ. "Zaten canlı" diye atlamak, HIZI da
    // atlamak demekti: bahçe ekranı akışı 1 kare/sn ile açıyor ve bu
    // sekmeye geçince akış 1'de takılı kalıyordu. Komut aynı hızdaysa
    // ajanda hiçbir şey değişmiyor — göndermenin bedeli yok.
    if (ac) {
      komutGonder("kamera", { kamera: k.ad, canli: true, fps: KAM_FPS });
      return;
    }
    if (k.canli) komutGonder("kamera", { kamera: k.ad, canli: false });
  });
}

/* İZLE SEKMESİ — yüzen kutular burada ve KENDİ akışlarını istiyorlar.
 *
 * SORUN. Yüzen kutu yalnızca yeni bir kare geldiğinde görünür oluyordu
 * (`kareyiTazele`). Uç kamerasında bu farkedilmiyordu: bahçe/kamera
 * sekmelerinden dönüldüğünde akışı bir süre daha sürüyor ve kare akmaya
 * devam ediyor. Sabit üst kameranın akışı ise Kamera sekmesinden çıkınca
 * duruyor; İzle'de hiç kare gelmiyor, kutu hiç açılmıyordu. "Sahnede"
 * düğmesi kutuyu görünür yapsa bile içi boş kalıyordu — gelmeyecek bir
 * kareyi bekliyordu.
 *
 * ÇÖZÜM İKİ PARÇALI:
 *   1. İzle sekmesi açıkken, kutusu görünür olan her kameranın canlı akışı
 *      SÜRÜYOR — ama saniyede 1 kare. Kamera sekmesindeki 5 kare/sn oraya
 *      bakan biri için; buradaki kutu köşede duran bir gözcü, 1 yetiyor ve
 *      Pi'nin işlemcisi beşte biri kadar yükleniyor.
 *   2. Akış yapamayan kamera (fswebcam yolu) ya da henüz hiç kare gelmemiş
 *      olması hâlinde kutu, diskteki SON kareyi bir kez çekiyor. Boş kutu
 *      açmak "bozuk" diye görünüyor.
 *
 * Kullanıcının gizlediği kutunun akışı istenmiyor: gizli bir kutu için
 * Pi'yi meşgul etmenin sebebi yok. */
const IZLE_FPS = 1;

/* Akış isteğinin son gönderildiği an. AJAN YENİDEN BAŞLARSA akış ölüyor
 * ve panelin bunu fark etmesi gerekiyor: kamera listesi aynı kaldığı için
 * kurulum yolu yeniden çalışmıyor, kutu da sessizce donuyordu. Durum
 * paketinde "istediğim kamera akmıyor" görülürse istek yineleniyor —
 * ama en fazla bu aralıkta bir, yoksa akış açamayan bir kamera için
 * saniyede iki komut giderdi. */
const IZLE_AKIS = { son: 0 };
const IZLE_YINELEME_MS = 10000;

/** Bu kamera İzle sekmesinde akmalı mı — kutusu görünürse evet. */
function izleKutuAcikMi(ad) {
  const kutu = KAM_KUTU.get(ad);
  if (kutu) return !kutu.classList.contains("gizli") || !S.kamKutuKapali[ad];
  return !S.kamKutuKapali[ad];
}

/** İzle sekmesindeyken hangi kameranın akacağını yeniden hesaplıyor.
 *
 * Kutu gizlenip gösterildiğinde de çağrılıyor: kararın tek yeri burası,
 * yoksa "gizledim ama akış sürüyor" gibi sessiz bir hâl kalırdı. */
function izleAkisTazele() {
  if (S.sekme !== "izle") return;
  IZLE_AKIS.son = Date.now();
  kamListe().forEach((k) => {
    if (!k.canli_var) return;
    if (S.kamCanliElle[k.ad] === false) return;   // kullanıcı elle kapattı
    if (izleKutuAcikMi(k.ad)) {
      // Hız her seferinde gönderiliyor: kamera sekmesinden 5 kare/sn ile
      // dönüldüyse burada 1'e inmesi gerekiyor ve ajan "zaten canlı" deyip
      // hızı yutuyordu (bkz. kamera.py/canli_ac).
      komutGonder("kamera", { kamera: k.ad, canli: true, fps: IZLE_FPS });
    } else if (k.canli) {
      komutGonder("kamera", { kamera: k.ad, canli: false });
    }
  });
}

/** Kutuyu diskteki son kareyle dolduruyor — akış yokken tek yol.
 *
 * `/api/kare/son` periyodik kareyi veriyor ve o aralık saatlik olabiliyor;
 * yani bu görüntü eski olabilir. Zaman satırı zaten karenin kendi saatini
 * yazıyor, dolayısıyla eskiliği gizlemiyoruz. */
async function izleKutuSonKare(ad) {
  if (S.sonKare[ad]) return;                    // elde kare var, gerek yok
  const kutu = KAM_KUTU.get(ad);
  if (!kutu) return;
  try {
    // Yalnız KÜNYE isteniyor; JPEG'i <img> çekiyor. Kare yoksa 404
    // dönüyor ve boş bir kutu açmıyoruz.
    const liste = await apiIste(`/api/kare/liste?kamera=${encodeURIComponent(ad)}`);
    const son = (liste.kareler || []).slice(-1)[0];
    if (!son) return;
    kareyiTazele(son.ts, false, ad);
  } catch (hata) { /* kare yoksa kutu boş kalıyor, sebebi zaman satırında */ }
}

/** İzle sekmesine girildi / çıkıldı.
 *
 * `hedef` çıkışta nereye gidildiğini söylüyor: Kamera ve Bahçe sekmeleri
 * akışı KENDİLERİ yönetiyor (biri 5, öteki 1 kare/sn). Oraya geçerken
 * akışı kapatmak, hemen ardından yeniden açılacak bir akışı gereksiz yere
 * durdurup ajanda cihazı kapat-aç ettirmek demekti. */
function izleSekmesi(acik, hedef = "") {
  if (!acik) {
    if (hedef === "kamera" || hedef === "bahce") return;
    kamListe().forEach((k) => {
      if (k.canli) komutGonder("kamera", { kamera: k.ad, canli: false });
    });
    return;
  }
  kamListe().forEach((k) => {
    if (!k.acik) return;
    // Kutu kullanıcı tarafından gizlenmediyse görünür olsun: ilk kareyi
    // beklemek, saatlik aralıkta bir saat boş ekran demekti.
    const kutu = KAM_KUTU.get(k.ad);
    if (kutu && !S.kamKutuKapali[k.ad]) {
      kutu.classList.remove("gizli");
      (KAM_SINIRLA.get(k.ad) || (() => {}))();
    }
    izleKutuSonKare(k.ad);
  });
  izleAkisTazele();
}

/** Kamera sekmesine girildi / çıkıldı. */
function kamSekmesi(acik, hedef = "") {
  document.body.classList.toggle("kamera-sekmesi", acik);
  if (acik) {
    S.kamCanliElle = {};        // yeni ziyaret, yeni sayfa
    kamAyarKartlariYaz();
  } else {
    // Sekmeden çıkarken donmuş ekran bırakmıyoruz: geri gelindiğinde eski
    // bir kareye bakıp canlı sanmak, bu sekmenin en pahalı yanlışı olurdu.
      }
  // İZLE'YE GEÇİYORSAK AKIŞI KAPATMIYORUZ. Kapatıp hemen ardından 1
  // kare/sn ile yeniden açmak, ajanda cihazı kapat-aç ettirmek demek:
  // akış iş parçacığı bitiyor, periyodik döngü açılıyor ve hemen tekrar
  // duruyor. `izleSekmesi(true)` hızı zaten 1'e indiriyor.
  if (acik || hedef !== "izle") kamCanliIste(acik);
  // Yerleşim değişti: çözümleme katmanları görüntünün üstüne yeniden
  // otursun.
  }

/* KARE/SN SAYACI. Ölçülebilir olması gerekiyordu: "ikisi de canlı aksın"
 * denetlenebilir bir söz ancak sayıyla oluyor. Son iki saniyedeki kare
 * sayısını sayıyoruz — anlık değil, okunabilir. */
function kamFpsSay(ad) {
  const d = (S.kamFps[ad] = S.kamFps[ad] || { damga: [], yazi: 0 });
  const simdi = performance.now();
  d.damga.push(simdi);
  while (d.damga.length && simdi - d.damga[0] > 2000) d.damga.shift();
  if (simdi - d.yazi < 500) return;            // yazıyı saniyede iki kez
  d.yazi = simdi;
  const el = kamRol(ad, "fps");
  if (el) {
    const kare = d.damga.length;
    el.textContent = kare > 1 ? `${(kare / 2).toFixed(1)} kare/sn` : "";
  }
}

/** Denemeler için: o anki kare/sn (son 2 saniye). */
function kamFpsOku() {
  const cikti = {};
  Object.entries(S.kamFps).forEach(([ad, d]) => {
    const simdi = performance.now();
    const taze = (d.damga || []).filter((t) => simdi - t <= 2000);
    cikti[ad] = taze.length / 2;
  });
  return cikti;
}

function hailoDurumYaz(h) {
  // Bölüm Kamera sekmesine taşındı: aynı kareyi tüketiyor, yeri orası.
  const bolum = $("#bolum-hailo");
  const kutu = $("#hailo-kutu");
  const not = $("#hailo-durum");
  const uyari = $("#hailo-uyari");
  if (!kutu || !not || !uyari) return;
  // Hiç yapılandırılmamışsa bölümü hiç göstermiyoruz: AI HAT'i olmayan
  // kurulumda anlamsız bir satır durmasın.
  if (!h || (!h.aktif && !h.kilitli && !h.son_hata)) {
    if (bolum) bolum.classList.add("gizli");
    return;
  }
  if (bolum) bolum.classList.remove("gizli");
  const model = String(h.model || "").split("/").pop();
  const parca = [
    h.kilitli ? "KİLİTLİ" : (h.aktif ? "açık" : "kapalı"),
    h.sahte ? "sahte" : model,
    `${h.islenen || 0} kare`,
    `${h.dusen || 0} düşen`,
  ];
  if (h.son_sure_ms != null) parca.push(`${h.son_sure_ms} ms`);
  if (h.tespit != null) parca.push(`${h.tespit} tespit`);
  not.textContent = "AI HAT · " + parca.join(" · ");

  if (h.kilitli) {
    uyari.textContent = "AI HAT yanıt vermiyor — tespit durduruldu. Kamera ve "
      + "robot etkilenmedi. Cihazı geri getirmek için Pi'yi yeniden başlatın; "
      + "sürücüyü elle yeniden yüklemek cihaz düğümünü kaybettiriyor.";
    uyari.classList.remove("gizli");
  } else if (!h.aktif && h.son_hata) {
    uyari.textContent = `AI HAT kapalı: ${h.son_hata}`;
    uyari.classList.remove("gizli");
  } else {
    uyari.classList.add("gizli");
  }
}

// Kare WebSocket'ten gelmiyor; sunucu haber veriyor, tarayıcı <img> ile
// çekiyor. Böylece büyük base64 dizeleri panel soketini tıkamıyor.
function kareyiTazele(ts, canli = false, ad = "") {
  // HANGİ KAMERANIN karesi: sunucu haberinde yazıyor. Adsız haber (eski
  // sunucu) ilk kameranın sayılıyor.
  const kam = ad || (kamListe()[0] || {}).ad || "uc";

  // ÇÖZÜMLEME EKRANDAYKEN KARE DONUYOR.
  //
  // Canlı akış saniyede beş kare atıyor; her kare eski tespitleri siliyor
  // (silmeli de: kutular o görüntüye ait değil). İkisi bir arada demek,
  // Çözümle'ye basınca kutuların 200 ms görünüp kaybolması demek — yani
  // görüntü işlemenin çalışacağı sekmede çözümlemenin hiç okunamaması.
  //
  // Çözüm kutuları canlı karenin üstünde tutmak DEĞİL; o yanlış yeri
  // gösterirdi. Çözüm, çözümlenen kareyi ekranda dondurmak: ne görüntü
  // ilerliyor ne kutular kayıyor. Rozet "donduruldu" yazıyor, Çözümle'ye
  // yeniden basmak en yeni kareyi çözümleyip ekranı oraya taşıyor,
  // Maske'yi kapatmak ya da sekmeden çıkmak çözmeyi bitirip akışa dönüyor.
  // Canlı kare sunucunun BELLEĞİNDEN geliyor, periyodik kare diskten.
  const uc = canli ? "canli" : "son";
  const adres = `/api/kare/${uc}?kamera=${encodeURIComponent(kam)}`
    + `&jeton=${encodeURIComponent(S.jeton)}&t=${ts || Date.now()}`;
  const zaman = ts || Date.now() / 1000;
  // Son kareyi hatırlıyoruz: yüzen kutu geri açıldığında bir sonraki kareyi
  // beklemesin. Saatlik aralıkta o bekleme bir saat sürerdi.
  S.sonKare[kam] = { adres, canli, ts: zaman };

  // KAMERA SEKMESİNDEKİ YARISI — her kamera kendi yarısında.
  const img = kamRol(kam, "kare");
  if (img) {
    img.src = adres;
    img.classList.remove("gizli");
    const yok = kamRol(kam, "yok");
    if (yok) yok.classList.add("gizli");
    const z = kamRol(kam, "zaman");
    if (z) {
      z.textContent = (canli ? "Canlı · " : "Son kare: ")
        + new Date(zaman * 1000).toLocaleTimeString("tr-TR")
        + (kamHareketli(kam) ? "" : " · sabit kamera, konum yok");
    }
    kamFpsSay(kam);
  }

  // Sahnedeki yüzen kutu — kameranın kendi kutusu. Aynı adres, o yüzden
  // tarayıcı iki <img> için tek istek yapıyor.
  const kutu = KAM_KUTU.get(kam);
  if (kutu && !S.kamKutuKapali[kam]) {
    kutu.querySelector('[data-rol="kare"]').src = adres;
    kutu.classList.remove("gizli");
    (KAM_SINIRLA.get(kam) || (() => {}))();
    const z = kutu.querySelector('[data-rol="zaman"]');
    if (z) {
      z.textContent = (canli ? "canlı " : "")
        + new Date(zaman * 1000).toLocaleTimeString("tr-TR");
    }
  }
  // Yeni kare geldi: eski tespitler artık BU görüntüye ait değil.
  // Üstlerinde bırakmak, bakan kişiye yeni karede bulunmuş gibi görünürdü.
  // Yalnız BU kameranın tespitleri siliniyor.
    // Bahçe zemini de aynı kareyi kullanıyor. Aynı adres, tek istek:
  // tarayıcı iki <img> için ikinci kez indirmiyor.
  if (window.Bahce) window.Bahce.kareGeldi(kam);
}

/* --------------------------------------------------------- ekim onayı
 *
 * Makine ekim dizisinin ortasında DURUYOR ve kullanıcıya soruyor. İki
 * yerde: gözün üstünde ("uç takılı mı?") ve tohumla kalkınca ("tohum
 * ucta mı?"). İkisi de makinenin bilemediği bir şeyi soruyor — kilit
 * servosu ve tohum sensörü bağlı değil.
 *
 * Karar sunucuda, burada değil: bu kutu yalnız soruyu, makinenin nerede
 * durduğunu ve iptalin ne yapacağını gösteriyor. Onay/iptal uca gidiyor
 * ve bir sonraki parçayı sunucu başlatıyor.
 *
 * İPTALİN İKİ ANLAMI. İkinci onayda "iptal" tek bir şey demiyor:
 * tohum ucta görünüyorsa gözüne geri konabilir, görünmüyorsa yapılacak
 * tek şey pompayı kapatmak ve gözü BOŞ bırakmak. İkisi farklı sonuç
 * doğuruyor (göz dolu mu boş mu) ve tek bir "İptal" düğmesi hangisinin
 * olduğunu söylemezdi.
 */