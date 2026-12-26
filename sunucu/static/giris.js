/* Giriş ekranı — açılış filmi ve formun ortaya çıkışı.
 *
 * Kimlik denetimi burada DEĞİL, `app.js`te. Bu dosya yalnız "film oynasın mı,
 * form ne zaman görünsün" sorusunu cevaplıyor.
 *
 * FİLM KİMSEYİ BEKLETMİYOR. Oturumu açık olan bu ekranı hiç görmüyor (panelde
 * durdurma düğmesi var). Film bir cihazda bir kez oynuyor; her dokunuş ya da
 * tuş geçiyor; başlamazsa, takılırsa ya da otomatik oynatma engelliyse form
 * doğrudan geliyor.
 *
 * GSAP YOK: gereken yalnız birkaç saydamlık geçişi, onu CSS yapıyor.
 */
(function () {
  "use strict";

  /* Dosya değişince `v` artırılmalı: sunucu bunları bir hafta önbellekte
     tutturuyor (main.py, TazeStatik). Dik ekranın
     ayrı çekimi var: yatay film kırpılınca robot kadrajdan çıkıyor. */
  const FILM = { yatay: "/statik/acilis/film-yatay.mp4?v=3", dikey: "/statik/acilis/film-dikey.mp4?v=2" };
  const GORULDU = "filiz_film_1";
  // Filmin kendi saniyeleri: damla yaprağa 6,0'da değiyor.
  const MARKA_SN = 5.9, FORM_SN = 6.55;
  const BASLAMA_MS = 4000, TAKILMA_MS = 1500;

  const $ = (s) => document.querySelector(s);
  let bitir = null;

  const filmYolu = () => FILM[matchMedia("(max-aspect-ratio: 1/1)").matches ? "dikey" : "yatay"];

  function oku(ad) { try { return localStorage.getItem(ad); } catch { return null; } }
  function yaz(ad) { try { localStorage.setItem(ad, "1"); } catch { /* gizli pencere */ } }

  function oynasinMi() {
    if (!filmYolu() || oku(GORULDU)) return false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    return !(navigator.connection && navigator.connection.saveData);
  }

  /** Filmi oynatır; form göründüğünde çözülür. Hiçbir durumda reddetmez. */
  function oynat() {
    if (bitir) return Promise.resolve();
    const kok = $("#giris"), film = $("#giris-film");
    return new Promise((coz) => {
      let sayac = 0, sonAn = -1, sonIlerleme = performance.now(), basladi = false;

      bitir = () => {
        if (!bitir) return;
        bitir = null;
        cancelAnimationFrame(sayac);
        kok.removeEventListener("click", gec);
        document.removeEventListener("keydown", gec, true);
        film.onerror = null;
        kok.classList.remove("film", "marka");
        // Film katmanı soluyor; bittikten sonra çözücü bellekte kalmasın.
        setTimeout(() => {
          if (bitir) return;                      // bu arada yeniden başlatıldı
          film.pause(); film.removeAttribute("src"); film.load();
        }, 1300);
        coz();
      };
      const gec = (o) => {
        if (o.type === "keydown" && ["Shift", "Control", "Alt", "Meta"].includes(o.key)) return;
        if (bitir) bitir();
      };
      const izle = (simdi) => {
        if (!bitir) return;
        const an = film.currentTime;
        if (an !== sonAn) {
          if (an > 0 && !basladi) { basladi = true; yaz(GORULDU); }
          sonAn = an; sonIlerleme = simdi;
        } else if (simdi - sonIlerleme > (basladi ? TAKILMA_MS : BASLAMA_MS)) { bitir(); return; }
        if (an >= MARKA_SN) kok.classList.add("marka");
        if (an >= FORM_SN || film.ended) { bitir(); return; }
        sayac = requestAnimationFrame(izle);
      };

      kok.classList.add("film");
      film.onerror = () => {
        // Sessiz geçilince "telefonda film yok"un sebebi bulunamıyordu.
        console.warn("Açılış filmi oynatılamadı:", film.error && film.error.message);
        if (bitir) bitir();
      };
      film.src = filmYolu();
      const s = film.play();
      if (s) s.catch((h) => {                     // ör. iPhone düşük güç modu
        if (!bitir) return;
        console.warn("Açılış filmi başlatılamadı:", h.name);
        bitir();
      });
      // Yeniden izlemeyi başlatan tıklama aynı anda filmi geçmesin.
      setTimeout(() => {
        if (!bitir) return;
        kok.addEventListener("click", gec);
        document.addEventListener("keydown", gec, true);
      }, 0);
      sayac = requestAnimationFrame(izle);
    });
  }

  async function ac(filmsiz) {
    const kok = $("#giris");
    kok.classList.remove("kapaniyor");
    kok.classList.add("acik");
    $("#giris-izle").classList.toggle("gizli", !!filmsiz || !filmYolu());
    if (!filmsiz && oynasinMi()) await oynat();
  }

  function kapat() {
    const kok = $("#giris");
    if (!kok.classList.contains("acik") || kok.classList.contains("kapaniyor")) return;
    if (bitir) bitir();
    kok.classList.add("kapaniyor");
    setTimeout(() => kok.classList.remove("acik", "kapaniyor"), 650);
  }

  $("#giris-izle").onclick = () => oynat();
  $("#giris-goster").onclick = (o) => {
    const p = $("#parola"), acik = p.type === "password";
    p.type = acik ? "text" : "password";
    o.currentTarget.textContent = acik ? "Gizle" : "Göster";
    o.currentTarget.setAttribute("aria-pressed", String(acik));
  };

  window.Giris = { ac, kapat, filmVar: () => !!filmYolu() };
})();
