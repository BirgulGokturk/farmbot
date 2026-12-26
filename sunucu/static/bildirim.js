/* Ayarlar › E-posta bildirimleri. Neyin ne zaman yollandığı `bildirim.py`de;
 * burası yalnız aç/kapat, adres ve deneme düğmesi. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const kap = $("#bildirim-bolum");
  if (!kap) return;
  kap.innerHTML = `
    <section class="bolum" id="bolum-bildirim">
      <div class="bolum-ust">
        <button class="bolum-bas" aria-expanded="true" type="button">
          <svg class="ikon ok"><use href="#i-ok"/></svg>
          <span class="bolum-ad">E-posta bildirimleri</span>
          <span class="bolum-not" id="bd-ozet"></span>
        </button>
      </div>
      <div class="bolum-govde">
        <p class="hata-yazi" id="bd-kurulum"></p>
        <form id="bd-form" class="hs-form" novalidate>
          <div id="bd-turler" class="bd-turler"></div>
          <div class="alan"><label for="bd-adres">Gönderilecek adres</label>
            <input type="email" id="bd-adres" autocomplete="email"></div>
          <div class="alan"><label for="bd-saat">Sabah özetinin saati</label>
            <select id="bd-saat">${Array.from({ length: 24 }, (_, i) =>
              `<option value="${i}">${String(i).padStart(2, "0")}:00</option>`).join("")}</select></div>
          <div class="satir-8">
            <button class="dugme birincil" type="submit">Kaydet</button>
            <button class="dugme" type="button" id="d-bd-dene">Deneme postası gönder</button>
          </div>
        </form>
        <p class="hs-sonuc" id="bd-sonuc" role="status"></p>
        <p class="hata-yazi" id="bd-hata" role="alert"></p>
      </div>
    </section>`;

  async function iste(yol, govde) {
    const j = encodeURIComponent((window.S && S.jeton) || localStorage.getItem("farmbot_jeton") || "");
    const y = await fetch(`/api/bildirim${yol}?jeton=${j}`, govde === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(govde) });
    const v = await y.json().catch(() => ({}));
    if (!y.ok) throw new Error(typeof v.detail === "string" ? v.detail : `İşlem yapılamadı (hata ${y.status})`);
    return v;
  }
  function yaz(v) {
    $("#bd-turler").innerHTML = "";
    Object.entries(v.turler).forEach(([k, ad]) => {
      const e = document.createElement("label"), i = document.createElement("input");
      i.type = "checkbox"; i.dataset.tur = k; i.checked = !!v.acik[k];
      e.append(i, " " + ad); $("#bd-turler").append(e);
    });
    $("#bd-adres").value = v.adres; $("#bd-adres").placeholder = v.alici;
    $("#bd-saat").value = String(v.saat);
    $("#bd-ozet").textContent = v.posta_hazir ? v.alici : "Kurulum gerekli";
    $("#bd-kurulum").textContent = v.posta_hazir ? v.hata
      : "Makinede e-posta gönderimi henüz kurulmamış; kurulana kadar bildirim gitmez.";
  }
  async function dene(is, tamam) {
    $("#bd-sonuc").textContent = ""; $("#bd-hata").textContent = "";
    try { const v = await is(); $("#bd-sonuc").textContent = tamam(v); }
    catch (h) { $("#bd-hata").textContent = h.message; }
  }
  const topla = () => ({
    adres: $("#bd-adres").value.trim(), saat: Number($("#bd-saat").value),
    acik: Object.fromEntries([...document.querySelectorAll("#bd-turler input")].map((i) => [i.dataset.tur, i.checked])),
  });
  $("#bd-form").onsubmit = (o) => {
    o.preventDefault();
    dene(async () => yaz(await iste("", topla())), () => "Kaydedildi.");
  };
  // Önce kaydediyor: ekranda yazan adres ile postanın gittiği adres ayrışmasın.
  $("#d-bd-dene").onclick = () => dene(async () => {
    yaz(await iste("", topla()));
    return iste("/dene", {});
  }, (v) => `Gönderildi: ${v.alici}`);

  const bak = () => {
    if ($("#sayfa-ayarlar").classList.contains("etkin"))
      iste("").then(yaz).catch((h) => { $("#bd-hata").textContent = h.message; });
  };
  const nav = $("nav.sekmeler");
  if (nav) nav.addEventListener("click", () => setTimeout(bak, 0));
  window.Bildirim = { yukle: bak };
})();
