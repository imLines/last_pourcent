/*
 * Tests du moteur — lancer : npm test (ou node tests/engine.test.js)
 * Aucune dépendance. Sort en code 1 au premier échec.
 */
"use strict";
const assert = require("assert");
const E = require("../src/services/gameEngine.js");
const D = require("../src/services/gameData.js");

let nb = 0;
function test(nom, fn) {
  fn();
  nb++;
  console.log("  ✓ " + nom);
}

console.log("Naissance");
test("distribution pondérée : Inde ≈ 17 %, France ≈ 0,5 % (40 000 naissances seedées)", () => {
  const compte = {};
  for (let i = 0; i < 40000; i++) {
    const s = E.nouvelleVie(1000 + i * 7919);
    compte[s.pays] = (compte[s.pays] || 0) + 1;
  }
  const inde = compte["Inde"] / 40000 * 100;
  const france = (compte["France"] || 0) / 40000 * 100;
  assert.ok(Math.abs(inde - 17) < 1.2, "Inde=" + inde.toFixed(2) + " %");
  assert.ok(Math.abs(france - 0.5) < 0.25, "France=" + france.toFixed(2) + " %");
});
test("âge de départ selon Savoir, santé selon trait", () => {
  const retard = E.nouvelleVie(7, { savoir: 1, santeTrait: 1 });
  assert.strictEqual(retard.age, 20);
  assert.strictEqual(retard.sante, 7);
  const precoce = E.nouvelleVie(7, { savoir: 4, santeTrait: 4 });
  assert.strictEqual(precoce.age, 16);
  assert.strictEqual(precoce.sante, 10);
});
test("environnement dangereux : rue forcée, pas d'immobilier", () => {
  const s = E.nouvelleVie(11, { envNiveau: 1 });
  E.choisirBranche(s, "finance");
  assert.strictEqual(s.branche, "rue");
  s.fortune = 1000000;
  const avant = s.fortune;
  E.acheterBien(s, "studio");
  assert.strictEqual(s.fortune, avant);
  assert.strictEqual(s.biens.length, 0);
});

console.log("Top mondial %");
test("ancres respectées", () => {
  const ancres = [[0, 76], [13500, 23], [47600, 15], [112000, 9.5], [271000, 7.6],
    [627000, 5.9], [907000, 5.1], [1500000, 4.5], [4900000, 3.3], [19800000, 2.2]];
  ancres.forEach(([f, t]) => assert.ok(Math.abs(E.topPourFortune(f) - t) < 0.01, f + " -> " + E.topPourFortune(f)));
});
test("monotone décroissant avec la fortune", () => {
  let precedent = Infinity;
  for (let f = -100000; f <= 50000000; f = f < 0 ? f + 5000 : f * 1.35 + 100) {
    const top = E.topPourFortune(f);
    assert.ok(top <= precedent + 1e-9, "non monotone à " + f);
    assert.ok(top > 0 && top <= 100);
    precedent = top;
  }
});

console.log("Années et promotions");
test("une action = +1 an", () => {
  const s = E.nouvelleVie(21, { envNiveau: 3 });
  E.choisirBranche(s, "influence");
  const age = s.age;
  E.actionPublier(s);
  assert.strictEqual(s.age, age + 1);
});
test("promotion rue aux conditions observées (Guetteur→Dealer : anc.2 + créd.40)", () => {
  const s = E.nouvelleVie(31, { envNiveau: 3 });
  E.choisirBranche(s, "rue");
  s.jauge = 60;
  E.actionPreparation(s); // ancienneté 1
  assert.strictEqual(s.rang, 0);
  E.actionPreparation(s); // ancienneté 2 + jauge ≥ 40
  assert.strictEqual(s.rang, 1, "rang=" + s.rang);
});
test("pas de promotion sans la jauge", () => {
  const s = E.nouvelleVie(37, { envNiveau: 3 });
  E.choisirBranche(s, "finance");
  s.jauge = 0;
  for (let i = 0; i < 6; i++) {
    E.commencerAnneeFinance(s);
    while (s.appelEnCours) E.resoudreAppel(s, { type: "passer" });
    E.finirAnneeFinance(s);
    s.jauge = 0; // on force la jauge basse après chaque année
  }
  assert.strictEqual(s.rang, 0);
});

console.log("Prison, santé, mort");
test("histogrammes : probabilités qui somment à 100", () => {
  const s = E.nouvelleVie(41, { envNiveau: 3 });
  E.choisirBranche(s, "rue");
  [E.histogrammeVol(s), E.histogrammeVente(s, "afond"), E.histogrammeBraquage(s, "bijouterie")]
    .forEach(h => {
      const somme = h.reduce((a, i) => a + i.proba, 0);
      assert.ok(Math.abs(somme - 100) < 0.01, "somme=" + somme);
    });
  assert.ok(Math.abs(E.histogrammeBraquage(s, "bijouterie")[0].proba - 30) < 3);
});
test("prison : santé −1 et temps avancé (recherche d'un vol qui finit en prison)", () => {
  let trouve = false;
  for (let seed = 1; seed < 400 && !trouve; seed++) {
    const s = E.nouvelleVie(seed, { envNiveau: 3, santeTrait: 4 });
    E.choisirBranche(s, "rue");
    s.risqueVol = 60; // force quasi certaine
    const santeAvant = s.sante, ageAvant = s.age;
    E.actionVol(s);
    if (s.anneesPrison > 0) {
      trouve = true;
      assert.strictEqual(s.sante, santeAvant - 1);
      assert.ok(s.age >= ageAvant + 1);
    }
  }
  assert.ok(trouve, "aucune prison sur 400 seeds à risque 60 %");
});
test("mort quand la santé tombe à 0", () => {
  const s = E.nouvelleVie(51, { envNiveau: 3 });
  E.choisirBranche(s, "influence");
  s.sante = 1;
  s.prochainDeclinAge = s.age + 1;
  E.actionRepos(s); // vieillesse : santé 0 (sauf +1 aléatoire du repos)
  if (!s.mort) { // le repos a pu rendre 1 santé : on force le déclin suivant
    s.sante = 1; s.prochainDeclinAge = s.age + 1;
    E.avancerAnnee(s, { gain: 0 });
  }
  assert.ok(s.mort, "santé=" + s.sante);
  assert.strictEqual(s.phase, "fin");
});

console.log("Persistance");
test("sérialisation aller-retour, suite RNG identique", () => {
  const s = E.nouvelleVie(99, { envNiveau: 3 });
  E.choisirBranche(s, "rue");
  E.actionPreparation(s);
  const copie = E.deserialiser(E.serialiser(s));
  assert.deepStrictEqual(copie, s);
  E.actionVol(s);
  E.actionVol(copie);
  assert.strictEqual(copie.fortune, s.fortune);
  assert.strictEqual(copie.age, s.age);
});
test("sauvegarde invalide rejetée", () => {
  assert.throws(() => E.deserialiser('{"version":99}'));
});

console.log("Finance");
test("3 appels puis salaire, clients plafonnés par rang", () => {
  const s = E.nouvelleVie(61, { envNiveau: 3 });
  E.choisirBranche(s, "finance");
  E.commencerAnneeFinance(s);
  let appels = 0;
  while (s.appelEnCours) { E.resoudreAppel(s, { type: "vendre", produit: 0 }); appels++; }
  assert.strictEqual(appels, 3);
  const fortuneAvant = s.fortune;
  E.finirAnneeFinance(s);
  assert.ok(s.fortune > fortuneAvant, "salaire non versé");
  assert.ok(s.clients.length <= D.branches.finance.rangs[0].clientsMax);
});

console.log("\n" + nb + " tests verts.");
