/*
 * Simulation de milliers de vies par stratégie — node tools/simulate.js [nbVies]
 * Vérifie : pas de NaN, pas de fortune négative incontrôlée, pas de boucle infinie.
 */
"use strict";
const E = require("../src/services/gameEngine.js");

function soinsSiBesoin(s) {
  if (s.sante <= 3 && s.fortune > 5000) { E.actionSoin(s, "hopital"); return true; }
  if (s.sante <= 5 && s.fortune > 1000) E.actionSoin(s, "medicaments");
  return false;
}
function immobilierSiRiche(s) {
  if (s.fortune > 220000 && s.biens.length < 3 && s.quartier > 0) {
    E.acheterBien(s, s.fortune > 1200000 ? "maison" : "appartement");
    const b = s.biens[s.biens.length - 1];
    if (b) { E.lancerTravaux(s, s.biens.length - 1); }
  }
  s.biens.forEach((b, i) => { if (!b.loue && b.travauxRestants === 0) E.basculerLocation(s, i); });
}

const strategies = {
  "Finance prudente": (s) => {
    E.choisirBranche(s, s.envNiveau === 1 ? "rue" : "finance");
    while (!s.mort && s.age < 110) {
      if (soinsSiBesoin(s)) continue;
      immobilierSiRiche(s);
      if (s.branche === "rue") { // né en quartier dangereux : voler puis déménager dès que possible
        if (s.fortune > 4000 && s.quartier === 0) { E.actionDemenager(s, 2); continue; }
        E.actionVol(s); continue;
      }
      E.commencerAnneeFinance(s);
      while (s.appelEnCours) {
        E.resoudreAppel(s, { type: "verifier" });
        if (s.appelEnCours.qualite === "toxique") E.resoudreAppel(s, { type: "passer" });
        else E.resoudreAppel(s, { type: "vendre", produit: 0 });
      }
      E.finirAnneeFinance(s);
    }
    return s;
  },
  "Rue risquée": (s) => {
    E.choisirBranche(s, "rue");
    while (!s.mort && s.age < 110) {
      if (soinsSiBesoin(s)) continue;
      immobilierSiRiche(s);
      if (s.rang === 0) E.actionVol(s);
      else if (s.rang === 1) E.actionVente(s, "afond");
      else if (s.age % 2 === 0) E.actionBraquage(s, "bijouterie", "assumer");
      else E.actionVente(s, "afond");
    }
    return s;
  },
  "Influence": (s) => {
    E.choisirBranche(s, s.envNiveau === 1 ? "rue" : "influence");
    let etudie = false;
    while (!s.mort && s.age < 110) {
      if (soinsSiBesoin(s)) continue;
      immobilierSiRiche(s);
      if (s.branche === "rue") {
        if (s.fortune > 4000 && s.quartier === 0) { E.actionDemenager(s, 2); continue; }
        E.actionVol(s); continue;
      }
      if (!etudie && !s.etudes.communication) {
        E.actionEtudier(s, "communication");
        if (s.etudes.communication) etudie = true;
        continue;
      }
      E.actionPublier(s);
    }
    return s;
  }
};

function mediane(valeurs) {
  const t = [...valeurs].sort((a, b) => a - b);
  return t[Math.floor(t.length / 2)];
}
function percentile(valeurs, p) {
  const t = [...valeurs].sort((a, b) => a - b);
  return t[Math.min(t.length - 1, Math.floor(t.length * p))];
}

const N = parseInt(process.argv[2] || "3000", 10);
let echecs = 0;
for (const [nom, strategie] of Object.entries(strategies)) {
  const fortunes = [], ages = [], tops = [];
  let nan = 0, tresNegatif = 0, nonMort = 0, prisonTotal = 0, top10 = 0, rangMax = 0;
  for (let i = 0; i < N; i++) {
    const s = strategie(E.nouvelleVie(500000 + i * 104729));
    if (!Number.isFinite(s.fortune) || !Number.isFinite(s.age)) nan++;
    if (s.fortune < -200000) tresNegatif++;
    if (!s.mort) nonMort++;
    prisonTotal += s.anneesPrison;
    rangMax = Math.max(rangMax, s.rang);
    const top = E.topPourFortune(s.fortune);
    if (top < 10) top10++;
    fortunes.push(s.fortune); ages.push(s.age); tops.push(top);
  }
  console.log("\n" + nom + " — " + N + " vies");
  console.log("  Fortune médiane " + E.formatEuros(mediane(fortunes)) +
    " · p10 " + E.formatEuros(percentile(fortunes, 0.1)) +
    " · p90 " + E.formatEuros(percentile(fortunes, 0.9)));
  console.log("  Âge de mort médian " + mediane(ages) + " ans · Top médian " +
    mediane(tops).toFixed(1).replace(".", ",") + " % · Top < 10 % : " +
    (top10 / N * 100).toFixed(1).replace(".", ",") + " % des vies");
  console.log("  Prison moyenne " + (prisonTotal / N).toFixed(1).replace(".", ",") +
    " an(s)/vie · rang max atteint " + rangMax);
  console.log("  NaN=" + nan + " · fortune < −200 k€=" + tresNegatif + " · vies non terminées=" + nonMort);
  if (nan > 0 || tresNegatif > 0) echecs++;
}
console.log(echecs === 0 ? "\nSimulation saine : aucun NaN, aucune fortune incontrôlée." : "\nPROBLÈMES DÉTECTÉS");
process.exit(echecs === 0 ? 0 : 1);
