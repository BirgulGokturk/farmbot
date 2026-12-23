/* Sulama hizalama ve ekim — panelin bir parçası.
 *
 * Sulama kayması örneği, hizalama denemesi, ekim onay akışı ve ekim
 * ayarları.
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

/** Sulama kaymasının ne yaptığını ÖRNEKLE gösterir.
 *
 * Hesap panelde YAPILMIYOR — bu bir örnek cümlesi, sulamanın kendisi
 * `sulama.py`de ve makine oraya gidiyor. Buradaki iki toplama yalnız
 * işaretin yönünü göstermek için: "dx artı mı eksi mi olmalı" sorusunu
 * bir cümle okuyarak değil, sayıyı yazıp sonucu görerek cevaplamak
 * daha hızlı.
 */
function sulamaOfsetOrnek() {
  const kutu = $("#ua-sb-ornek");
  if (!kutu) return;
  const dx = Number(($("#ua-sb-dx") || {}).value || 0);
  const dy = Number(($("#ua-sb-dy") || {}).value || 0);
  if (!dx && !dy) {
    kutu.innerHTML = "<b>Kayma yok:</b> makine bitkinin tam üstüne gidiyor. "
      + "Başlık ucun yanındaysa su bitkinin yanına düşer.";
    return;
  }
  kutu.innerHTML = `Örnek: <b>X300 Y150</b>'deki bir bitki için makine `
    + `<b>X${Math.round(300 + dx)} Y${Math.round(150 + dy)}</b>'ye gidiyor, `
    + "su X300 Y150'ye düşüyor.";
}

/* --------------------------------------- sulama başlığı hizalama
 *
 * Kaymanın işaretini elle vermek kolayca ters gidiyor ve sonucu ancak
 * toprağa bakınca görünüyor — sahada tam bu oldu. Burada tahmin yok:
 * makine bilinen bir noktayı suluyor, kullanıcı ıslak izin hedeften ne
 * kadar saptığını ÖLÇÜYOR, doğru kaymayı sunucu hesaplıyor.
 *
 * Hesap sunucuda ve tek satır: yeni kayma = mevcut kayma − ölçülen
 * sapma. İşaret hatası mümkün değil, çünkü ölçülen şey doğrudan
 * düzeltilecek şey. Panelde ikinci bir hesap YOK.
 */
async function sulamaHizalaDene() {
  const x = $("#sh-x").value, y = $("#sh-y").value;
  if (x === "" || y === "") { gunluk("Hedef X ve Y gerekiyor", "uyari"); return; }
  try {
    const s = await apiIste("/api/sulama/hizala/dene", {
      method: "POST",
      body: JSON.stringify({ x: Number(x), y: Number(y),
                             saniye: Number($("#sh-sn").value || 2) }),
    });
    // NEREYE GİTTİĞİ YAZILIYOR. Asıl soru buydu: makine kaymayı
    // uyguluyor mu, uyguluyorsa hangi yöne.
    $("#sh-nerede").innerHTML =
      `Hedef <b>X${s.hedef.x} Y${s.hedef.y}</b> · kayma `
      + `X${s.baslik.dx >= 0 ? "+" : ""}${s.baslik.dx} `
      + `Y${s.baslik.dy >= 0 ? "+" : ""}${s.baslik.dy} → makine `
      + `<b>X${s.makine.x} Y${s.makine.y} Z${s.makine.z}</b>`;
    gunluk(`Hizalama suyu döküldü — makine X${s.makine.x} Y${s.makine.y}`, "iyi");
  } catch (h) {
    gunluk(`✕ Hizalama: ${h.message}`, "hata");
  }
}

async function sulamaHizalaUygula() {
  const sx = $("#sh-sx").value, sy = $("#sh-sy").value;
  if (sx === "" || sy === "") { gunluk("Sapma X ve Y gerekiyor", "uyari"); return; }
  try {
    const s = await apiIste("/api/sulama/hizala/uygula", {
      method: "POST",
      body: JSON.stringify({ sapma_x: Number(sx), sapma_y: Number(sy) }),
    });
    $("#sh-sonuc").innerHTML =
      `Kayma <b>X${s.eski.dx} Y${s.eski.dy}</b> → `
      + `<b>X${s.yeni.dx} Y${s.yeni.dy}</b> mm olarak kaydedildi. `
      + "Aynı noktayı yeniden sulayıp doğrulayın.";
    gunluk(`✓ Başlık kayması: X${s.yeni.dx} Y${s.yeni.dy} mm`, "ok");
    // Uç ayarları formundaki kutular da yeni değeri göstersin.
    const dx = $("#ua-sb-dx"), dy = $("#ua-sb-dy");
    if (dx) dx.value = s.yeni.dx;
    if (dy) dy.value = s.yeni.dy;
    sulamaOfsetOrnek();
  } catch (h) {
    gunluk(`✕ Hizalama: ${h.message}`, "hata");
  }
}

/** "bitki 2/5 · m2" — hangi bitkide olduğumuz her hâlde görünsün. */
function ekimIlerleme(e) {
  return `bitki ${e.sira}/${e.toplam}` + (e.tohum ? ` · ${e.tohum}` : "");
}

function ekimOnayYaz(e) {
  const kutu = $("#ekim-onay");
  if (!kutu) return;
  S.ekimOnay = e || null;
  const onay = e && (e.durum === "onay_uc" || e.durum === "onay1"
                     || e.durum === "onay2");
  const aktif = !!(e && e.aktif);

  /* EKİM AÇIKKEN KUTU HEP GÖRÜNÜR — yalnız onay anlarında değil.
   *
   * Kutu önce sadece onay1/onay2'de çıkıyordu. Dizi "çalışıyor"da
   * takılırsa (ya da sekme onay anını kaçırdıysa) kutu gizleniyor ve
   * panelde iptal etmenin HİÇBİR yolu kalmıyordu. Kullanıcı yeni bir ekim
   * denediğinde "onaylı bir ekim zaten sürüyor" reddini alıyor ve
   * çıkamıyordu — sahada tam bu yaşandı.
   *
   * Süren bir işlemi arayüzden durduramamak kabul edilemez. Ekim aktifse
   * kutu duruyor; onay beklenmiyorsa yalnız İptal gösteriliyor, çünkü
   * onaylanacak bir soru yok. */
  if (!aktif) {
    kutu.classList.add("gizli");
    $("#ekim-onay-iptal-secim").classList.add("gizli");
    return;
  }

  if (!onay) {
    $("#ekim-onay-adim").textContent = "ekim sürüyor";
    $("#ekim-onay-ilerleme").textContent = ekimIlerleme(e);
    // NE YAPTIĞINI YAZ. "Makine ilerliyor" hiçbir şey söylemiyordu;
    // kullanıcı ekrana bakıp makinenin hangi adımda olduğunu görebilmeli.
    $("#ekim-onay-soru").textContent = e.asama
      ? e.asama.charAt(0).toLocaleUpperCase("tr") + e.asama.slice(1) + "…"
      : (e.mesaj || "Makine ilerliyor…");
    $("#ekim-onay-gerekce").textContent =
      "Onay beklenmiyor. Durdurmak isterseniz İptal'e basın.";
    $("#ekim-onay-yer").innerHTML =
      e.pompa_acik ? "<b>Vakum pompası AÇIK.</b>" : "";
    // Onaylanacak bir soru yok; yalnız çıkış yolu gösteriliyor.
    $("#d-ekim-onayla").classList.add("gizli");
    $("#ekim-onay-iptal-secim").classList.add("gizli");
    $("#ekim-onay-dugmeler").classList.remove("gizli");
    kutu.classList.remove("gizli");
    return;
  }
  $("#d-ekim-onayla").classList.remove("gizli");

  $("#ekim-onay-adim").textContent =
    e.durum === "onay_uc" ? "uç durumu"
      : e.durum === "onay1" ? "1. onay · uç" : "2. onay · tohum";
  $("#ekim-onay-ilerleme").textContent = ekimIlerleme(e);
  $("#ekim-onay-soru").textContent = e.soru || "";
  $("#ekim-onay-gerekce").textContent = e.gerekce || "";

  /* ATLANANLAR. Seçimde türsüz nokta varsa ekim artık durmuyor; ama
   * kullanıcı ilk onayı vermeden ÖNCE neyin ekilip neyin atlandığını
   * görmeli, sonradan "6 seçmiştim, 3 ekilmiş" diye aramasın. */
  const atl = $("#ekim-onay-atlanan");
  if (atl) {
    const liste = e.atlanan || [];
    atl.classList.toggle("gizli", !liste.length);
    if (liste.length) {
      const adlar = liste.slice(0, 4).map((a) => a.ad).join(", ");
      atl.innerHTML = `<b>${e.toplam} bitki ekilecek</b> · `
        + `<b>${liste.length} türsüz nokta atlandı</b> (${kacisli(adlar)}`
        + (liste.length > 4 ? ` ve ${liste.length - 4} tane daha` : "")
        + ") — bunlar bitki değil, ızgara/referans noktası.";
    }
  }

  /* NEREDE DURDUĞU. Kullanıcı makineye bakarak onaylayacak ama hangi
   * haznenin ya da hangi bitkinin başında olduğunu bilmeli — hazneler
   * yan yana ve dışarıdan hangisinin s1 olduğu anlaşılmıyor.
   * Birinci onayda kafa HAZNENİN, ikincisinde HEDEFİN üstünde. */
  const k = e.konum || {};
  const say = (d) => (d == null ? "?" : Math.round(Number(d)));
  $("#ekim-onay-yer").innerHTML = k.ad
    ? `Kafa <b>${kacisli(k.ad)}</b> ${k.nerede === "hedef" ? "noktasının" : "haznesinin"}
       üstünde — X${say(k.x)} Y${say(k.y)} Z${say(k.z)}`
      + (e.hazne && e.tohum
        ? `<br>'${kacisli(e.hazne)}' haznesinden <b>${kacisli(e.tohum)}</b>`
          + (e.tur_ad ? ` (${kacisli(e.tur_ad)})` : "") + " noktasına"
        : "")
      + (e.pompa_acik ? "<br><b>Vakum pompası AÇIK.</b>" : "")
    : "";

  $("#ekim-onay-iptal-secim").classList.add("gizli");
  $("#ekim-onay-dugmeler").classList.remove("gizli");
  kutu.classList.remove("gizli");
}


async function ekimOnayYukle() {
  try { ekimOnayYaz(await apiIste("/api/ekim/onay")); }
  catch (h) { /* parola yoksa ya da uç yoksa sorun değil */ }
}

async function ekimOnayGonder(yol, govde) {
  const dugmeler = $$("#ekim-onay .dugme");
  dugmeler.forEach((d) => { d.disabled = true; });
  try {
    ekimOnayYaz(await apiIste(yol, {
      method: "POST", body: JSON.stringify(govde || {}),
    }));
  } catch (h) {
    gunluk(`✕ Ekim onayı: ${h.message}`, "hata");
    // Uç reddettiyse ekrandaki hâl artık güvenilmez: gerçeği geri okuyoruz.
    ekimOnayYukle();
  } finally {
    dugmeler.forEach((d) => { d.disabled = false; });
  }
}

function ekimOnayBagla() {
  const d = (kimlik, is) => { const e = $(kimlik); if (e) e.onclick = is; };
  /* ONAY, LİSTEDEKİ CEVABI TAŞIYOR.
   *
   * Eskiden liste ile onay düğmesi iki ayrı işti: kullanıcı listeden doğru
   * ucu seçip "Onayla, devam et"e bastığında kayıt değişmiyordu ve makine
   * eski (yanlış) inançla hareket ediyordu — olmayan bir ucun yuvasına
   * iniyordu. Kilit servosu ve varlık sensörü bağlı değilken tek doğrulama
   * kaynağı kullanıcı; verdiği cevabın GERÇEKTEN işlemesi gerekiyor. */
  d("#d-ekim-onayla", () => ekimOnayGonder("/api/ekim/onayla", {}));
  /* Onay beklenmiyorken İptal doğrudan yarıda kesiyor: seçenek sormanın
   * anlamı yok, çünkü "tohumu gözüne geri koy" makineyi hareket ettirir
   * ve tıkanmanın sebebi çoğu zaman makinenin zaten cevap vermemesi. */
  d("#d-ekim-iptal", () => {
    const e = S.ekimOnay;
    if (e && e.durum !== "onay2") {
      ekimOnayGonder("/api/ekim/iptal");
      return;
    }
    return ekimIptalSecim();
  });
  const ekimIptalSecim = () => {
    $("#ekim-onay-iptal-secim").classList.remove("gizli");
    $("#ekim-onay-dugmeler").classList.add("gizli");
  };
  d("#d-ekim-iptal-geri", () => ekimOnayGonder("/api/ekim/iptal", { kip: "geri_koy" }));
  d("#d-ekim-iptal-birak", () => ekimOnayGonder("/api/ekim/iptal", { kip: "birak" }));
  d("#d-ekim-iptal-vazgec", () => {
    $("#ekim-onay-iptal-secim").classList.add("gizli");
    $("#ekim-onay-dugmeler").classList.remove("gizli");
  });
}

/* Ekim ayarları: onay anahtarı ve iki süre. Süreler zaten koddaydı ama
 * kutusu yoktu — sahada vakumun tutmadığı görülünce değiştirilecek ilk
 * şey onlar. */
function ekimAyarYaz(a) {
  S.ekimAyar = a || {};
  const anahtar = $("#a-ekim-onay");
  const not = $("#ekim-ayar-durum");
  const uyari = $("#ekim-onay-uyari");
  if (!anahtar || !not) return;
  if (document.activeElement !== anahtar) anahtar.checked = !!a.onay_iste;
  const v = $("#ekim-vakum"), ds = $("#ekim-dusme");
  if (v && document.activeElement !== v) v.value = a.vakum_sn;
  if (ds && document.activeElement !== ds) ds.value = a.dusme_sn;


}

async function ekimAyarYukle() {
  try { ekimAyarYaz(await apiIste("/api/ekim/ayar")); }
  catch (h) { /* bölüm açılmamışsa sorun değil */ }
}


async function ekimAyarKaydet() {
  try {
    ekimAyarYaz(await apiIste("/api/ekim/ayar", {
      method: "POST",
      body: JSON.stringify({
        onay_iste: $("#a-ekim-onay").checked,
        vakum_sn: Number($("#ekim-vakum").value),
        dusme_sn: Number($("#ekim-dusme").value),
      }),
    }));
    gunluk("✓ Ekim ayarları kaydedildi", "ok");
  } catch (h) {
    gunluk(`✕ Ekim ayarları: ${h.message}`, "hata");
  }
}

/* GÖRÜNTÜ ÇÖZÜMLEME KALDIRILDI.
 *
 * Kamera kutusundaki tek tuşla çözümleme, maske katmanı, leke kutuları
 * ve Görüntü bölümü birlikte silindi; sunucu tarafı da (`goruntu.py`,
 * `tespit.py`, `filiz.py`, `bitkiolcum.py`, `gorus/`, `tanima.py`)
 * kaldırıldı. Mimari baştan kurulacak.
 *
 * Geriye kamera kartı, canlı akış ve kare arşivi kaldı.
 */

/* ------------------------------------------- yalnızca var olan sensörler */
// Panelde her zaman dört grafik ve beş kart göstermek, bağlı olmayan bir
// sensör için boş bir eksen çizmek demekti — "sensör bozuk mu, veri mi
// gelmiyor" sorusunu doğuran türden bir boşluk. Artık bir kanal ancak
// gerçekten değer ürettiğinde görünüyor.
//
// İşaret YAPIŞKAN: bir kez veri gelen kanal, sonraki okumada null dönse de
// gizlenmiyor. Aksi hâlde DHT'nin ara sıra atladığı bir okuma yüzünden kart
// gözden kaybolup geri gelir, panel titrer.