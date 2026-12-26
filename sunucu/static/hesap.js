/* Hesap — parolamı unuttum, sıfırlama ekranı ve Ayarlar'daki Hesap bölümü.
 *
 * Giriş isteğinin kendisi `app.js`te, filmin akışı `giris.js`te. Burası
 * yalnız "hesabıma ulaşamıyorum" ve "hesabımı yönetiyorum" işleri.
 *
 * SIFIRLAMA JETONU ADRESİN `#` KISMINDA GELİYOR ve okunur okunmaz adresten
 * siliniyor: tarayıcı geçmişinde ya da ekran görüntüsünde kalmasın.
 */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const kacisli = (m) => String(m == null ? "" : m).replace(/[&<>"']/g,
    (h) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[h]));
  let jeton = "", postaHazir = false;

  async function iste(yol, govde) {
    let y;
    try {
      y = await fetch("/api/kimlik/" + yol, govde === undefined ? {} : {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(govde),
      });
    } catch { throw new Error("Sunucuya ulaşılamadı. Bağlantıyı denetleyip yeniden deneyin."); }
    let v = {};
    try { v = await y.json(); } catch { /* gövdesiz yanıt */ }
    if (!y.ok) throw new Error(typeof v.detail === "string" ? v.detail : `İşlem yapılamadı (hata ${y.status})`);
    return v;
  }

  /** Form gönderimini sarar: çift basmayı ve sessiz hatayı önler. */
  function bagla(form, hataKutu, is) {
    form.onsubmit = async (o) => {
      o.preventDefault();
      const d = form.querySelector('[type="submit"]');
      if (d.disabled) return;
      hataKutu.textContent = "";
      d.disabled = true;
      try { await is(); } catch (h) { hataKutu.textContent = h.message; } finally { d.disabled = false; }
    };
  }

  function yeniParola(a, b) {
    if (a.length < 12) throw new Error("Parola en az 12 karakter olmalı");
    if (a !== b) throw new Error("Parolalar eşleşmiyor");
    return a;
  }

  /* ------------------------------------------------------ giriş ekranı */
  function goster(ad) {
    ["giris-form", "unuttum-form", "sifirla-form"].forEach((f) =>
      document.getElementById(f).classList.toggle("gizli", f !== ad));
    $("#giris-izle").classList.toggle("gizli", ad !== "giris-form" || !window.Giris.filmVar());
    document.querySelectorAll("#giris .giris-hata").forEach((k) => { k.textContent = ""; });
    const ilk = document.querySelector(`#${ad} input:not([type="checkbox"])`);
    if (ilk && matchMedia("(pointer: fine)").matches) ilk.focus();
  }
  function bilgi(metin) { $("#giris-bilgi").textContent = metin || ""; }

  $("#d-unuttum").onclick = () => {
    bilgi("");
    $("#unuttum-eposta").value = $("#eposta").value;
    $("#unuttum-not").textContent = postaHazir
      ? "E-posta adresinizi yazın, yeni parola belirleme bağlantısını gönderelim."
      : "E-postayla sıfırlama bu makinede henüz kurulmamış. Parolanızı yönetici Pi'nin başında yenileyebilir.";
    $("#unuttum-alanlar").classList.toggle("gizli", !postaHazir);
    goster("unuttum-form");
  };
  document.querySelectorAll(".d-girise-don").forEach((d) => {
    d.onclick = () => { jeton = ""; goster("giris-form"); };
  });

  bagla($("#unuttum-form"), $("#unuttum-hata"), async () => {
    const e = $("#unuttum-eposta").value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error("Geçerli bir e-posta adresi girin");
    await iste("unuttum", { eposta: e });
    // Adresin kayıtlı olup olmadığı BİLEREK söylenmiyor.
    $("#unuttum-alanlar").classList.add("gizli");
    $("#unuttum-not").textContent = "Bu adres kayıtlıysa bağlantıyı gönderdik. 30 dakika geçerli. "
      + "Birkaç dakikada gelmezse istenmeyen kutusuna bakın.";
  });

  bagla($("#sifirla-form"), $("#sifirla-hata"), async () => {
    const p = yeniParola($("#sifirla-parola").value, $("#sifirla-tekrar").value);
    const s = await iste("sifirla", { jeton, parola: p });
    jeton = "";
    $("#sifirla-form").reset();
    try { localStorage.removeItem("farmbot_jeton"); } catch { /* gizli pencere */ }
    $("#eposta").value = s.eposta;
    goster("giris-form");
    bilgi("Parolanız değişti. Yeni parolanızla girin.");
    $("#parola").focus();
  });

  /** Adreste sıfırlama bağlantısı varsa ekranı hazırlar. -> true: film oynamasın. */
  async function sifirlamaVarsa() {
    const m = /^#sifirla=([\w-]{20,})$/.exec(location.hash);
    if (!m) return false;
    history.replaceState(null, "", location.pathname);
    jeton = m[1];
    let gecerli = false;
    try { gecerli = (await iste("sifirla-denetle", { jeton })).gecerli; }
    catch (h) { bilgi(h.message); return true; }
    if (gecerli) goster("sifirla-form");
    else {
      jeton = "";
      bilgi("Bağlantının süresi dolmuş ya da daha önce kullanılmış. Yeni bir bağlantı isteyin.");
    }
    return true;
  }

  function ayarla(ben) {
    postaHazir = !!ben.sifirlama;
    ["#hatirla-satir", "#eposta-alan"].forEach((s) => $(s).classList.toggle("gizli", !ben.hesap_var));
  }

  /* --------------------------------------------------- Ayarlar › Hesap */
  const ROL = { izleyici: "İzleyici", operator: "Operatör", yonetici: "Yönetici" };

  function kur() {
    const kap = $("#hesap-bolum");
    if (!kap) return;
    kap.innerHTML = `
      <section class="bolum" id="bolum-hesap">
        <div class="bolum-ust">
          <button class="bolum-bas" aria-expanded="true" type="button">
            <svg class="ikon ok"><use href="#i-ok"/></svg>
            <span class="bolum-ad">Hesap</span>
            <span class="bolum-not" id="hs-ozet"></span>
          </button>
        </div>
        <div class="bolum-govde">
          <div id="hs-yok" class="ikincil gizli">Bu makinede henüz hesap açılmamış; panel tek parolayla çalışıyor.</div>
          <div id="hs-icerik" class="hs-icerik gizli">
            <button class="dugme" type="button" id="d-hs-cikis">Çıkış yap</button>
            <div>
              <h4 class="hs-baslik">Açık oturumlar</h4>
              <ul class="hs-liste" id="hs-oturumlar"></ul>
              <button class="dugme" type="button" id="d-hs-digerleri">Diğer oturumları kapat</button>
            </div>
            <form id="hs-parola-form" class="hs-form" novalidate>
              <h4 class="hs-baslik">Parolayı değiştir</h4>
              <input type="email" id="hs-kullanici" autocomplete="username" class="gizli" tabindex="-1" aria-hidden="true">
              <div class="alan"><label for="hs-eski">Mevcut parola</label>
                <input type="password" id="hs-eski" autocomplete="current-password"></div>
              <div class="alan"><label for="hs-yeni">Yeni parola (en az 12 karakter)</label>
                <input type="password" id="hs-yeni" autocomplete="new-password"></div>
              <div class="alan"><label for="hs-tekrar">Yeni parola, tekrar</label>
                <input type="password" id="hs-tekrar" autocomplete="new-password"></div>
              <button class="dugme birincil" type="submit">Parolayı değiştir</button>
            </form>
            <form id="hs-kurtarma-form" class="hs-form" novalidate>
              <h4 class="hs-baslik">Kurtarma e-postası</h4>
              <p class="ikincil" id="hs-kurtarma-not"></p>
              <div class="alan"><label for="hs-kurtarma">E-posta</label>
                <input type="email" id="hs-kurtarma" autocomplete="off"></div>
              <div class="alan"><label for="hs-kurtarma-parola">Mevcut parola</label>
                <input type="password" id="hs-kurtarma-parola" autocomplete="current-password"></div>
              <button class="dugme" type="submit">Kaydet</button>
            </form>
          </div>
          <p class="hs-sonuc" id="hs-sonuc" role="status"></p>
          <p class="hata-yazi" id="hs-hata" role="alert"></p>
        </div>
      </section>`;

    $("#d-hs-cikis").onclick = () => dene(async () => {
      await iste("cikis", {});
      try { localStorage.removeItem("farmbot_jeton"); } catch { /* gizli pencere */ }
      location.reload();
    });
    $("#d-hs-digerleri").onclick = () => dene(async () => {
      const s = await iste("oturum-sonlandir", { digerleri: true });
      await yukle();
      sonuc(s.kapanan ? `${s.kapanan} oturum kapatıldı.` : "Başka açık oturum yok.");
    });
    $("#hs-oturumlar").onclick = (o) => {
      const id = o.target.dataset && o.target.dataset.id;
      if (id) dene(async () => { await iste("oturum-sonlandir", { id }); await yukle(); sonuc("Oturum kapatıldı."); });
    };
    bagla($("#hs-parola-form"), $("#hs-hata"), async () => {
      sonuc("");
      const yeni = yeniParola($("#hs-yeni").value, $("#hs-tekrar").value);
      await iste("parolam", { eski: $("#hs-eski").value, yeni });
      $("#hs-parola-form").reset();
      await yukle();
      sonuc("Parola değişti. Diğer cihazlardaki oturumlar kapatıldı.");
    });
    bagla($("#hs-kurtarma-form"), $("#hs-hata"), async () => {
      sonuc("");
      await iste("kurtarma", { adres: $("#hs-kurtarma").value.trim(), eski: $("#hs-kurtarma-parola").value });
      $("#hs-kurtarma-parola").value = "";
      await yukle();
      sonuc("Kurtarma e-postası kaydedildi.");
    });
  }

  function sonuc(m) { $("#hs-sonuc").textContent = m || ""; if (m) $("#hs-hata").textContent = ""; }
  async function dene(is) {
    sonuc(""); $("#hs-hata").textContent = "";
    try { await is(); } catch (h) { $("#hs-hata").textContent = h.message; }
  }

  function cihazAdi(ua) {
    const u = ua || "";
    const t = /Edg\//.test(u) ? "Edge" : /OPR\//.test(u) ? "Opera" : /SamsungBrowser/.test(u) ? "Samsung Internet"
      : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "";
    const s = /Android/.test(u) ? "Android" : /iPhone|iPad/.test(u) ? "iPhone/iPad" : /Windows/.test(u) ? "Windows"
      : /Mac OS X/.test(u) ? "Mac" : /Linux/.test(u) ? "Linux" : "";
    return [t, s].filter(Boolean).join(" · ") || "Bilinmeyen cihaz";
  }
  const tarih = (ts) => new Date(ts * 1000).toLocaleString("tr-TR",
    { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  async function yukle() {
    let h;
    try { h = await iste("hesabim"); }
    catch (hata) {
      // 401: eski tek parolayla girilmiş, hesap yok.
      $("#hs-icerik").classList.add("gizli");
      $("#hs-yok").classList.toggle("gizli", hata.message !== "Giriş gerekli");
      if (hata.message !== "Giriş gerekli") $("#hs-hata").textContent = hata.message;
      return;
    }
    $("#hs-yok").classList.add("gizli");
    $("#hs-icerik").classList.remove("gizli");
    $("#hs-ozet").textContent = `${h.eposta} · ${ROL[h.rol] || h.rol}`;
    $("#hs-kullanici").value = h.eposta;
    if (document.activeElement !== $("#hs-kurtarma")) $("#hs-kurtarma").value = h.kurtarma;
    $("#hs-kurtarma-not").textContent = (h.kurtarma
      ? "Parola sıfırlama bağlantısı bu adrese gider."
      : `Boşsa bağlantı ${h.eposta} adresine gider. O kutuya erişemiyorsanız başka bir adres yazın.`)
      + (h.posta_hazir ? "" : " Makinede e-posta gönderimi henüz kurulmamış.");
    $("#hs-oturumlar").innerHTML = h.oturumlar.map((o) => `
      <li><span><b>${kacisli(cihazAdi(o.cihaz))}</b>${o.bu ? " (bu cihaz)" : ""}<br>
        <span class="ikincil">${kacisli(o.adres || "adres bilinmiyor")} · son kullanım ${kacisli(tarih(o.son_kullanim))}</span></span>
        ${o.bu ? "" : `<button class="dugme kucuk" type="button" data-id="${kacisli(o.id)}">Kapat</button>`}</li>`).join("");
    $("#d-hs-digerleri").classList.toggle("gizli", h.oturumlar.length < 2);
  }

  kur();
  const nav = document.querySelector("nav.sekmeler");
  const bak = () => { if ($("#sayfa-ayarlar").classList.contains("etkin")) yukle(); };
  if (nav) nav.addEventListener("click", () => setTimeout(bak, 0));

  window.Hesap = { ayarla, sifirlamaVarsa, yukle: bak };
})();
