/* Panel kabuğu — açılış ve köprü.
 *
 * Kalibrasyon tablosu, sürüm damgası, açılış sırası (`basla`),
 * `window.Panel` köprüsü ve ilk açılış akışı.
 *
 * Panelin geri kalanı `panel-*.js` dosyalarında ve bu dosyadan ÖNCE
 * yükleniyor; sıralama `index.html`te. Hepsi klasik betik, modül değil:
 * işlevler ortak global alanda duruyor ve birbirini doğrudan çağırıyor.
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

/* --------------------------------------------------- kalibrasyon tablosu
 * Salt okunur. Amaç "panelde şu yazıyor ama makine başka gidiyor"
 * tartışmasını bitirmek: ajanın o an hangi katsayılarla çalıştığı görünsün.
 */
function kalibrasyonCiz(d) {
  const govde = $("#kalib-govde");
  if (!govde) return;
  /* TABLO CANLI KALIR, YAZILAN KORUNUR.
   *
   * Sorun şuydu: kullanıcı kutuya yazıp başka bir yere tıklayınca odak
   * gidiyor, ilk durum paketinde tablo yeniden kuruluyor ve yazdığı değer
   * siliniyordu. Ekranda hiçbir hata çıkmıyor, sayı kayboluyordu —
   * "değer yazamıyorum" bunun gibi görünür.
   *
   * İlk çözüm bir "kirli" bayrağıydı: bir kutuya dokunulduğu anda tablo
   * donduruluyordu. Ama kayıt başarısız olursa ya da bayrak bir yerde
   * temizlenmeden kalırsa tablo SONSUZA KADAR donuyor — sessiz ve daha
   * kötü bir hata. Denemede tam bu görüldü.
   *
   * Doğrusu: tablo her zaman tazelenir, kullanıcının ELLE GİRDİĞİ kutular
   * yeniden yazıldıktan sonra geri konur. Böylece ne donma olur ne kayıp;
   * ajandan gelen yeni değerler de görünmeye devam eder. */
  if (document.activeElement && document.activeElement.classList
      && document.activeElement.classList.contains("kalib-girdi")) return;
  const imza = JSON.stringify([d.kalibrasyon || null, d.sinirlar || null, d.guvenli_z]);
  if (imza === S.kalibImza) return;
  S.kalibImza = imza;

  const k = d.kalibrasyon, sn = d.sinirlar;
  if (!k || !sn) {
    govde.innerHTML = '<tr><td colspan="6" class="alt-not">Ajan bağlanınca dolacak.</td></tr>';
    return;
  }
  // cpm ve dir metin, home/min/max girdi. Ayrım bilinçli: yanlış cpm
  // yanlış MESAFE gitmek demek ve panelden yanlışlıkla değiştirilmemeli.
  govde.innerHTML = ["x", "y", "z", "t"].map((e) => {
    const c = k[e] || {}, s = sn[e] || {};
    /* METİN girdi, `number` DEĞİL.
     *
     * `type="number"` Türkçe klavyede virgülü reddediyor: "414,23" yazan
     * kullanıcının alanı boş kalıyor, hiçbir hata da görünmüyor — "değer
     * yazamıyorum" şikâyetinin en olası sebebi bu. Ayrıca tarayıcı
     * `step` ile uyuşmayan ara değerleri de sessizce geçersiz sayıyor ve
     * odaklı bir sayı alanının üstünde tekerlek çevirmek değeri
     * değiştiriyor.
     *
     * Metin alanında böyle bir sürpriz yok; virgülü noktaya kaydederken
     * çeviriyoruz. `inputmode="decimal"` dokunmatikte sayı klavyesi
     * açıyor — Pi'nin ekranında bu fark ediyor. */
    const kutu = (alan, deger) =>
      `<td><input type="text" inputmode="decimal" class="kalib-girdi" `
      + `data-eksen="${e}" data-alan="${alan}" `
      + `value="${deger == null ? "" : deger}"></td>`;
    /* YÖN AÇILIR LİSTE, metin kutusu DEĞİL.
     *
     * İki sebep. Birincisi: tabloda yön "−1" diye yazılıyordu ve o
     * karakter eksi işareti (U+2212), ASCII tire değil — kullanıcı onu
     * kopyalayıp yapıştırsa `Number("−1")` NaN veriyor ve alan sessizce
     * boş sayılıyordu. İkincisi: yönün yalnız iki geçerli değeri var,
     * serbest metin kutusu olmayan bir üçüncüyü yazmayı davet ediyor.
     *
     * `kalib-girdi` sınıfı duruyor: toplayıcı ve "elle girilen" izi
     * `.value` okuyor, `select` de aynı arayüzü veriyor. */
    const yonKutu = (eks, deger) => {
      const eksi = Number(deger) < 0;
      return `<td><select class="kalib-girdi" data-eksen="${eks}" `
        + `data-alan="dir" title="Sayacın arttığı yön">`
        + `<option value="1"${eksi ? "" : " selected"}>+1</option>`
        + `<option value="-1"${eksi ? " selected" : ""}>−1</option>`
        + `</select></td>`;
    };
    // T KURULMAMIŞSA SATIR YİNE DURUYOR ve "kurulmadı" diyor: gizlemek,
    // dördüncü eksenin varlığını saklamak olurdu.
    const kurulmamis = !(sayi(c.cpm, 4) > 0);
    // Etiket TEK HARF: ilk sütun dar ve "T tohum ucu" cpm sütununun
    // üstüne biniyordu. Ne olduğu `title`da ve yardım metninde.
    /* KURULMAMIŞ SATIR SOLUK AMA DÜZENLENEBİLİR.
     *
     * Burada genel `etkisiz` sınıfı vardı ve o sınıf `pointer-events:
     * none` uyguluyor — satır tıklanamıyordu. cpm/dir salt metinken
     * zararsızdı; ikisi hücre olunca tam ters etki yapardı: kalibre
     * EDİLMEMİŞ ekseni kurmanın yeri o satır, ve orası kilitliyse eksen
     * panelden hiç kurulamaz. Kendi sınıfı yalnız soluklaştırıyor. */
    return `<tr${kurulmamis ? ' class="kalib-kurulmamis"' : ""}><td${
      e === "t" ? ' title="Tohum ucunun kendi dikey ekseni (PLC\'de j4)"' : ""
    }><b>${e.toUpperCase()}</b></td>
      ${kutu("cpm", c.cpm == null ? "" : sayi(c.cpm, 4))}${yonKutu(e, c.dir)}
      ${kutu("home", c.home)}${kutu("min", s.min)}${kutu("max", s.max)}</tr>`;
  }).join("");
  // Elle girilmiş kutuları geri koy ve yenilerini izlemeye al.
  $$("#kalib-govde .kalib-girdi").forEach((el) => {
    const anahtar = `${el.dataset.eksen}.${el.dataset.alan}`;
    if (S.kalibElle[anahtar] !== undefined) el.value = S.kalibElle[anahtar];
    el.addEventListener("input", () => { S.kalibElle[anahtar] = el.value; });
    /* KUTUDAN ÇIKINCA KENDİLİĞİNDEN KAYDET.
     *
     * Değeri yazıp Kaydet'e basmayı hatırlamak zorunda kalmak panelin
     * işi değil; hatırlamayınca da hiçbir şey söylemiyordu — kullanıcı
     * sınırı değiştirdiğini sanarken eski sınır yürürlükte kalıyordu.
     * `change` yalnız değer GERÇEKTEN değiştiyse ve odak kutudan
     * çıkınca (ya da Enter'a basılınca) tetikleniyor, yani her tuş
     * vuruşunda ajana komut gitmiyor. */
    el.addEventListener("change", () => eksenKalibGonder());
  });
  $("#kalib-ek").innerHTML =
    `Güvenli Z yüksekliği: <b>${sayi(d.guvenli_z, 0)} mm</b> — X/Y hareketi için ` +
    `Z'nin bulunması gereken en düşük yükseklik. Hız: <b>${sayi(d.hiz, 0)} mm/s</b>.`;
}

/* -------------------------------------------------- eksen kalibrasyonu
 *
 * İKİ DÜĞME AYNI KİMLİĞİ TAŞIYORDU. Kamera kalibrasyonunun Kaydet'i de
 * `d-kalib-kaydet` idi ve `querySelector` ilkini döndürüyor: eksen
 * tablosunun düğmesine hiçbir işleyici bağlanmıyordu. Kullanıcı sınırı
 * yazıp Kaydet'e basıyor, hiçbir şey olmuyor, hata da görünmüyordu.
 * Kimlikler ayrıldı; ayrıca kutudan çıkmak artık tek başına yetiyor.
 */
let _kalibGonderiliyor = false;

async function eksenKalibGonder() {
  // Kutudan kutuya geçerken üst üste binmesin: `change` ile düğme aynı
  // anda tetiklenebiliyor ve ikinci istek birincinin yazdığını okumuyor.
  if (_kalibGonderiliyor) return;
  _kalibGonderiliyor = true;
  try {
    const eksenler = ["x", "y", "z", "t"].map((e) => {
      const al = (alan) => {
        const el = document.querySelector(
          `.kalib-girdi[data-eksen="${e}"][data-alan="${alan}"]`);
        // Virgül -> nokta: Türkçe klavyede ondalık ayırıcı virgül ve
        // kullanıcının "414,23" yazması en doğal hâli.
        const v = el ? el.value.trim().replace(",", ".") : "";
        if (v === "") return null;
        const s = Number(v);
        return Number.isFinite(s) ? s : null;
      };
      return { cpm: al("cpm"), dir: al("dir"),
               home: al("home"), min: al("min"), max: al("max") };
    });
    const uyariKutu = $("#kalib-hata");
    if (uyariKutu) { uyariKutu.textContent = ""; uyariKutu.classList.add("gizli"); }
    const sonuc = await komutGonder("kalibrasyon_kaydet", { eksenler });
    /* RET SEBEBİ TABLONUN YANINDA. Ajan geçersiz bir değeri reddedince
     * mesaj yalnızca alttaki KAPALI olay günlüğüne düşüyordu; kullanıcı
     * hiçbir şey görmüyor, yazdığı değerin "silindiğini" sanıyordu. */
    if (sonuc && sonuc.ok === false && uyariKutu) {
      uyariKutu.textContent = sonuc.mesaj || "Kaydedilemedi";
      uyariKutu.classList.remove("gizli");
    }
    // Kayıt başarılıysa elle girilenler artık ajanın değeri; tabloyu
    // ondan tazelesin diye izi siliyoruz. İmza da sıfırlanmalı, yoksa
    // tablo eski imzayla aynı kalıp tazelenmiyor.
    if (sonuc && sonuc.ok) {
      S.kalibElle = {}; S.kalibImza = "";
      kalibKaydedildiIsareti();
    }
  } finally {
    _kalibGonderiliyor = false;
  }
}

/** Kısa ömürlü "Kaydedildi" — tablonun yanında.
 *
 * Olay günlüğü kapalıyken kaydın işlediğini gösteren HİÇBİR ŞEY yoktu:
 * başarı da başarısızlık da aynı görünüyordu. */
function kalibKaydedildiIsareti() {
  const el = $("#kalib-kaydedildi");
  if (!el) return;
  el.textContent = "Kaydedildi";
  el.classList.remove("gizli");
  clearTimeout(kalibKaydedildiIsareti._zaman);
  kalibKaydedildiIsareti._zaman = setTimeout(
    () => el.classList.add("gizli"), 2500);
}

/* --------------------------------------------------------------- köprü
 * `tarla.js` ayrı bir dosya ve buranın iç değişkenlerine dokunmuyor; ihtiyacı
 * olan birkaç şey burada açıkça dışarı veriliyor. Böylece iki dosya arasındaki
 * bağ tek satırda görülebiliyor.
 */
window.Panel = { S, komutGonder, apiIste, gunluk, noktalariYukle, egrileriYukle,
                 geriAlGoster, tanilariCiz,
                 /* Bahçe paneli sahnedeki kamera kutularını kendi
                  * düğmesinden yönetiyor; kutuların sahibi burası. */
                 kamKutusuAcKapa, kamListe,
                 /* Deneme yardımcısı — kalibrasyon gönderimini tarayıcı
                  * konsolundan tetiklemek için. `tarla.js`teki
                  * `secimDurumu()` ile aynı gerekçe. */
                 eksenKalibGonder };

/** Çalışan sürümü şeride yazar.
 *
 * Sunucudan geliyor, HTML'e gömülü değil: gömülü olsaydı tarayıcı eski
 * index.html'i önbellekten verdiğinde damga da eskisini gösterir ve tam
 * olarak çözmesi gereken soruyu yanıltırdı. */
async function surumYaz() {
  const el = $("#surum-damga");
  if (!el) return;
  try {
    const y = await apiIste("/api/surum");
    el.textContent = y.surum || "";
  } catch { el.textContent = ""; }
}

/* -------------------------------------------------------------------- açılış */
async function basla() {
  $("#uygulama").classList.remove("gizli");
  /* Giriş ekranı BURADA kapanıyor, açılış bitince değil: aşağıdaki adımlar
     saniyeler sürebiliyor ya da hata verebiliyor; durdurma düğmesinin üstü
     o sırada örtülü kalmasın. */
  if (window.Giris) window.Giris.kapat();
  if (window.Hesap) window.Hesap.yukle();
  if (window.Bildirim) window.Bildirim.yukle();
  surumYaz();
  // Grafik kurulumu patlarsa (kütüphane yüklenmediyse) kontrol sayfası yine
  // çalışsın: makineyi durdurabilmek, grafik görebilmekten önce gelir.
  try {
    grafikleriKur();
  } catch (hata) {
    console.error("Grafikler kurulamadı", hata);
    $$(".grafik-kutu").forEach((k) => { k.innerHTML = '<p class="alt-not">Grafik kütüphanesi yüklenemedi.</p>'; });
  }
  olaylariBagla();
  $("#d-geri-al").onclick = geriAlUygula;
  $("#d-geri-al-kapat").onclick = geriAlKapat;
  // Tarla sahnesi kendi dosyasında; three.js yüklenmediyse panel yine çalışsın.
  try {
    if (window.Tarla) await window.Tarla.kur();
  } catch (hata) {
    console.error("Tarla sahnesi kurulamadı", hata);
  }
  if (Object.keys(S.grafikler).length) await gecmisYukle();
  await egrileriYukle();
  await noktalariYukle();
  await dikimYukle();
  // Sayfa açılırken zaten kare varsa hemen göster — HER KAMERA İÇİN
  // ayrı ayrı, yoksa yalnızca son kare gelen kameranın kutusu açılırdı.
  try {
    const k = await apiIste("/api/kare/liste");
    const sonlar = {};
    (k.kareler || []).forEach((kare) => {
      const ad = kare.kamera || "uc";
      if (!sonlar[ad] || kare.ts > sonlar[ad]) sonlar[ad] = kare.ts;
    });
    Object.entries(sonlar).forEach(([ad, ts]) => kareyiTazele(ts, false, ad));
  } catch (hata) { /* kare yoksa sorun değil */ }
  wsBagla();
}

/* Girişten sonra paneli ayağa kaldıran ortak kuyruk. */
async function panelBasla() {
  const yanit = await fetch("/api/durum");
  if (!yanit.ok) return false;
  const govde = await yanit.json();
  await basla();
  durumGuncelle(govde.durum);
  kartlariGuncelle(govde.olcum);
  return true;
}

/* HESAPLA GİRİŞ. Jeton artık URL'de taşınmıyor: sunucu HttpOnly çerez
 * veriyor, tarayıcı onu kendiliğinden gönderiyor. Koddaki eski `jeton`
 * parametreleri zararsız kalıntı — sunucu yok sayıyor ve geçiş bitince
 * temizlenecekler. */
async function hesapGiris(eposta, parola, hatirla) {
  const yanit = await fetch("/api/kimlik/giris", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eposta, parola, hatirla }),
  });
  if (!yanit.ok) {
    let mesaj = "E-posta ya da parola hatalı";
    try { mesaj = (await yanit.json()).detail || mesaj; } catch { /* boş */ }
    return { ok: false, mesaj };
  }
  if (await panelBasla()) return { ok: true };
  return { ok: false, mesaj: await acilmamaSebebi() };
}

/* Parola DOĞRU ama panel açılmadı. "Panel açılamadı" tek başına yanlış yere
 * baktırıyordu; en sık sebep çerezin geri gelmemesi: sunucuda
 * `KIMLIK_GUVENLI_CEREZ=1` iken tarayıcı oturumu düz http'de göndermiyor. */
async function acilmamaSebebi() {
  const { status } = await fetch("/api/durum");
  if (status !== 401) return `Giriş doğru, ama sunucu paneli açamadı (hata ${status}).`;
  if (location.protocol === "http:")
    return "Giriş bilgileri doğru, ama bu adres güvenli bağlantı kullanmıyor. "
      + "Panele https://panel.filizrobot.com adresinden girin.";
  return "Giriş bilgileri doğru, ama tarayıcı oturum çerezini saklamadı. "
    + "Bu site için çerezlere izin verip yeniden deneyin.";
}

/* ESKİ TEK PAROLA. Hiç hesap açılmamış makinede duruyor. */
async function girisDene(jeton) {
  const yanit = await fetch(`/api/durum?jeton=${encodeURIComponent(jeton)}`);
  if (yanit.status === 401) return false;
  const govde = await yanit.json();
  S.jeton = jeton;
  localStorage.setItem("farmbot_jeton", jeton);
  await basla();
  durumGuncelle(govde.durum);
  kartlariGuncelle(govde.olcum);
  return true;
}

(async function ilkAcilis() {
  /* Alan adına düz http ile gelen güvenli adrese geçiyor: hem parola açık
     gitmesin hem oturum çerezi (Secure) çalışsın. Yerel IP'ye dokunulmuyor,
     orada https yok. */
  if (location.protocol === "http:" && /(^|\.)filizrobot\.com$/.test(location.hostname)) {
    location.replace("https:" + location.href.slice(5));
    return;
  }

  /* Önce jetonsuz deniyoruz: oturum çerezi varsa ya da parola hiç
     kurulmamışsa giriş kutusunu hiç göstermeden açılıyor. */
  // Sıfırlama bağlantısıyla gelen, oturumu açık olsa da o ekranı görmeli.
  const sifirlama = await window.Hesap.sifirlamaVarsa();
  if (!sifirlama && await panelBasla()) return;

  /* Eski jeton kayıtlıysa onu da bir deneyelim — hesap açılmamış
     makinede kullanıcıyı boşuna parola yazdırmayalım. */
  if (!sifirlama && S.jeton && await girisDene(S.jeton)) return;

  /* Hesap düzeni kurulmuş mu? Kurulmuşsa e-posta istiyoruz. */
  let ben = { hesap_var: false };
  try { ben = await (await fetch("/api/kimlik/ben")).json(); } catch { /* uç yoksa eski akış */ }
  const hesapVar = ben.hesap_var;
  window.Hesap.ayarla(ben);

  const epostaKutu = $("#eposta"), dugme = $("#giris-dugme");
  $("#giris-baslik").textContent = hesapVar ? "Panel girişi" : "Panel parolası";

  const dene = async () => {
    if (dugme.disabled) return;                  // çift dokunuş iki giriş yollamasın
    const hata = $("#giris-hata");
    hata.textContent = "";
    dugme.disabled = true;
    dugme.textContent = "Açılıyor…";
    try {
      const s = hesapVar
        ? await hesapGiris(epostaKutu.value.trim(), $("#parola").value, $("#hatirla").checked)
        : { ok: await girisDene($("#parola").value), mesaj: "Parola hatalı" };
      if (s.ok) window.Giris.kapat();
      else hata.textContent = s.mesaj;
    } catch (h) {
      console.error("Giriş tamamlanamadı", h);
      hata.textContent = "Sunucuya ulaşılamadı. Bağlantıyı denetleyip yeniden deneyin.";
    } finally {
      dugme.disabled = false;
      dugme.textContent = "Giriş yap";
    }
  };
  /* Gerçek form: parola yöneticileri kaydetmeyi ancak böyle öneriyor,
     Enter da ayrıca bağlanmak zorunda kalmıyor. */
  $("#giris-form").onsubmit = (o) => { o.preventDefault(); dene(); };

  await window.Giris.ac(sifirlama);
  if (sifirlama) return;                         // odağı o ekran yönetiyor
  // Dokunmatikte odak vermiyoruz: klavye açılıp ekranın yarısını kapatıyor.
  if (matchMedia("(pointer: fine)").matches) (hesapVar ? epostaKutu : $("#parola")).focus();
})();
