/* Yatak düzeni — panelin bir parçası.
 *
 * Noktalar, tepsi gözleri, ızgara üretimi, türsüz noktalar, bölgeler ve
 * dikim alanı. Hepsi yatağın neresinde ne olduğunu tanımlıyor.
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

async function noktalariYukle() {
  try {
    const govde = await apiIste("/api/noktalar");
    S.noktalar = govde.noktalar || [];
    noktalariCiz();
    // Bitkiler de bu depoda duruyor; 3B tarla görünümü aynı listeden besleniyor.
    if (window.Tarla) window.Tarla.noktalarDegisti();
  } catch (hata) {
    gunluk(`✕ Noktalar yüklenemedi: ${hata.message}`, "hata");
  }
}

function noktalariCiz() {
  const kutu = $("#nokta-liste");
  if (!S.noktalar.length) {
    // BOŞ DURUM: boş bir kutu değil, ne yapılacağı.
    kutu.innerHTML = '<p class="bos-durum">Henüz kayıtlı nokta yok.<br>' +
      'Makineyi bir yere götürün, üstteki kutuya bir ad yazıp ' +
      '<b>Konumu kaydet</b> deyin — o konum buraya düşer ve programlarda ' +
      'kullanılabilir.</p>';
    const ozet = $("#nokta-ozet");
    if (ozet) ozet.textContent = "";
    return;
  }
  const ozet = $("#nokta-ozet");
  if (ozet) ozet.textContent = `${S.noktalar.length} nokta`;
  kutu.innerHTML = S.noktalar.map((n, i) => {
    const disi = sinirDisi(n);
    // Satır eylemleri DÜZ düğme: bir listede on iki çerçeveli düğme, hepsi
    // asıl işmiş gibi duruyor ve göz nereye bakacağını bilmiyordu.
    return `<div class="satir${disi ? " sinir-disi" : ""}">
      <span class="ad">${n.tur ? "🌱 " : ""}${kacisli(n.ad)}</span>
      <span class="koordinat">X${sayi(n.x)} Y${sayi(n.y)} Z${sayi(n.z)}</span>
      ${disi ? `<span class="rozet-uyari" title="Bu nokta makinenin yumuşak sınırlarının dışında; hareket ajanda reddedilir. Kayıt silinmedi.">⚠ ${disi} sınır dışı</span>` : ""}
      <button class="ikon-dugme nokta-git" data-i="${i}" title="Bu noktaya git"${disi ? ` disabled data-sinir-disi="1"` : ""}>Git</button>
      <button class="ikon-dugme tehlike nokta-sil" data-i="${i}" title="Sil">
        <svg class="ikon"><use href="#i-kapat"/></svg></button>
    </div>`;
  }).join("");

  $$(".nokta-git").forEach((d) => {
    d.disabled = d.disabled || !S.ajanBagli;
    d.onclick = () => {
      const n = S.noktalar[Number(d.dataset.i)];
      komutGonder("git", { x: n.x, y: n.y, z: n.z });
    };
  });
  $$(".nokta-sil").forEach((d) => {
    d.onclick = async () => {
      const n = S.noktalar[Number(d.dataset.i)];
      try {
        const y = await apiIste(`/api/noktalar?ad=${encodeURIComponent(n.ad)}`, { method: "DELETE" });
        gunluk(`✓ '${n.ad}' silindi`, "ok");
        geriAlGoster(y.geri_al);
        await noktalariYukle();
      } catch (hata) {
        gunluk(`✕ Silinemedi: ${hata.message}`, "hata");
      }
    };
  });
}

/** Kullanıcının yazdığı isim doğrudan HTML'e giriyor; kaçırmadan basmak
 *  panelin kendi kendini bozmasına yol açardı. */
function kacisli(metin) {
  return String(metin).replace(/[&<>"']/g, (k) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[k]));
}

async function noktaKaydet() {
  const ad = $("#nokta-ad").value.trim();
  if (!ad) { gunluk("✕ Önce bir nokta adı yazın", "hata"); return; }
  const k = S.sonKonum;
  if (!k || k.x == null) { gunluk("✕ Konum bilinmiyor — PLC bağlı mı?", "hata"); return; }

  const govde = { ad, x: k.x, y: k.y, z: k.z };
  try {
    await apiIste("/api/noktalar", { method: "POST", body: JSON.stringify(govde) });
  } catch (hata) {
    if (hata.kod === 409) {
      // Üzerine yazmak veri kaybı; sormadan yapmıyoruz.
      if (!confirm(`'${ad}' zaten var. Üzerine yazılsın mı?`)) return;
      try {
        await apiIste("/api/noktalar", {
          method: "POST", body: JSON.stringify({ ...govde, ustune_yaz: true }),
        });
      } catch (ikinci) { gunluk(`✕ ${ikinci.message}`, "hata"); return; }
    } else {
      gunluk(`✕ ${hata.message}`, "hata");
      return;
    }
  }
  gunluk(`✓ '${ad}' kaydedildi: X${sayi(k.x)} Y${sayi(k.y)} Z${sayi(k.z)}`, "ok");
  $("#nokta-ad").value = "";
  await noktalariYukle();
}

/* ----------------------------------------------------- fidelik tepsisi
 *
 * Gözlü bir dikim alanının gözleri. Koordinatlar BURADA YAZILMIYOR:
 * tepsi bir kez parametrik tanımlanıyor (ilk göz, aralık, satır×sütun)
 * ve `dikim.gozler` hesaplıyor. 32 gözü elle yazmak hem uzun sürer hem
 * yanlış olur.
 *
 * Gözdeki bitki SIRADAN BİR BİTKİ: farkı `tepsi` + `goz` alanlarını
 * taşıması. İkinci bir "göz kaydı" kavramı açmadık — açsaydık ekim,
 * sulama, eğriler ve 3B sahne ikisini birden bilmek zorunda kalırdı.
 *
 * Numaralar GEOMETRİK, yani kalıcı: `p7` "yedinci kayıt" değil, "birinci
 * satır yedinci sütun". Bir gözü boşaltmak ötekileri kaydırmıyor.
 */
const GOZ_RENK = {
  bos: "gz-bos", planlandi: "gz-plan", ekildi: "gz-ekildi", sulandi: "gz-sulandi",
};
const GOZ_ETIKET = {
  bos: "boş", planlandi: "planlandı", ekildi: "ekildi", sulandi: "sulandı",
};

function tepsiSecili() {
  const ad = ($("#tepsi-secim") || {}).value || "";
  return (S.tepsiler || []).find((t) => t.alan === ad) || (S.tepsiler || [])[0] || null;
}

function tepsiCiz() {
  const izgara = $("#tepsi-izgara");
  const yok = $("#tepsi-yok");
  const arac = $("#tepsi-arac");
  const ozet = $("#tepsi-ozet");
  if (!izgara) return;

  const liste = S.tepsiler || [];
  // Tepsi seçim listesi — birden çok gözlü kap olabilir.
  const sec = $("#tepsi-secim");
  const onceki = sec.value;
  sec.innerHTML = liste.map((t) =>
    `<option value="${kacisli(t.alan)}">${kacisli(t.alan)}</option>`).join("");
  if (onceki && liste.some((t) => t.alan === onceki)) sec.value = onceki;

  if (!liste.length) {
    izgara.innerHTML = "";
    arac.classList.add("gizli");
    if (ozet) ozet.textContent = "tanımsız";
    yok.innerHTML = "Gözlü tepsi tanımlı değil.<br>"
      + "Ayarlar → Dikim alanları'ndan bir alanın zeminini "
      + "<b>Gözlü fidelik tepsisi</b> yapın.";
    yok.classList.remove("gizli");
    return;
  }
  yok.classList.add("gizli");
  arac.classList.remove("gizli");

  const t = tepsiSecili();
  if (ozet) ozet.textContent = `${t.dolu}/${t.toplam} göz dolu`;

  /* GÖZLER YUVARLAK DELİK. Tepsinin kendisi öyle görünüyor ve ekrandaki
   * dizilim makinedekiyle AYNI: satırlar Y'de, sütunlar X'te. Boş göz
   * koyu; içinde bitki varsa türün simgesi duruyor, yani göze bakınca
   * ne ekildiği okunuyor. */
  const turler = (window.Tarla && Tarla.turler && Tarla.turler()) || {};
  izgara.style.setProperty("--sutun", t.sutun || 1);
  izgara.innerHTML = (t.gozler || []).map((g) => {
    const tur = turler[g.tur] || null;
    const secili = (S.tepsiSecim || []).includes(g.goz);
    const ic = g.durum === "bos" ? "" : kacisli((tur && tur.icon) || "🌱");
    return `<button type="button" class="gz ${GOZ_RENK[g.durum] || "gz-bos"}${
      secili ? " secili" : ""}" data-goz="${kacisli(g.goz)}"
      title="${kacisli(g.goz)} · ${GOZ_ETIKET[g.durum]} · X${Math.round(g.x)} Y${Math.round(g.y)}">
      <span class="gz-ic">${ic}</span>
      <span class="gz-no">${kacisli(g.goz)}</span>
    </button>`;
  }).join("");

  $$("#tepsi-izgara .gz").forEach((d) => {
    d.onclick = (o) => {
      const goz = d.dataset.goz;
      const c = new Set(S.tepsiSecim || []);
      // Ctrl/Shift olmadan tek seçim: çoklu seçim ısrarla tıklamayı
      // gerektirseydi 32 gözlük bir tepside sabır sınavı olurdu.
      if (o.ctrlKey || o.metaKey || o.shiftKey) {
        if (c.has(goz)) c.delete(goz); else c.add(goz);
      } else if (c.has(goz) && c.size === 1) {
        c.clear();
      } else {
        c.clear(); c.add(goz);
      }
      S.tepsiSecim = [...c];
      tepsiCiz();
      tepsiKartYaz();
    };
  });
  tepsiKartYaz();
  tepsiKaymaYaz();
}

/** Seçili gözün kartı: ne olduğu, koordinatı ve oraya gitme düğmesi. */
function tepsiKartYaz() {
  const kart = $("#tepsi-kart");
  if (!kart) return;
  const t = tepsiSecili();
  const secim = S.tepsiSecim || [];
  if (!t || !secim.length) { kart.classList.add("gizli"); return; }
  if (secim.length > 1) {
    kart.innerHTML = `<b>${secim.length} göz seçili</b>
      <div class="alt-not">${kacisli(secim.slice(0, 12).join(", "))}${
        secim.length > 12 ? "…" : ""}</div>`;
    kart.classList.remove("gizli");
    return;
  }
  const g = (t.gozler || []).find((x) => x.goz === secim[0]);
  if (!g) { kart.classList.add("gizli"); return; }
  const turler = (window.Tarla && Tarla.turler && Tarla.turler()) || {};
  const tur = turler[g.tur];
  const zaman = (ts) => new Date(ts * 1000).toLocaleString("tr-TR");
  kart.innerHTML = `<div class="tepsi-kart-bas">
      <b>${kacisli(g.goz)}</b>
      <span class="gz-rozet ${GOZ_RENK[g.durum]}">${GOZ_ETIKET[g.durum]}</span>
      <span class="esnek"></span>
      <button class="dugme kucuk" id="d-tepsi-git">Git</button>
    </div>
    <div class="alt-not">Satır ${g.satir} · sütun ${g.sutun} ·
      <b>X${g.x.toFixed(1)} Y${g.y.toFixed(1)}</b>${
      t.toprak_z != null ? ` · yüzey Z${Number(t.toprak_z).toFixed(0)}` : ""}</div>`
    + (g.bitki
      ? `<div class="alt-not">${kacisli((tur && tur.icon) || "🌱")}
           <b>${kacisli((tur && tur.name_tr) || g.tur || "tür belirsiz")}</b>
           · kayıt: ${kacisli(g.bitki)}</div>`
        + (g.ekim ? `<div class="alt-not">Ekildi: ${zaman(g.ekim)}</div>`
                  : `<div class="alt-not">Henüz ekilmedi — ekim listesinde.</div>`)
        + (g.sulama_ts
          ? `<div class="alt-not" title="Sulama komutunun gittiği an. Akış sensörü yok; suyun düştüğü ölçülmüyor.">
               Sulama başlatıldı: ${zaman(g.sulama_ts)}</div>` : "")
      : `<div class="alt-not">Göz boş.</div>`);
  kart.classList.remove("gizli");
  const git = $("#d-tepsi-git");
  if (git) git.onclick = () => komutGonder("git", { x: g.x, y: g.y });
}

function tepsiKaymaYaz() {
  const t = tepsiSecili();
  const sec = $("#tk-goz");
  if (!t || !sec) return;
  const onceki = sec.value;
  sec.innerHTML = (t.gozler || []).map((g) =>
    `<option value="${kacisli(g.goz)}">${kacisli(g.goz)}</option>`).join("");
  if (onceki && (t.gozler || []).some((g) => g.goz === onceki)) sec.value = onceki;
  const k = t.tepsi || {};
  const not = $("#tk-mevcut");
  if (not) {
    not.textContent = (k.kayma_x || k.kayma_y)
      ? `Şu anki kayma: X${Number(k.kayma_x || 0).toFixed(1)} `
        + `Y${Number(k.kayma_y || 0).toFixed(1)} mm`
      : "Şu anda kayma uygulanmıyor.";
  }
}

async function tepsiYukle() {
  try {
    const y = await apiIste("/api/tepsi");
    S.tepsiler = y.tepsiler || [];
    // Artık var olmayan gözler seçili kalmasın.
    const t = tepsiSecili();
    const varOlan = new Set((t ? t.gozler : []).map((g) => g.goz));
    S.tepsiSecim = (S.tepsiSecim || []).filter((g) => varOlan.has(g));
    tepsiCiz();
  } catch (h) { /* parola yoksa sorun değil */ }
}

/** Seçili gözlere bitki koyar ya da gözleri boşaltır. */
async function tepsiGozYaz(bosalt) {
  const t = tepsiSecili();
  const secim = S.tepsiSecim || [];
  if (!t) return;
  if (!secim.length) { gunluk("Önce göz seçin", "uyari"); return; }
  const tur = ($("#tepsi-tur") || {}).value || "";
  try {
    const y = await apiIste("/api/tepsi/goz", {
      method: "POST",
      body: JSON.stringify({ alan: t.alan, gozler: secim, tur, bosalt }),
    });
    gunluk(bosalt
      ? `✓ ${y.bosaltilan} göz boşaltıldı`
      : `✓ ${secim.length} göze kondu (${y.eklendi} yeni, ${y.guncellendi} güncellendi)`,
      "ok");
    // Boşaltma bir SİLME: 30 saniyelik geri alma çubuğu burada da
    // çalışsın — yanlış gözü boşaltmak kolay.
    if (bosalt && y.geri_al) geriAlGoster(y.geri_al);
    await tepsiYukle();
    await noktalariYukle();
  } catch (h) {
    gunluk(`✕ ${h.message}`, "hata");
  }
}

/** Seçili gözlerdeki bitkilerle toplu işlem — ekim ya da sulama.
 *  AYNI uç noktayı kullanıyor: gözdeki bitki sıradan bir bitki ve
 *  mevcut akış (uç al, hazne, onaylar, home) aynen işliyor. */
async function tepsiTopluIslem(islem) {
  const t = tepsiSecili();
  const secim = S.tepsiSecim || [];
  if (!t || !secim.length) { gunluk("Önce göz seçin", "uyari"); return; }
  const adlar = (t.gozler || [])
    .filter((g) => secim.includes(g.goz) && g.bitki).map((g) => g.bitki);
  if (!adlar.length) {
    gunluk("Seçili gözlerde bitki yok — önce türü seçip 'gözlere koy' deyin",
           "uyari");
    return;
  }
  const govde = { islem, noktalar: adlar };
  /* SURE GONDERILMIYOR: burada sabit 3 saniye vardi ve tepsideki fidenin
   * turune ayarlanmis sulama suresini eziyordu. Sunucu her bitkiyi kendi
   * ezme zincirinden cozuyor; ayar yoksa yine 3 saniye. */
  try {
    const y = await apiIste("/api/toplu", {
      method: "POST", body: JSON.stringify(govde),
    });
    /* AJANIN REDDİ 200 İLE GELİYOR. Sunucunun `komut_gonder`i ajanın
     * `{ok:false, mesaj}` yanıtını olduğu gibi döndürüyor; `ok`a
     * bakmadan "iyi" diye yazmak, başlamamış bir işi başlamış
     * göstermek oluyordu. Sahada görülen buydu: uç konumu
     * bilinmiyorken sulama reddedildi ve ret satırı günlükte başarı
     * satırı gibi, ✕ almadan göründü. */
    if (y && y.ok === false) {
      gunluk(`✕ ${y.mesaj || "Başlatılamadı"}`, "hata");
      return;
    }
    gunluk(y.mesaj || `${adlar.length} göz için başlatıldı`, "iyi");
    await tepsiYukle();
  } catch (h) {
    gunluk(`✕ ${h.message}`, "hata");
  }
}

async function tepsiKaymaGonder() {
  const t = tepsiSecili();
  if (!t) return;
  const x = $("#tk-x").value, y = $("#tk-y").value;
  if (x === "" || y === "") {
    gunluk("Ölçülen X ve Y gerekiyor", "uyari");
    return;
  }
  try {
    const s = await apiIste("/api/tepsi/kayma", {
      method: "POST",
      body: JSON.stringify({ alan: t.alan, goz: $("#tk-goz").value,
                             x: Number(x), y: Number(y) }),
    });
    gunluk(`✓ '${t.alan}' hizalandı: X${s.kayma_x.toFixed(1)} `
      + `Y${s.kayma_y.toFixed(1)} mm`
      + (s.tasinan ? ` · ${s.tasinan} bitki taşındı` : ""), "ok");
    S.dikim = s.alanlar || S.dikim;
    dikimCiz(S.dikim);
    await tepsiYukle();
    await noktalariYukle();
  } catch (h) {
    gunluk(`✕ Hizalama: ${h.message}`, "hata");
  }
}

/* ------------------------------------------------------ ekim noktaları
 *
 * İki kip, tek uç nokta. Izgara düzenli dizilim üretiyor; koordinat
 * listesi kullanıcının tek tek yazdığı noktaları. İkincisi çünkü her
 * ekim düzenli bir ızgaraya oturmuyor ve fazla noktaları sonradan
 * silmek, istenen üçünü yazmaktan zor.
 *
 * TÜR BURADA SORULUYOR. Türsüz üretilen noktalar ekimde "türü yazılı
 * değil" diye reddediliyordu; kullanıcı 12 noktayı tek tek düzenlemek
 * zorunda kalıyordu. Üretirken sormak tek bir alan.
 */
function izgaraGirdisi() {
  // Z formda yok: tarla tasarımcısındaki bitkilerle aynı kural geçerli —
  // nokta güvenli taşıma yüksekliğine yazılıyor ki "git" dendiğinde uç
  // toprağa dalmasın. Ekim derinliği ayrı bir bilgi ve türde duruyor.
  //
  // IZGARA KİPİ KALDIRILDI. Düzenli dizilim artık tepsinin işi: ürettiği
  // noktalar kalıcı, numaralı ve tepsiyle birlikte hizalanıyor. Burada
  // yalnız DÜZ TOPRAK için serbest koordinat girme kaldı — ikisi
  // çakışmıyor ve iki paralel mekanizma değil.
  return {
    kip: "liste",
    tur: ($("#iz-tur") || {}).value || "",
    z: S.guvenliZ == null ? 340 : S.guvenliZ,
    onek: $("#iz-onek").value.trim() || "s",
    // Satırları OLDUĞU GİBİ gönderiyoruz; ayrıştırma sunucuda, tek
    // yerde. Panelde ikinci bir ayrıştırıcı olsaydı ikisi ayrışabilirdi.
    noktalar: ($("#iz-liste").value || "")
      .split("\n").map((s2) => s2.trim()).filter(Boolean),
  };
}

/** Tür listesi + "tür seçilmedi" uyarısı. */
function izgaraTurYaz() {
  // Tepsinin tür listesi de aynı katalogdan ve aynı anda doluyor.
  const tsec = $("#tepsi-tur");
  if (tsec) {
    const o = tsec.value;
    tsec.innerHTML = tohumSecenekleri(o);
  }
  const sec = $("#iz-tur");
  if (!sec) return;
  const onceki = sec.value;
  sec.innerHTML = tohumSecenekleri(onceki);
  const uyari = $("#iz-tur-uyari");
  if (uyari) {
    // Sebebi ekimden ÖNCE söylüyoruz: kullanıcı 12 nokta üretip sonra
    // "neden ekilmediler" diye aramasın.
    uyari.textContent = sec.value
      ? "" : "Tür seçilmedi — bu noktalar BİTKİ olmayacak ve ekimde "
             + "atlanacaklar (ekimi durdurmazlar). Türü sonradan da "
             + "verebilirsiniz.";
    uyari.classList.toggle("gizli", !!sec.value);
  }
}

async function izgaraOnizle() {
  const kutu = $("#izgara-onizleme");
  try {
    const o = await apiIste("/api/izgara/onizle", {
      method: "POST", body: JSON.stringify(izgaraGirdisi()),
    });
    S.izgaraHazir = true;

    const uyarilar = [];
    if (o.sinir_disi.length) {
      uyarilar.push(`<div class="rozet-uyari" style="display:inline-block;margin-top:8px">
        ⚠ ${o.sinir_disi.length} nokta sınır dışı: ${kacisli(o.sinir_disi.slice(0, 6).map((s) => s.ad).join(", "))}${o.sinir_disi.length > 6 ? "…" : ""}
        — üretilecek ve işaretlenecek, hareket ajanda reddedilir</div>`);
    }
    if (o.ustune_yazilacak.length) {
      uyarilar.push(`<div class="rozet-uyari" style="display:inline-block;margin-top:8px">
        ⚠ ${o.ustune_yazilacak.length} mevcut noktanın ÜZERİNE yazılacak:
        ${kacisli(o.ustune_yazilacak.slice(0, 6).join(", "))}${o.ustune_yazilacak.length > 6 ? "…" : ""}</div>`);
    }
    if (o.sinir_bilinmiyor) {
      uyarilar.push(`<div class="rozet-uyari" style="display:inline-block;margin-top:8px">
        ⚠ Ajan bağlı değil — sınır denetimi yapılamadı</div>`);
    }

    // Örnek nokta listesi bilerek yok: kaç nokta üretileceği ve sorunlu
    // olanların hangileri olduğu karar için yeterli, ilk dört koordinatı
    // okumak değil. Noktaların tamamı zaten Uygula'dan sonra listede.
    const ilk = o.noktalar[0], son = o.noktalar[o.noktalar.length - 1];
    kutu.innerHTML = `<b>${o.toplam}</b> nokta üretilecek` +
      (o.sinir_disi.length ? `, <b>${o.sinir_disi.length}</b> tanesi sınır dışı` : ", hepsi sınırlar içinde") +
      (ilk ? ` — <b>${kacisli(ilk.ad)}</b> (X${sayi(ilk.x)} Y${sayi(ilk.y)}) ile ` +
             `<b>${kacisli(son.ad)}</b> (X${sayi(son.x)} Y${sayi(son.y)}) arası, Z${sayi(ilk.z)}` : "") +
      `.${uyarilar.join("")}`;
    kutu.classList.remove("gizli");
    $("#d-izgara-uygula").classList.remove("gizli");
  } catch (hata) {
    kutu.innerHTML = `<span style="color:#ffb4b4">✕ ${kacisli(hata.message)}</span>`;
    kutu.classList.remove("gizli");
    $("#d-izgara-uygula").classList.add("gizli");
  }
}

async function izgaraUygula() {
  try {
    const o = await apiIste("/api/izgara/uygula", {
      method: "POST", body: JSON.stringify(izgaraGirdisi()),
    });
    const tur = ($("#iz-tur") || {}).value || "";
    gunluk(`✓ ${o.eklendi} yeni, ${o.guncellendi} güncellendi (toplam ${o.toplam})`
      + (tur ? ` · tür yazıldı`
             : " · TÜRSÜZ — bunlar bitki değil, ekimde atlanırlar"),
      tur ? "ok" : "uyari");
    $("#izgara-onizleme").classList.add("gizli");
    $("#d-izgara-uygula").classList.add("gizli");
    await noktalariYukle();
  } catch (hata) {
    gunluk(`✕ Izgara uygulanamadı: ${hata.message}`, "hata");
  }
}

/* ------------------------------------------ türsüz nokta temizliği
 *
 * NEDEN VARLAR. Bitkiler ve çıplak noktalar aynı depoda; ayıran tek şey
 * `tur` alanı. Bu üreteç türü ancak sonradan yazmaya başladı — ondan önce
 * üretilmiş ızgaralar türsüz kaldı ve aynı koordinatlara bitki eklenince
 * her bitkinin ALTINDA türsüz bir nokta oluştu. Ekranda bitki onları
 * örtüyor; kutu seçimi ikisini birden alıyor ve "6 bitki seçtim ama 12
 * seçili yazıyor" oradan geliyor.
 *
 * SİLMEK GÜVENLİ AMA KÖR DEĞİL. Yalnız bir bitkinin yarıçapı içinde
 * duranlar siliniyor; tek başına duran nokta bir referans/kalibrasyon
 * noktası olabilir ve ona dokunmuyoruz. Silme `/api/toplu` üzerinden
 * geçiyor, yani 30 saniye geri alınabiliyor.
 */
const TURSUZ = { son: null };

function tursuzYaz(y) {
  TURSUZ.son = y;
  const kutu = $("#tursuz-sonuc");
  const sec = $("#d-tursuz-sec");
  const sil = $("#d-tursuz-sil");
  if (!kutu) return;
  kutu.classList.remove("gizli");
  const ust = (y.ustuste || []).length;
  const yalniz = (y.yalniz || []).length;
  if (!y.toplam) {
    kutu.innerHTML = `<div class="alt-not">Türsüz nokta yok — kayıtlı
      ${y.bitki_sayisi} noktanın hepsinde tür yazılı.</div>`;
    if (sec) sec.classList.add("gizli");
    if (sil) sil.classList.add("gizli");
    return;
  }
  const ornek = (y.noktalar || []).filter((n) => n.bitki).slice(0, 6)
    .map((n) => `${kacisli(n.ad)} → ${kacisli(n.bitki)} (${n.uzaklik_mm} mm)`)
    .join("<br>");
  kutu.innerHTML = `<div class="alt-not">
    <b>${y.toplam}</b> türsüz nokta ·
    <b>${ust}</b> tanesi bir bitkinin altında (${y.yaricap_mm} mm içinde) ·
    <b>${yalniz}</b> tanesi tek başına.
    ${ust ? `<br><br>Bitkinin altında duranlar — silinecek olanlar:<br>${ornek}`
          + (ust > 6 ? `<br>… ve ${ust - 6} tane daha` : "") : ""}
    ${yalniz ? `<br><br>Tek başına duran ${yalniz} noktaya <b>dokunulmuyor</b>:
      referans ya da kalibrasyon noktası olabilirler.` : ""}
    </div>`;
  if (sec) sec.classList.toggle("gizli", !ust);
  if (sil) sil.classList.toggle("gizli", !ust);
}

async function tursuzTara() {
  try {
    tursuzYaz(await apiIste("/api/noktalar/tursuz"));
  } catch (h) {
    gunluk(`✕ Türsüz noktalar taranamadı: ${h.message}`, "hata");
  }
}

/** Bitki altındakileri haritada SEÇER — silmeden önce gözle görmek için. */
function tursuzSec() {
  const y = TURSUZ.son;
  if (!y || !(y.ustuste || []).length) return;
  if (!window.Tarla || !Tarla.secimeYaz) {
    gunluk("Harita hazır değil — Tarla sayfasını bir kez açın", "uyari");
    return;
  }
  // Süzgeç açıkken seçim boş kalırdı: bu noktaların hepsi türsüz.
  if (Tarla.yalnizBitki && Tarla.yalnizBitki()) Tarla.yalnizBitki(false);
  Tarla.secimeYaz(y.ustuste, false);
  gunluk(`${y.ustuste.length} türsüz nokta haritada seçildi — `
         + "Tarla sayfasında görebilir, çubuktan silebilirsiniz", "iyi");
}

async function tursuzSil() {
  const y = TURSUZ.son;
  if (!y || !(y.ustuste || []).length) return;
  try {
    const s = await apiIste("/api/toplu", {
      method: "POST",
      body: JSON.stringify({ islem: "sil", noktalar: y.ustuste }),
    });
    gunluk(`✓ ${(s.silinen || []).length} türsüz nokta silindi — `
           + "30 saniye geri alınabilir", "ok");
    geriAlGoster(s.geri_al);      // silme geri alınabilir olmalı
    await noktalariYukle();
    await tursuzTara();
  } catch (h) {
    gunluk(`✕ Silinemedi: ${h.message}`, "hata");
  }
}

/* ------------------------------------------------------------ yasak bölgeler */
// Bölgeler ajanda duruyor; panel yalnızca düzenleyici. Kaydetmek bir komut
// (bolge_kaydet) — sunucu kopya tutmuyor, ajan dosyaya yazıyor.
function bolgeleriCiz(bolgeler) {
  const kutu = $("#bolge-liste");
  if (!bolgeler.length) {
    kutu.innerHTML = '<p class="alt-not">Tanımlı bölge yok — hiçbir alan kısıtlı değil.</p>';
    return;
  }
  kutu.innerHTML = bolgeler.map((b, i) => `
    <div class="bolge" data-i="${i}">
      <div class="ust">
        <input class="b-ad" value="${kacisli(b.ad)}" placeholder="Bölge adı" maxlength="40">
        <label class="onay" title="Uç değiştirme dizisi sürerken bu bölge atlanır">
          <input type="checkbox" class="b-yuva"${b.yuva ? " checked" : ""}> yuva
        </label>
        <label class="onay" title="Kapalıyken bu bölge denetlenmez">
          <input type="checkbox" class="b-aktif"${b.aktif !== false ? " checked" : ""}> aktif
        </label>
        <button class="dugme b-sil" title="Bölgeyi sil">✕</button>
      </div>
      <div class="alan-izgara">
        <div class="alan"><label>X1</label><input type="number" class="b-x1" step="1" value="${b.x1}"></div>
        <div class="alan"><label>Y1</label><input type="number" class="b-y1" step="1" value="${b.y1}"></div>
        <div class="alan"><label>X2</label><input type="number" class="b-x2" step="1" value="${b.x2}"></div>
        <div class="alan"><label>Y2</label><input type="number" class="b-y2" step="1" value="${b.y2}"></div>
      </div>
      <div class="alan"><label>İzin koşulu</label>
        <input class="b-kosul" value="${kacisli(b.izin_kosulu || "")}"
               placeholder="boş bırakılırsa geçiş serbest"></div>
      ${b.uyari ? `<div class="rozet-uyari" style="display:block">
        ⚠ Koşul hatalı: ${kacisli(b.uyari)} — bu bölgedeki her hareket ENGELLENİR</div>` : ""}
    </div>`).join("");

  $$(".b-sil").forEach((d) => {
    d.onclick = () => {
      const liste = bolgeleriTopla();
      liste.splice(Number(d.closest(".bolge").dataset.i), 1);
      bolgeleriCiz(liste);
    };
  });
}

function bolgeleriTopla() {
  return $$("#bolge-liste .bolge").map((el) => ({
    ad: el.querySelector(".b-ad").value,
    x1: Number(el.querySelector(".b-x1").value),
    y1: Number(el.querySelector(".b-y1").value),
    x2: Number(el.querySelector(".b-x2").value),
    y2: Number(el.querySelector(".b-y2").value),
    izin_kosulu: el.querySelector(".b-kosul").value,
    yuva: el.querySelector(".b-yuva").checked,
    aktif: el.querySelector(".b-aktif").checked,
  }));
}

async function bolgeleriKaydet() {
  const sonuc = await komutGonder("bolge_kaydet", { bolgeler: bolgeleriTopla() });
  // Ajan doğrulanmış hâli geri gönderiyor: köşeler sıralanmış, koşul uyarısı
  // hesaplanmış. Kullanıcının gördüğü, kaydedilenle birebir aynı olsun.
  if (sonuc && sonuc.ok && sonuc.veri) {
    S.bolgeler = sonuc.veri.bolgeler;
    bolgeleriCiz(S.bolgeler);
  }
}

/* ----------------------------------------------------------- dikim alanları
 *
 * Yatakta toprağın gerçekten bulunduğu dikdörtgenler. Yasak bölgelerden iki
 * yerde ayrılıyor:
 *
 *   - Ajanda değil SUNUCUDA duruyorlar (bkz. sunucu/dikim.py): güvenlik
 *     kararı değil, veri geçerliliği kararı ve ajan kopukken de işlemeli.
 *     Bu yüzden `komutGonder` değil `apiIste` ile kaydediliyorlar.
 *   - Boş liste "kısıtlama yok" demek: alan tanımsızsa yatağın tamamı
 *     ekilebilir sayılıyor.
 */
function dikimCiz(alanlar) {
  const kutu = $("#dikim-liste");
  const ozet = $("#dikim-ozet");
  if (ozet) ozet.textContent = alanlar.length ? `${alanlar.length} alan` : "tanımsız";
  if (!alanlar.length) {
    kutu.innerHTML = '<p class="alt-not">Tanımlı dikim alanı yok — yatağın '
      + 'tamamı toprak sayılıyor ve her nokta kabul ediliyor.</p>';
    return;
  }
  kutu.innerHTML = alanlar.map((a, i) => {
    const t = a.tepsi || {};
    return `
    <div class="bolge" data-i="${i}">
      <div class="ust">
        <input class="da-ad" value="${kacisli(a.ad || "")}" placeholder="Alan adı" maxlength="40">
        <button class="dugme da-sil" title="Alanı sil">✕</button>
      </div>
      <div class="alan-izgara">
        <div class="alan"><label>X1</label><input type="number" class="da-x1" step="1" value="${a.x1}"></div>
        <div class="alan"><label>Y1</label><input type="number" class="da-y1" step="1" value="${a.y1}"></div>
        <div class="alan"><label>X2</label><input type="number" class="da-x2" step="1" value="${a.x2}"></div>
        <div class="alan"><label>Y2</label><input type="number" class="da-y2" step="1" value="${a.y2}"></div>
        <div class="alan" title="Boş bırakılırsa ajanın genel toprak_z değeri geçerli">
          <label>Toprak Z</label>
          <input type="number" class="da-z" step="0.1" placeholder="genel"
                 value="${a.toprak_z != null ? a.toprak_z : ""}"></div>
      </div>
      <div class="alt-not">${Math.abs(a.x2 - a.x1).toFixed(0)} × ${Math.abs(a.y2 - a.y1).toFixed(0)} mm</div>

      <!-- ZEMİN TİPİ. Kap 1 düz toprak, Kap 2 gözlü tepsi olabiliyor ve
           bu alanın kendi özelliği: üçüncü bir kap eklenince onun tipi de
           buradan seçiliyor, ayrı bir kavram öğrenmeye gerek yok. -->
      <div class="satir-8 alt-hizali">
        <div class="alan esnek-alan">
          <label>Zemin</label>
          <select class="da-tip">
            <option value="duz"${a.tip === "tepsi" ? "" : " selected"}>Düz toprak</option>
            <option value="tepsi"${a.tip === "tepsi" ? " selected" : ""}>Gözlü fidelik tepsisi</option>
          </select>
        </div>
      </div>
      <div class="da-tepsi ${a.tip === "tepsi" ? "" : "gizli"}">
        <p class="alt-not">Gözler TEK TEK girilmiyor: ilk gözün merkezi,
          gözler arası mesafe ve satır × sütun yeter, kalanı hesaplanır.
          Numaralar geometrik ve <b>kalıcı</b> — bir gözü boşaltmak
          ötekilerin numarasını kaydırmaz.</p>
        <div class="alan-izgara">
          <div class="alan"><label>1. göz X</label><input type="number" class="dt-x0" step="0.1" value="${t.x0 != null ? t.x0 : ""}"></div>
          <div class="alan"><label>1. göz Y</label><input type="number" class="dt-y0" step="0.1" value="${t.y0 != null ? t.y0 : ""}"></div>
          <div class="alan"><label>X aralığı</label><input type="number" class="dt-dx" step="0.1" value="${t.dx != null ? t.dx : ""}"></div>
          <div class="alan"><label>Y aralığı</label><input type="number" class="dt-dy" step="0.1" value="${t.dy != null ? t.dy : ""}"></div>
          <div class="alan"><label>Satır</label><input type="number" class="dt-satir" min="1" value="${t.satir || 4}"></div>
          <div class="alan"><label>Sütun</label><input type="number" class="dt-sutun" min="1" value="${t.sutun || 8}"></div>
          <div class="alan"><label>Önek</label><input type="text" class="dt-onek" maxlength="8" value="${kacisli(t.onek || "p")}"></div>
        </div>
        <div class="alt-not">${(t.satir || 0) * (t.sutun || 0)} göz ·
          ${kacisli(t.onek || "p")}1–${kacisli(t.onek || "p")}${(t.satir || 0) * (t.sutun || 0)}
          ${(t.kayma_x || t.kayma_y)
            ? `· kayma X${(t.kayma_x || 0).toFixed(1)} Y${(t.kayma_y || 0).toFixed(1)} mm`
            : "· kayma yok"}<br>
          <b>Toprak Z</b> burada gözün yüzeyi: ekim derinliği ondan ölçülüyor.</div>
      </div>
    </div>`;
  }).join("");

  // Zemin tipi değişince tepsi alanları görünüp kayboluyor. Yeniden
  // çizmiyoruz: kullanıcının yazdığı ama kaydetmediği sayılar silinirdi.
  $$("#dikim-liste .da-tip").forEach((sec) => {
    sec.onchange = () => {
      const kutu = sec.closest(".bolge").querySelector(".da-tepsi");
      if (kutu) kutu.classList.toggle("gizli", sec.value !== "tepsi");
    };
  });

  $$(".da-sil").forEach((d) => {
    d.onclick = () => {
      const liste = dikimTopla();
      liste.splice(Number(d.closest(".bolge").dataset.i), 1);
      dikimCiz(liste);
    };
  });
}

function dikimTopla() {
  return $$("#dikim-liste .bolge").map((el) => {
    const z = el.querySelector(".da-z").value;
    const a = {
      ad: el.querySelector(".da-ad").value,
      x1: Number(el.querySelector(".da-x1").value),
      y1: Number(el.querySelector(".da-y1").value),
      x2: Number(el.querySelector(".da-x2").value),
      y2: Number(el.querySelector(".da-y2").value),
    };
    // Boş metin sıfır DEĞİL: sıfır geçerli bir Z, boş "genel değeri kullan".
    if (z !== "") a.toprak_z = Number(z);
    a.tip = el.querySelector(".da-tip").value;
    if (a.tip === "tepsi") {
      const say = (sinif) => Number(el.querySelector(sinif).value);
      // KAYMA FORMDA YOK ve olmamalı: tek tek yazılan bir kayma, "bir göz
      // ölç, tepsi hizalansın" fikrini bozar. Kaydedilen değeri koruyoruz.
      const eski = (S.dikim || []).find((d) => d.ad === a.ad) || {};
      const ek = eski.tepsi || {};
      a.tepsi = {
        x0: say(".dt-x0"), y0: say(".dt-y0"),
        dx: say(".dt-dx"), dy: say(".dt-dy"),
        satir: say(".dt-satir"), sutun: say(".dt-sutun"),
        onek: el.querySelector(".dt-onek").value.trim() || "p",
        kayma_x: ek.kayma_x || 0, kayma_y: ek.kayma_y || 0,
      };
    }
    return a;
  });
}

async function dikimYukle() {
  try {
    const y = await apiIste("/api/dikim");
    S.dikim = y.alanlar || [];
    dikimCiz(S.dikim);
    const yz = $("#dikim-yuzey");
    if (yz) {
      yz.textContent = y.toprak_z != null
        ? `Genel toprak yüzeyi: Z${Number(y.toprak_z).toFixed(0)} mm (ajanın plc.toprak_z ayarı)`
        : "Genel toprak yüzeyi ajandan gelmedi — Z0 varsayılıyor";
    }
  } catch (h) { gunluk(`✕ Dikim alanları okunamadı: ${h.message}`, "hata"); }
}

async function dikimKaydet() {
  try {
    const y = await apiIste("/api/dikim", {
      method: "PUT", body: JSON.stringify({ alanlar: dikimTopla() }) });
    // Sunucu doğrulanmış hâli geri veriyor: köşeler sıralanmış, adlar
    // kırpılmış. Kullanıcının gördüğü kaydedilenle birebir aynı olsun.
    S.dikim = y.alanlar || [];
    dikimCiz(S.dikim);
    gunluk(S.dikim.length
      ? `✓ ${S.dikim.length} dikim alanı kaydedildi`
      : "✓ Dikim alanı kalmadı — yatağın tamamı geçerli", "ok");
    if (window.Tarla && Tarla.dikimDegisti) await Tarla.dikimDegisti();
  } catch (h) { gunluk(`✕ Dikim alanı kaydedilemedi: ${h.message}`, "hata"); }
}

/* ------------------------------------------------------------ uç değiştirme */