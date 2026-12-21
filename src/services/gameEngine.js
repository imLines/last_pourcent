"use strict";
/*
 * gameEngine.js — Moteur pur du jeu (logique métier, côté Muse).
 * Porté tel quel depuis le premier build v0.1.0 (js/engine.js), aucun
 * rééquilibrage dans ce lot ; seul l'emballage devient un module CommonJS.
 * Aucun accès au DOM ni au réseau : testable sous Node (tests/).
 * RNG seedable (mulberry32) : l'état du générateur vit dans la partie,
 * donc une vie sauvegardée/rechargée continue exactement la même suite.
 * En mode classé, seed et rngState ne doivent jamais être exposés au client
 * (voir ARCHITECTURE.md).
 */
const DATA = require("./gameData.js");

const gameEngine = (function () {

  /* ---------- RNG seedable ---------- */
  function rngNext(state) {
    state.rngState = (state.rngState + 0x6D2B79F5) >>> 0;
    var t = state.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rand(state, min, max) { return min + rngNext(state) * (max - min); }
  function randInt(state, min, max) { return Math.floor(rand(state, min, max + 1)); }
  function chance(state, proba) { return rngNext(state) < proba; }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function arrondi(v) { return Math.round(v); }

  /* ---------- Top mondial % : interpolation logarithmique entre ancres ---------- */
  function topPourFortune(fortune) {
    var a = DATA.ancresTop;
    if (fortune <= a[0].fortune) return a[0].top;
    if (fortune >= a[a.length - 1].fortune) return a[a.length - 1].top;
    for (var i = 0; i < a.length - 1; i++) {
      if (fortune >= a[i].fortune && fortune <= a[i + 1].fortune) {
        // échelle log décalée pour traverser le zéro sans rupture
        var x = Math.log10(fortune + 100001), x0 = Math.log10(a[i].fortune + 100001), x1 = Math.log10(a[i + 1].fortune + 100001);
        var t = (x1 === x0) ? 0 : (x - x0) / (x1 - x0);
        return a[i].top + t * (a[i + 1].top - a[i].top);
      }
    }
    return 76;
  }

  /* ---------- Naissance ---------- */
  function tirerPays(state) {
    var total = 0, i;
    for (i = 0; i < DATA.pays.length; i++) total += DATA.pays[i].poids;
    var r = rngNext(state) * total;
    for (i = 0; i < DATA.pays.length; i++) {
      r -= DATA.pays[i].poids;
      if (r <= 0) return DATA.pays[i];
    }
    return DATA.pays[DATA.pays.length - 1];
  }
  // Jauge /4 pondérée par le tier du pays (1..5)
  function tirerJauge(state, tier, biais) {
    var centre = 1.35 + (tier - 1) * 0.5 + (biais || 0);
    var v = centre + (rngNext(state) + rngNext(state) - 1) * 1.4;
    return clamp(Math.round(v), 1, 4);
  }
  function tirerEnvironnement(state, tier) {
    var v = tier + 0.4 + (rngNext(state) + rngNext(state) - 1) * 1.35;
    return clamp(Math.round(v), 1, 5);
  }

  function nouvelleVie(seed, options) {
    options = options || {};
    var state = {
      version: 1,
      rngState: (seed >>> 0) || 1,
      seed: seed >>> 0,
      phase: "naissance", // naissance -> choixBranche -> jeu -> fin
      pays: null, mental: 2, savoir: 2, santeTrait: 2, envNiveau: 3,
      rarete: 50,
      age: 18, sante: 8, stress: 0, fortune: 0,
      topDepart: 76,
      branche: null, rang: 0, anciennete: 0, jauge: 0, audience: 0,
      quartier: 2, // index environnements/quartiers (0..4)
      clients: [], biens: [], objets: [], cartes: [], // cartes: {id, utilisee}
      etudes: {}, etudeEnCours: null, // {id, anneesRestantes}
      appelsRestants: 0, appelEnCours: null, financeEnCours: false, verifGratuite: true, flairRestant: 2,
      risqueVol: 10, vols: 0, preparation: 0, police: 0, rivalite: 0,
      situation: null, // {type: "police"|"favorable", annees: 1}
      krach: false, marcheImmo: 1,
      effetTemporaire: null, // {multGains, annees}
      dette: 0,
      historique: [], journal: [], notification: null, coupDur: null,
      anneesPrison: 0, mort: false, causeMort: null,
      prochainDeclinAge: 999
    };
    var pays = options.pays
      ? DATA.pays.filter(function (p) { return p.nom === options.pays; })[0] || tirerPays(state)
      : tirerPays(state);
    state.pays = pays.nom;
    state.mental = options.mental || tirerJauge(state, pays.tier, 0);
    state.savoir = options.savoir || tirerJauge(state, pays.tier, 0.1);
    state.santeTrait = options.santeTrait || tirerJauge(state, pays.tier, 0.2);
    state.envNiveau = options.envNiveau || tirerEnvironnement(state, pays.tier);
    var env = DATA.environnements[state.envNiveau - 1];
    state.quartier = state.envNiveau - 1;
    state.age = DATA.ageDepartParSavoir[state.savoir - 1];
    state.sante = DATA.santeParTrait[state.santeTrait - 1];
    state.fortune = env.fortuneDepart;
    state.topDepart = topPourFortune(state.fortune);
    // Rareté globale : combinaison pays rare + traits élevés (0..100, bas = rare)
    var partPays = pays.poids; // % des naissances
    var scoreTraits = (state.mental + state.savoir + state.santeTrait + Math.min(4, state.envNiveau)) / 16;
    state.rarete = clamp(arrondi(100 - scoreTraits * 70 - Math.max(0, 8 - partPays) * 2), 1, 99);
    state.prochainDeclinAge = DATA.evenements.ageVieillesse + (state.santeTrait - 2) * 2;
    // Cartes réseau de départ selon environnement
    var idsCartes = ["avocat", "banquier", "journaliste"];
    for (var i = 0; i < env.cartes; i++) state.cartes.push({ id: idsCartes[i % 3], utilisee: false });
    state.historique.push({ age: state.age, fortune: state.fortune, top: state.topDepart });
    journal(state, "Né en " + pays.nom + " — " + env.nom.toLowerCase() + ", " + formatEuros(state.fortune) + " en poche.");
    return state;
  }

  function formatEuros(v) {
    var signe = v < 0 ? "−" : "";
    var a = Math.abs(Math.round(v));
    if (a >= 1000000) return signe + (a / 1000000).toFixed(a >= 10000000 ? 1 : 2)
      .replace(/\.?0+$/, "").replace(".", ",") + " M€";
    if (a >= 10000) return signe + (a / 1000).toFixed(1).replace(/\.0$/, "").replace(".", ",") + " k€";
    return signe + a.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " €";
  }
  function journal(state, texte) {
    state.journal.unshift({ age: state.age, texte: texte });
    if (state.journal.length > 80) state.journal.length = 80;
  }
  function notifier(state, texte) { state.notification = texte; journal(state, texte); }
  function coupDur(state, titre, texte) {
    state.coupDur = { titre: titre, texte: texte };
    journal(state, titre + " — " + texte);
  }
  function multQuartier(state) { return DATA.quartiers[state.quartier].mult; }
  function aObjet(state, id) { return state.objets.indexOf(id) !== -1; }
  function aEtudes(state, id) { return !!state.etudes[id]; }
  function multGains(state) {
    var m = multQuartier(state);
    if (state.situation && state.situation.type === "favorable") m *= 2;
    if (state.effetTemporaire) m *= state.effetTemporaire.multGains;
    return m;
  }

  function choisirBranche(state, branche) {
    var env = DATA.environnements[state.envNiveau - 1];
    if (env.rueForcee) branche = "rue";
    state.branche = branche;
    state.rang = 0; state.anciennete = 0;
    state.jauge = branche === "influence" ? 0 : 10;
    state.audience = branche === "influence" ? 120 : 0;
    state.phase = "jeu";
    journal(state, "Débuts : " + DATA.branches[branche].rangs[0].nom + ".");
    return state;
  }

  /* ---------- Avancement d'une année (cœur commun) ---------- */
  function avancerAnnee(state, resume) {
    if (state.mort) return state;
    state.age += 1;
    state.anciennete += 1;

    // Revenus passifs : clients (~1 % du portefeuille), loyers
    var passif = 0;
    state.clients.forEach(function (c) { passif += c.portefeuille * 0.01; });
    state.biens.forEach(function (b) {
      if (b.loue && b.travauxRestants === 0) passif += b.valeur * DATA.rendementLocatif;
      if (b.travauxRestants > 0) {
        b.travauxRestants -= 1;
        if (b.travauxRestants === 0) {
          b.valeur = arrondi(b.prixAchat * DATA.plusValueTravaux);
          notifier(state, "Travaux terminés : " + b.nom + " vaut " + formatEuros(b.valeur) + ".");
        }
      }
    });
    // Coût de la vie : dépenses annuelles + train de vie proportionnel au patrimoine
    var depenses = arrondi(5000 * multQuartier(state) + Math.max(0, state.fortune - 500000) * 0.02);
    if (state.fortune > 0) {
      state.fortune -= Math.min(depenses, state.fortune + 20000);
      journal(state, "Coût de la vie : −" + formatEuros(depenses) + ".");
    }
    if (passif > 0) {
      state.fortune += arrondi(passif);
      journal(state, "Revenus passifs : +" + formatEuros(passif) + " (clients + loyers).");
    }
    // Remboursement dette banquier : 20 % des gains positifs de l'année
    if (state.dette > 0 && resume && resume.gain > 0) {
      var remb = Math.min(state.dette, arrondi(resume.gain * 0.2));
      state.dette -= remb; state.fortune -= remb;
      if (remb > 0) journal(state, "Remboursement emprunt : −" + formatEuros(remb) + " (reste " + formatEuros(state.dette) + ").");
    }
    // Clients : départ après 10 ans, ou produit toxique découvert
    state.clients = state.clients.filter(function (c) {
      c.annees += 1;
      if (c.toxique && chance(state, 0.35)) {
        var remboursement = c.commission * 2;
        state.fortune -= remboursement;
        state.jauge = clamp(state.jauge - 12, 0, 100);
        coupDur(state, "Produit toxique découvert", "Un client exige " + formatEuros(remboursement) + " (2× la commission) et claque la porte.");
        return false;
      }
      if (c.annees >= 10) { journal(state, "Un client fidèle depuis 10 ans part à la retraite."); return false; }
      return true;
    });
    // Études en cours : progression si l'action de l'année était étudier (géré avant),
    // Médecine : +1 santé tous les 5 ans
    if (aEtudes(state, "medecine") && state.age % 5 === 0 && state.sante < 10) {
      state.sante += 1; notifier(state, "Médecine : +1 santé (" + state.sante + "/10).");
    }
    // Vieillesse
    if (state.age >= state.prochainDeclinAge) {
      state.sante -= 1;
      var intervalle = state.santeTrait >= 4 ? 5 : state.santeTrait <= 1 ? 2 : 3;
      state.prochainDeclinAge = state.age + intervalle;
      notifier(state, "Le corps fatigue : santé " + Math.max(0, state.sante) + "/10.");
    }
    // Stress excessif
    if (state.stress >= 10) {
      state.sante -= 1; state.stress = 5;
      coupDur(state, "Burn-out", "Le stress te rattrape : −1 santé. Repose-toi.");
    }
    state.stress = Math.max(0, state.stress - 1);
    if (state.branche === "finance") state.jauge = clamp(state.jauge - 2, 0, 100);
    state.police = Math.max(0, state.police - 8);
    state.rivalite = Math.max(0, state.rivalite - 8);
    if (state.effetTemporaire) {
      state.effetTemporaire.annees -= 1;
      if (state.effetTemporaire.annees <= 0) state.effetTemporaire = null;
    }
    if (state.situation) {
      state.situation.annees -= 1;
      if (state.situation.annees <= 0) state.situation = null;
    }
    evenementsAnnuels(state);
    verifierPromotion(state);
    state.historique.push({ age: state.age, fortune: state.fortune, top: topPourFortune(state.fortune) });
    verifierMort(state, resume && resume.causeRisque);
    return state;
  }

  function evenementsAnnuels(state) {
    var ev = DATA.evenements;
    state.krach = false;
    if (chance(state, ev.probaKrach)) {
      state.krach = true;
      state.marcheImmo = 0.62;
      var perteClients = 0, perteFortune = 0;
      state.clients.forEach(function (c) { var p = c.portefeuille * rand(state, 0.15, 0.4); c.portefeuille -= p; perteClients += p; });
      if (state.fortune > 20000) { perteFortune = arrondi(state.fortune * rand(state, 0.05, 0.18)); state.fortune -= perteFortune; }
      coupDur(state, "Krach", "Les marchés plongent, l'immobilier est bradé." +
        (perteFortune > 0 ? " Ta fortune : −" + formatEuros(perteFortune) + "." : "") +
        (perteClients > 0 ? " Portefeuilles clients : −" + formatEuros(perteClients) + "." : ""));
    } else {
      state.marcheImmo = clamp(state.marcheImmo + rand(state, -0.06, 0.1), 0.8, 1.45);
    }
    if (state.age >= 35 && chance(state, ev.probaMaladie)) {
      state.sante -= 1;
      coupDur(state, "Maladie", "Une année difficile : −1 santé (" + Math.max(0, state.sante) + "/10).");
    }
    if (!state.situation && chance(state, ev.probaSituation)) {
      if (chance(state, 0.5)) {
        state.situation = { type: "police", annees: 1 };
        notifier(state, "Opération de police dans le secteur : peines doublées cette année.");
      } else {
        state.situation = { type: "favorable", annees: 1 };
        notifier(state, "Coin favorable : gains ×2 cette année.");
      }
    }
  }

  function verifierMort(state, causeRisque) {
    if (state.mort) return;
    var mortalite = state.age >= 95 ? 0.5 : state.age >= 85 ? 0.22 : state.age >= 75 ? 0.08 : 0;
    if (state.sante <= 0 || (mortalite > 0 && chance(state, mortalite))) {
      state.sante = Math.max(0, state.sante);
      state.mort = true;
      state.phase = "fin";
      state.causeMort = causeRisque || (state.age >= 75 ? "Vieillesse" : "Santé épuisée");
      journal(state, "Fin de vie à " + state.age + " ans — " + state.causeMort + ".");
    }
  }

  function verifierPromotion(state) {
    if (!state.branche) return;
    var rangs = DATA.branches[state.branche].rangs;
    var actuel = rangs[state.rang];
    if (!actuel.req) return;
    var jauge = state.branche === "influence" ? state.audience : state.jauge;
    if (state.anciennete >= actuel.req.anciennete && jauge >= actuel.req.jauge) {
      state.rang += 1;
      state.anciennete = 0;
      coupDur(state, "Promotion", "Tu deviens " + rangs[state.rang].nom + ".");
    }
  }

  /* ---------- Finance ---------- */
  function salaireAnnuel(state) {
    var rang = DATA.branches.finance.rangs[state.rang];
    return arrondi(rang.salaire * Math.min(1.35, Math.pow(1.03, state.anciennete)) * multQuartier(state));
  }
  function commencerAnneeFinance(state) {
    state.financeEnCours = true;
    state.appelsRestants = 3;
    state.verifGratuite = true;
    state.flairRestant = aEtudes(state, "finance") ? 3 : 2;
    state.appelEnCours = genererAppel(state);
    return state;
  }
  function genererAppel(state) {
    var qualites = ["sain", "sain", "neutre", "neutre", "toxique"];
    var qualite = qualites[randInt(state, 0, qualites.length - 1)];
    var produits = [];
    for (var i = 0; i < 2; i++) {
      produits.push({
        rendementPromis: arrondi(rand(state, 4, qualite === "toxique" ? 28 : 16)),
        commission: arrondi(rand(state, 250, 1400) * (1 + state.rang * 0.9) * multQuartier(state) * (aObjet(state, "costume") ? 1.2 : 1)),
        portefeuille: arrondi(rand(state, 6000, 70000) * (1 + state.rang * 0.8))
      });
    }
    return { qualite: qualite, produits: produits, revele: false, indiceFlair: null };
  }
  // choix : {type:"verifier"|"flair"|"vendre"|"passer", produit:0|1}
  function resoudreAppel(state, choix) {
    var appel = state.appelEnCours;
    if (!appel) return state;
    if (choix.type === "verifier") {
      if (!state.verifGratuite) state.stress += 1;
      state.verifGratuite = false;
      appel.revele = true;
      journal(state, "Vérification : client " + appel.qualite + ".");
      return state;
    }
    if (choix.type === "flair") {
      if (state.flairRestant <= 0) return state;
      state.flairRestant -= 1;
      var juste = chance(state, 0.6);
      var qualites = ["sain", "neutre", "toxique"];
      appel.indiceFlair = juste ? appel.qualite
        : qualites.filter(function (q) { return q !== appel.qualite; })[randInt(state, 0, 1)];
      journal(state, "Flair (60 % fiable) : ce client semble " + appel.indiceFlair + ".");
      return state;
    }
    if (choix.type === "vendre") {
      var p = appel.produits[choix.produit || 0];
      state.fortune += p.commission;
      var cap = DATA.branches.finance.rangs[state.rang].clientsMax;
      if (state.clients.length < cap) {
        state.clients.push({ portefeuille: p.portefeuille, commission: p.commission, toxique: appel.qualite === "toxique", annees: 0 });
      } else {
        journal(state, "Carnet plein (" + cap + ") : commission encaissée, client non suivi.");
      }
      if (appel.qualite === "sain") state.jauge = clamp(state.jauge + 3, 0, 100);
      else if (appel.qualite === "neutre") state.jauge = clamp(state.jauge + 1, 0, 100);
      else state.jauge = clamp(state.jauge - 4, 0, 100);
      journal(state, "Vente conclue : +" + formatEuros(p.commission) + " de commission.");
    } else {
      journal(state, "Client passé.");
    }
    state.appelsRestants -= 1;
    state.appelEnCours = state.appelsRestants > 0 ? genererAppel(state) : null;
    return state;
  }
  function finirAnneeFinance(state) {
    var salaire = salaireAnnuel(state);
    state.fortune += salaire;
    state.appelsRestants = 0; state.appelEnCours = null; state.financeEnCours = false;
    notifier(state, "Année bouclée : salaire +" + formatEuros(salaire) + ".");
    return avancerAnnee(state, { gain: salaire });
  }

  /* ---------- La rue ---------- */
  function histogrammeVol(state) {
    var prison = clamp(state.risqueVol - state.preparation * 3 - (aObjet(state, "moto") ? 2 : 0), 3, 60);
    var echec = 20;
    var reste = 100 - prison - echec;
    return [
      { label: "Prison 1 an", proba: prison, type: "prison" },
      { label: "Échec, rien", proba: echec, type: "echec" },
      { label: "Petit butin", proba: reste * 0.5, type: "gain", gain: 400 },
      { label: "Bon butin", proba: reste * 0.32, type: "gain", gain: 1500 },
      { label: "Gros coup", proba: reste * 0.18, type: "gain", gain: 5000 }
    ];
  }
  function tirerIssue(state, issues) {
    var r = rngNext(state) * 100;
    for (var i = 0; i < issues.length; i++) { r -= issues[i].proba; if (r <= 0) return issues[i]; }
    return issues[issues.length - 1];
  }
  function allerEnPrison(state, annees, choixArrestation) {
    // Carte avocat : annule la peine (si activée avant, flag avocatArme)
    if (state.avocatArme) {
      state.avocatArme = false;
      coupDur(state, "Avocat providentiel", "Ton avocat fait annuler la peine. Tu ressors libre.");
      return avancerAnnee(state, { gain: 0 });
    }
    if (choixArrestation === "donner") annees = Math.max(1, Math.ceil(annees / 2));
    if (state.situation && state.situation.type === "police") annees *= 2;
    state.anneesPrison += annees;
    if (!aEtudes(state, "droit")) state.sante -= 1;
    if (choixArrestation === "assumer") state.jauge = clamp(state.jauge + 15, 0, 100);
    else if (choixArrestation === "donner") state.jauge = clamp(state.jauge - 20, 0, 100);
    else state.jauge = clamp(state.jauge - 10, 0, 100);
    coupDur(state, "Prison", annees + " an" + (annees > 1 ? "s" : "") + " derrière les barreaux" +
      (aEtudes(state, "droit") ? ", santé préservée grâce au droit." : ", santé −1."));
    for (var i = 0; i < annees && !state.mort; i++) {
      // le temps avance d'un coup, sans revenus d'activité
      avancerAnnee(state, { gain: 0, causeRisque: "Mort en prison" });
    }
    return state;
  }
  function actionVol(state) {
    var issue = tirerIssue(state, histogrammeVol(state));
    state.vols += 1;
    state.risqueVol = clamp(state.risqueVol + 2, 10, 45);
    state.preparation = 0;
    if (issue.type === "prison") return allerEnPrison(state, 1, null);
    if (issue.type === "echec") {
      notifier(state, "Vol raté, rien gagné. Le risque monte (" + state.risqueVol + " %).");
      return avancerAnnee(state, { gain: 0 });
    }
    var gain = arrondi(issue.gain * multGains(state) * rand(state, 0.7, 1.4));
    state.fortune += gain;
    state.jauge = clamp(state.jauge + 7, 0, 100);
    notifier(state, "Vol réussi : +" + formatEuros(gain) + ". Risque futur " + state.risqueVol + " %.");
    return avancerAnnee(state, { gain: gain });
  }
  function actionPreparation(state) {
    state.preparation = Math.min(3, state.preparation + 1);
    notifier(state, "Année de préparation : risque de prison réduit (niveau " + state.preparation + ").");
    return avancerAnnee(state, { gain: 0 });
  }
  function histogrammeVente(state, modeId) {
    var mode = DATA.modesVente.filter(function (m) { return m.id === modeId; })[0];
    var prison = clamp(mode.prison + state.police * 0.05 - (aObjet(state, "moto") ? 2 : 0), 0, 60);
    var reste = 100 - prison;
    return [
      { label: "Prison", proba: prison, type: "prison" },
      { label: "Année calme", proba: reste * 0.45, type: "gain", mult: 0.7 },
      { label: "Bonne année", proba: reste * 0.38, type: "gain", mult: 1.1 },
      { label: "Année en or", proba: reste * 0.17, type: "gain", mult: 1.9 }
    ];
  }
  function actionVente(state, modeId) {
    var mode = DATA.modesVente.filter(function (m) { return m.id === modeId; })[0];
    if (mode.id === "rien") {
      notifier(state, "Année discrète, aucun revenu de rue.");
      return avancerAnnee(state, { gain: 0 });
    }
    var issue = tirerIssue(state, histogrammeVente(state, modeId));
    state.police = clamp(state.police + (mode.id === "afond" ? 22 : mode.id === "normal" ? 13 : 6), 0, 100);
    state.rivalite = clamp(state.rivalite + (mode.id === "afond" ? 18 : 8), 0, 100);
    if (issue.type === "prison") return allerEnPrison(state, state.rang >= 2 ? 2 : 1, null);
    var base = mode.gainBase * (1 + state.rang * 0.85);
    var gain = arrondi(base * issue.mult * multGains(state) * rand(state, 0.85, 1.2));
    state.fortune += gain;
    state.jauge = clamp(state.jauge + (mode.id === "afond" ? 9 : 6), 0, 100);
    notifier(state, "Vente (" + mode.nom.toLowerCase() + ") : +" + formatEuros(gain) + ".");
    return avancerAnnee(state, { gain: gain });
  }
  function histogrammeBraquage(state, cibleId) {
    var c = DATA.ciblesBraquage.filter(function (x) { return x.id === cibleId; })[0];
    var prison = clamp(c.prison + state.police * 0.05 - (aObjet(state, "moto") ? 2 : 0), 2, 80);
    var reste = 100 - prison;
    return [
      { label: "Prison " + c.anneesPrison + " ans", proba: prison, type: "prison" },
      { label: "Butin correct", proba: reste * 0.55, type: "gain", part: 0.45 },
      { label: "Gros butin", proba: reste * 0.32, type: "gain", part: 0.8 },
      { label: "Coup parfait", proba: reste * 0.13, type: "gain", part: 1 }
    ];
  }
  function actionBraquage(state, cibleId, choixArrestation) {
    var c = DATA.ciblesBraquage.filter(function (x) { return x.id === cibleId; })[0];
    var issue = tirerIssue(state, histogrammeBraquage(state, cibleId));
    state.police = clamp(state.police + 25, 0, 100);
    if (issue.type === "prison") {
      return allerEnPrison(state, c.anneesPrison, state.rang >= 3 ? (choixArrestation || "assumer") : null);
    }
    var gain = arrondi(rand(state, c.gainMin, c.gainMax) * issue.part * multGains(state));
    state.fortune += gain;
    state.jauge = clamp(state.jauge + 10, 0, 100);
    coupDur(state, "Braquage réussi", c.nom + " : +" + formatEuros(gain) + " en une nuit.");
    return avancerAnnee(state, { gain: gain });
  }

  /* ---------- Influence (reconstruction originale) ---------- */
  function actionPublier(state) {
    var plafond = 8000000;
    var croissance = rand(state, 0.03, 0.3) * (aEtudes(state, "communication") ? 1.6 : 1) *
      (aObjet(state, "studio") ? 1.3 : 1) * Math.max(0.02, 1 - state.audience / plafond);
    var nouveaux = arrondi(state.audience * croissance + rand(state, 200, 4000) * (1 + state.rang));
    var badBuzz = chance(state, 0.12);
    if (badBuzz && state.journalisteArme) {
      state.journalisteArme = false;
      badBuzz = false;
      notifier(state, "Ton journaliste étouffe un bad buzz naissant.");
    }
    if (badBuzz) {
      var perte = arrondi(state.audience * rand(state, 0.15, 0.4));
      state.audience = Math.max(50, state.audience - perte);
      coupDur(state, "Bad buzz", "Une vidéo dérape : −" + perte.toLocaleString("fr-FR") + " abonnés.");
    } else {
      state.audience = Math.min(8000000, state.audience + nouveaux);
    }
    var revenus = arrondi(state.audience * rand(state, 0.02, 0.06) * multGains(state) * (state.rang >= 2 ? 1.8 : 1));
    state.fortune += revenus;
    state.jauge = state.audience;
    notifier(state, "Publications de l'année : " + state.audience.toLocaleString("fr-FR") + " abonnés, +" + formatEuros(revenus) + ".");
    return avancerAnnee(state, { gain: revenus });
  }

  /* ---------- Apprendre / outils ---------- */
  function actionEtudier(state, etudeId) {
    if (aEtudes(state, etudeId)) return state;
    if (!state.etudeEnCours || state.etudeEnCours.id !== etudeId) {
      var duree = state.mental >= 4 ? DATA.dureeEtudesAmbitieux : DATA.dureeEtudes;
      state.etudeEnCours = { id: etudeId, anneesRestantes: duree };
    }
    state.etudeEnCours.anneesRestantes -= 1;
    if (state.etudeEnCours.anneesRestantes <= 0) {
      state.etudes[etudeId] = true;
      var nom = DATA.etudes.filter(function (e) { return e.id === etudeId; })[0].nom;
      state.etudeEnCours = null;
      coupDur(state, "Diplôme", "Études de " + nom + " terminées.");
    } else {
      notifier(state, "Année d'études bouclée, encore " + state.etudeEnCours.anneesRestantes + " an(s).");
    }
    return avancerAnnee(state, { gain: 0 });
  }
  function actionApprendre(state, type) {
    if (type === "video") {
      if (state.fortune < 200) { notifier(state, "Pas assez d'argent pour la formation vidéo (200 €)."); return state; }
      state.fortune -= 200;
      state.effetTemporaire = { multGains: 1.25, annees: 1 };
      notifier(state, "Formation vidéo : gains +25 % l'année prochaine.");
    } else {
      if (state.fortune < 600) { notifier(state, "Pas assez d'argent pour les livres (600 €)."); return state; }
      state.fortune -= 600;
      if (state.branche === "influence") state.audience = arrondi(state.audience * 1.15);
      else state.jauge = clamp(state.jauge + 5, 0, 100);
      state.stress = Math.max(0, state.stress - 2);
      notifier(state, "Année de lecture : jauge en hausse, stress en baisse.");
    }
    return avancerAnnee(state, { gain: 0 });
  }
  function actionDemenager(state, quartierIndex) {
    var q = DATA.quartiers[quartierIndex];
    if (quartierIndex === state.quartier) return state;
    if (state.fortune < q.prix) { notifier(state, "Déménagement impossible : il faut " + formatEuros(q.prix) + "."); return state; }
    state.fortune -= q.prix;
    state.quartier = quartierIndex;
    notifier(state, "Nouveau départ : " + q.nom + " (gains ×" + q.mult.toString().replace(".", ",") + ").");
    return avancerAnnee(state, { gain: 0 });
  }
  function actionSoin(state, soinId) {
    var s = DATA.soins.filter(function (x) { return x.id === soinId; })[0];
    if (state.fortune < s.prix) { notifier(state, "Pas assez d'argent (" + formatEuros(s.prix) + ")."); return state; }
    state.fortune -= s.prix;
    state.sante = clamp(state.sante + s.sante, 0, 10);
    state.stress = clamp(state.stress + s.stress, 0, 12);
    notifier(state, s.nom + " : santé " + state.sante + "/10.");
    if (s.annee) return avancerAnnee(state, { gain: 0 });
    return state;
  }
  function actionRepos(state) {
    state.stress = Math.max(0, state.stress - 4);
    if (chance(state, 0.4) && state.sante < 10) state.sante += 1;
    notifier(state, "Année de repos. Santé " + state.sante + "/10, stress " + state.stress + ".");
    return avancerAnnee(state, { gain: 0 });
  }
  function acheterObjet(state, objetId) {
    var o = DATA.boutique.filter(function (x) { return x.id === objetId; })[0];
    if (!o || aObjet(state, objetId) || state.fortune < o.prix) return state;
    state.fortune -= o.prix;
    state.objets.push(objetId);
    if (objetId === "montre" && state.branche !== "influence") state.jauge = clamp(state.jauge + 5, 0, 100);
    notifier(state, "Acheté : " + o.nom + " (" + o.effet + ").");
    return state;
  }
  function acheterCarte(state, carteId) {
    var c = DATA.cartes.filter(function (x) { return x.id === carteId; })[0];
    var prix = 4000;
    if (!c || state.fortune < prix) return state;
    state.fortune -= prix;
    state.cartes.push({ id: carteId, utilisee: false });
    notifier(state, "Carte réseau ajoutée : " + c.nom + ".");
    return state;
  }
  function activerCarte(state, index) {
    var carte = state.cartes[index];
    if (!carte || carte.utilisee) return state;
    var def = DATA.cartes.filter(function (x) { return x.id === carte.id; })[0];
    if (state.fortune < def.prixActivation) { notifier(state, "Activation impossible : " + formatEuros(def.prixActivation) + " requis."); return state; }
    state.fortune -= def.prixActivation;
    carte.utilisee = true;
    if (carte.id === "avocat") { state.avocatArme = true; notifier(state, "Avocat en alerte : prochaine peine annulée."); }
    if (carte.id === "banquier") {
      state.fortune += 20000; state.dette += 20000;
      notifier(state, "Emprunt banquier : +20 000 € (remboursés sur les gains).");
    }
    if (carte.id === "journaliste") {
      state.journalisteArme = true;
      if (state.branche === "influence") state.audience = arrondi(state.audience * 1.5);
      notifier(state, "Journaliste mobilisé : bad buzz couvert, visibilité en hausse.");
    }
    return state;
  }

  /* ---------- Immobilier ---------- */
  function prixBien(state, bienId) {
    var b = DATA.biens.filter(function (x) { return x.id === bienId; })[0];
    return arrondi(b.prix * state.marcheImmo);
  }
  function acheterBien(state, bienId) {
    if (!DATA.quartiers[state.quartier].immobilier) { notifier(state, "Aucun bien à acheter dans un quartier dangereux."); return state; }
    var def = DATA.biens.filter(function (x) { return x.id === bienId; })[0];
    var prix = prixBien(state, bienId);
    if (state.fortune < prix) { notifier(state, "Pas assez d'argent pour " + def.nom + " (" + formatEuros(prix) + ")."); return state; }
    state.fortune -= prix;
    state.biens.push({
      id: bienId, nom: def.nom, prixAchat: prix, valeur: prix,
      travauxRestants: 0, travauxTotal: def.travauxAnnees, travauxPrix: def.travauxPrix, loue: false
    });
    notifier(state, "Acheté : " + def.nom + " pour " + formatEuros(prix) + (state.krach ? " (prix de krach !)" : "") + ".");
    return state;
  }
  function lancerTravaux(state, index) {
    var b = state.biens[index];
    if (!b || b.travauxRestants > 0 || b.valeur > b.prixAchat) return state;
    if (state.fortune < b.travauxPrix) { notifier(state, "Travaux impossibles : " + formatEuros(b.travauxPrix) + " requis."); return state; }
    state.fortune -= b.travauxPrix;
    b.travauxRestants = b.travauxTotal;
    b.loue = false;
    notifier(state, "Travaux lancés sur " + b.nom + " (" + b.travauxTotal + " an(s), en parallèle de ta vie).");
    return state;
  }
  function basculerLocation(state, index) {
    var b = state.biens[index];
    if (!b || b.travauxRestants > 0) return state;
    b.loue = !b.loue;
    notifier(state, b.nom + (b.loue ? " mis en location : +" + formatEuros(b.valeur * DATA.rendementLocatif) + "/an." : " retiré de la location."));
    return state;
  }
  function vendreBien(state, index) {
    var b = state.biens[index];
    if (!b) return state;
    var prix = arrondi(b.valeur * state.marcheImmo);
    state.fortune += prix;
    state.biens.splice(index, 1);
    notifier(state, b.nom + " vendu : +" + formatEuros(prix) + ".");
    return state;
  }

  /* ---------- Sérialisation (persistance) ---------- */
  function serialiser(state) { return JSON.stringify(state); }
  function deserialiser(texte) {
    var state = JSON.parse(texte);
    if (!state || state.version !== 1 || typeof state.age !== "number") throw new Error("Sauvegarde invalide");
    return state;
  }

  return {
    DATA: DATA,
    nouvelleVie: nouvelleVie, choisirBranche: choisirBranche,
    topPourFortune: topPourFortune, formatEuros: formatEuros,
    salaireAnnuel: salaireAnnuel, commencerAnneeFinance: commencerAnneeFinance,
    resoudreAppel: resoudreAppel, finirAnneeFinance: finirAnneeFinance,
    histogrammeVol: histogrammeVol, actionVol: actionVol, actionPreparation: actionPreparation,
    histogrammeVente: histogrammeVente, actionVente: actionVente,
    histogrammeBraquage: histogrammeBraquage, actionBraquage: actionBraquage,
    actionPublier: actionPublier, actionEtudier: actionEtudier, actionApprendre: actionApprendre,
    actionDemenager: actionDemenager, actionSoin: actionSoin, actionRepos: actionRepos,
    acheterObjet: acheterObjet, acheterCarte: acheterCarte, activerCarte: activerCarte,
    prixBien: prixBien, acheterBien: acheterBien, lancerTravaux: lancerTravaux,
    basculerLocation: basculerLocation, vendreBien: vendreBien,
    avancerAnnee: avancerAnnee, serialiser: serialiser, deserialiser: deserialiser
  };
})();

module.exports = gameEngine;
