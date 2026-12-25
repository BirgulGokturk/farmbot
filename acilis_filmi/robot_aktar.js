/* Robotun geometrisini panelin KENDİ modelinden (makine.js) Blender'a taşır.
 *
 * Robot elle yeniden modellenmiyor: filmdeki makine ile paneldeki makine
 * aynı kaynaktan çıksın, ölçü değişince ikisi birden değişsin.
 *
 * Kullanım: node acilis_filmi/robot_aktar.js   ->  robot.json
 */
"use strict";
const fs = require("fs"), yol = require("path"), vm = require("vm");
const STATIK = yol.join(__dirname, "..", "sunucu", "static");
global.window = global;
global.self = global;
const THREE = require(yol.join(STATIK, "three.min.js"));
vm.runInThisContext(fs.readFileSync(yol.join(STATIK, "makine.js"), "utf8"));
window.FarmbotMakine.olcum(false);

// makine.js'teki koordinat sözleşmesinin ölçüleri: X kenarı 535, Y kenarı 630 mm.
const olcu = { w: 0.535, d: 0.63, rayY: 0.52 };
const m = window.FarmbotMakine.kur(THREE, olcu);

function dok(kok, bolum) {
  const cikti = [];
  kok.updateMatrixWorld(true);
  const ters = kok.matrixWorld.clone().invert();
  kok.traverse((n) => {
    if (!n.isMesh || n.name === "toprak-yuzey" || n === m.su) return;
    // Alt gruplar ayrı ayrı çıkıyor ki Blender'da eksenler ayrı oynatılabilsin.
    for (let p = n; p && p !== kok; p = p.parent)
      if (p !== kok && (p === m.kizak || p === m.sutun || p === m.ucKafa)) return;
    const mt = n.material;
    cikti.push({
      bolum, tur: n.geometry.type, olcu: n.geometry.parameters,
      matris: ters.clone().multiply(n.matrixWorld).elements.slice(),
      renk: [mt.color.r, mt.color.g, mt.color.b],
      metal: mt.metalness, puruz: mt.roughness, opaklik: mt.opacity,
    });
  });
  return cikti;
}
const parcalar = [].concat(dok(m.sabit, "sabit"), dok(m.portal, "portal"),
  dok(m.kizak, "kizak"), dok(m.sutun, "sutun"), dok(m.ucKafa, "ucKafa"));
const u = m.ucKafa.userData;
fs.writeFileSync(yol.join(__dirname, "robot.json"),
  JSON.stringify({ ...olcu, altY: u.altY, ustY: u.ustY, parcalar }, null, 1));
const say = {};
parcalar.forEach((p) => { const k = p.bolum + "/" + p.tur; say[k] = (say[k] || 0) + 1; });
console.log(say, "altY", u.altY, "ustY", u.ustY);
