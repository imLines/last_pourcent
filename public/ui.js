/*
 * ui.js — Interface du jeu « 1% » v0.2.0, client mince.
 * Aucun moteur local : chaque action est un appel à l'API FastAPI et
 * l'état affiché est exactement la réponse du serveur (autorité).
 * Les écrans vivent dans index.html ; ce fichier ne génère que les listes
 * dynamiques (actions, panneaux) à partir de l'état reçu.
 */
(function () {
  "use strict";
  var D = null; // données d'affichage, chargées depuis GET /api/donnees
  var CLE_VIE = "last-pourcent-vie", CLE_REGLAGES = "un-pourcent-reglages";
  var etat = null;      // dernière vie reçue du serveur
  var vieId = null;
  var modeChoisi = "entrainement";
  var panneauOuvert = null;
  var pariEnAttente = null; // {titre, issues, confirmer}
  var reglages = { son: false, musique: false, volume: 50 };
  try { reglages = Object.assign(reglages, JSON.parse(localStorage.getItem(CLE_REGLAGES) || "{}")); } catch (e) {}

  function $(id) { return document.getElementById(id); }
  function echapper(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtTop(v) { return (v < 10 ? v.toFixed(1).replace(".", ",") : Math.round(v)) + " %"; }
  function fmtNombre(v) { return Math.round(v).toLocaleString("fr-FR"); }
  function formatEuros(v) {
    var signe = v < 0 ? "−" : "";
    var a = Math.abs(Math.round(v));
    if (a >= 1000000) return signe + (a / 1000000).toFixed(a >= 10000000 ? 1 : 2)
      .replace(/\.?0+$/, "").replace(".", ",") + " M€";
    if (a >= 10000) return signe + (a / 1000).toFixed(1).replace(/\.0$/, "").replace(".", ",") + " k€";
    return signe + a.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " €";
  }

  /* ---------- Sons WebAudio originaux (aucun asset) ---------- */
  var audioCtx = null, musiqueTimer = null;
  function bip(freq, duree, type) {
    if (!reglages.son && !reglages.musique) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = type || "sine"; osc.frequency.value = freq;
      gain.gain.value = (reglages.volume / 100) * 0.12;
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + (duree || 0.15));
    } catch (e) {}
  }
  function majMusique() {
    if (musiqueTimer) { clearInterval(musiqueTimer); musiqueTimer = null; }
    if (!reglages.musique) return;
    var notes = [220, 261.6, 329.6, 261.6, 196, 246.9, 293.7, 246.9], i = 0;
    musiqueTimer = setInterval(function () { bip(notes[i++ % notes.length], 0.5, "triangle"); }, 620);
  }

  /* ---------- API (serveur autorité) ---------- */
  function montrerErreur(message) {
    var el = $("erreur-reseau");
    if (el) { el.textContent = message; el.classList.remove("cache"); }
    if (etat) { etat.notification = message; }
  }
  function cacherErreur() {
    var el = $("erreur-reseau");
    if (el) el.classList.add("cache");
  }
  async function api(chemin, options) {
    var reponse;
    try {
      reponse = await fetch(chemin, Object.assign(
        { headers: { "Content-Type": "application/json" } }, options || {}));
    } catch (e) {
      throw new Error("Serveur injoignable. Vérifie ta connexion puis réessaie — ta vie est conservée côté serveur.");
    }
    var corps = null;
    try { corps = await reponse.json(); } catch (e) {}
    if (!reponse.ok) {
      throw new Error((corps && corps.detail) || ("Erreur serveur (" + reponse.status + ")."));
    }
    cacherErreur();
    return corps;
  }
  function adopterVie(reponse) {
    etat = reponse.vie;
    vieId = etat.id;
    try {
      localStorage.setItem(CLE_VIE, JSON.stringify({ id: vieId, mode: etat.mode }));
    } catch (e) {}
    majBoutonContinuer();
    return etat;
  }
  function vieStockee() {
    try { return JSON.parse(localStorage.getItem(CLE_VIE) || "null"); }
    catch (e) { return null; }
  }
  function majBoutonContinuer() {
    var stockee = vieStockee();
    $("btn-continuer").classList.toggle("cache", !stockee);
    if (stockee) $("btn-continuer").textContent = "Continuer ma vie en cours";
  }
  var compteurAction = 0;
  function nouvelIdAction() {
    compteurAction += 1;
    return "ui-" + Date.now() + "-" + compteurAction + "-" +
      Math.random().toString(36).slice(2, 10);
  }
  async function envoyerAction(action, params) {
    var reponse = await api("/api/vies/" + vieId + "/actions", {
      method: "POST",
      body: JSON.stringify({ action: action, params: params || {},
                             client_action_id: nouvelIdAction() })
    });
    adopterVie(reponse);
    apresAction();
  }

  /* ---------- Navigation écrans ---------- */
  function montrer(ecran) {
    ["accueil", "naissance", "jeu", "fin"].forEach(function (nom) {
      $("ecran-" + nom).classList.toggle("cache", nom !== ecran);
    });
    window.scrollTo(0, 0);
  }

  /* ---------- Globe en points (canvas original) ---------- */
  function dessinerGlobe() {
    var canvas = $("globe"), ctx = canvas.getContext("2d");
    var cx = 160, cy = 160, r = 138, graine = 1234567;
    function rnd() { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; }
    ctx.clearRect(0, 0, 320, 320);
    for (var lat = -72; lat <= 72; lat += 7) {
      var y = cy + Math.sin(lat * Math.PI / 180) * r;
      var rayonLat = Math.cos(lat * Math.PI / 180) * r;
      var pas = Math.max(6, 360 / Math.max(8, rayonLat / 4));
      for (var lon = -90; lon <= 90; lon += pas) {
        var x = cx + Math.sin(lon * Math.PI / 180) * rayonLat;
        // « continents » fictifs : densité selon une fonction pseudo-aléatoire douce
        var densite = Math.sin((lon + 40) / 38) * Math.cos((lat - 12) / 30) + Math.sin(lon / 17 + lat / 23) * 0.55;
        if (densite + rnd() * 0.55 > 0.18) {
          ctx.fillStyle = "rgba(140,180,255," + (0.35 + rnd() * 0.6).toFixed(2) + ")";
          ctx.beginPath(); ctx.arc(x, y, 1.9, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.strokeStyle = "rgba(120,160,255,.28)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }

  /* ---------- Naissance ---------- */
  function jaugeNaissance(nom, valeur, trait) {
    return '<div class="jauge"><div class="jauge-tete"><span class="jauge-nom">' + nom +
      '</span><span class="jauge-valeur">' + valeur + '/4</span></div>' +
      '<div class="jauge-trait">' + echapper(trait) + '</div>' +
      '<div class="barre"><div style="width:' + (valeur * 25) + '%"></div></div></div>';
  }
  function ecranNaissance(revelation) {
    montrer("naissance");
    $("naissance-pays").textContent = etat.pays;
    var env = D.environnements[etat.envNiveau - 1];
    $("naissance-jauges").innerHTML =
      jaugeNaissance("Mental", etat.mental, D.traits.mental[etat.mental - 1] +
        (etat.mental >= 4 ? " — études en 3 ans" : "")) +
      jaugeNaissance("Savoir", etat.savoir, D.traits.savoir[etat.savoir - 1] +
        " — départ à " + etat.age + " ans") +
      jaugeNaissance("Environnement", Math.min(4, etat.envNiveau), env.nom +
        " — gains ×" + env.mult.toString().replace(".", ",")) +
      jaugeNaissance("Santé", etat.santeTrait, D.traits.sante[etat.santeTrait - 1] +
        " — " + etat.sante + "/10");
    $("naissance-rarete").classList.add("cache");
    $("naissance-suite").classList.add("cache");
    var jauges = $("naissance-jauges").children;
    var delai = revelation ? 650 : 0;
    for (var i = 0; i < jauges.length; i++) {
      (function (el, n) {
        setTimeout(function () { el.classList.add("visible"); bip(320 + n * 90, 0.18); }, delai * (n + 1));
      })(jauges[i], i);
    }
    setTimeout(function () {
      $("naissance-rarete").innerHTML = "Rareté globale : <strong>top " + etat.rarete + " %</strong> des naissances";
      $("naissance-rarete").classList.remove("cache");
      $("naissance-resume").textContent = "À " + etat.age + " ans, " + formatEuros(etat.fortune) +
        " en poche, top mondial " + fmtTop(etat.topDepart) + "." +
        (env.rueForcee ? " Quartier dangereux : la rue s'impose, aucun immobilier." : "");
      var descriptions = {
        finance: "Appels, clients, commissions. Le légal qui rapporte — si tu ne vends pas n'importe quoi.",
        rue: "Vols, ventes, braquages. Gros gains, prison à chaque pari.",
        influence: "Vidéos, audience, sponsors. La gloire ou le bad buzz."
      };
      $("choix-branches").innerHTML = Object.keys(D.branches).map(function (id) {
        var b = D.branches[id];
        var force = env.rueForcee && id !== "rue";
        return '<button type="button" class="branche-carte" data-branche="' + id + '"' +
          ' style="border-left-color:' + b.couleur + '"' + (force ? " disabled" : "") + '>' +
          "<strong>" + b.nom + "</strong><span>" + descriptions[id] +
          (force ? " (inaccessible depuis un quartier dangereux)" : "") + "</span></button>";
      }).join("");
      $("naissance-suite").classList.remove("cache");
    }, delai * 5 + 250);
  }

  /* ---------- Écran de jeu ---------- */
  function rendreJeu() {
    montrer("jeu");
    $("etat-age").textContent = etat.age + " ans";
    $("etat-sante-texte").textContent = etat.sante + "/10";
    var segments = "";
    for (var i = 0; i < 10; i++) {
      segments += '<i class="' + (i < etat.sante ? "plein" + (etat.sante <= 3 ? " bas" : "") : "") + '"></i>';
    }
    $("etat-sante-segments").innerHTML = segments;
    var anneesDeclin = etat.prochainDeclinAge - etat.age;
    $("etat-declin").textContent = anneesDeclin > 0 ? "−1 santé dans " + anneesDeclin + " an" + (anneesDeclin > 1 ? "s" : "") : "";
    $("etat-stress").textContent = etat.stress;
    var fortuneEl = $("fortune");
    fortuneEl.textContent = formatEuros(etat.fortune);
    fortuneEl.classList.toggle("negatif", etat.fortune < 0);
    var top = etat.top;
    $("top").textContent = fmtTop(top);
    var delta = etat.topDepart - top;
    var deltaEl = $("top-delta");
    deltaEl.textContent = (delta >= 0 ? "▲ " : "▼ ") + fmtTop(Math.abs(delta)) + " depuis le départ";
    deltaEl.className = "top-delta " + (delta >= 0 ? "bon" : "mauvais");
    var badge = $("situation-badge");
    if (etat.situation) {
      badge.textContent = etat.situation.type === "police"
        ? "🚔 Opération de police : peines doublées" : "🍀 Coin favorable : gains ×2";
      badge.classList.remove("cache");
    } else if (etat.krach) {
      badge.textContent = "📉 Krach : immobilier bradé";
      badge.classList.remove("cache");
    } else badge.classList.add("cache");
    $("notification").textContent = etat.notification || "";
    rendreCarteAction();
    if (panneauOuvert) rendrePanneau(panneauOuvert);
    if (etat.coupDur) montrerCoupDur();
  }

  function boutonAction(action, titre, sous, classe, donnees) {
    return '<button type="button" class="btn-action ' + (classe || "") + '" data-action="' + action + '"' +
      (donnees || "") + ">" + titre + (sous ? "<small>" + sous + "</small>" : "") + "</button>";
  }

  function rendreCarteAction() {
    var carte = $("carte-action");
    var branche = D.branches[etat.branche];
    var rang = branche.rangs[etat.rang];
    carte.className = "carte-action" + (etat.branche === "rue" ? " rouge" : etat.branche === "influence" ? " violet" : "");
    var html = "<h2>" + echapper(rang.nom) + "</h2>";
    if (etat.branche === "finance") {
      html += '<p class="sous">Salaire annuel ' + formatEuros(etat.salaireAnnuel) +
        " · Réputation " + etat.jauge + "/100 · Carnet " + etat.clients.length + "/" + rang.clientsMax + " clients</p>";
      if (etat.appelEnCours) {
        var a = etat.appelEnCours;
        html += '<p class="sous">Appel ' + (4 - etat.appelsRestants) + "/3 — un client hésite entre deux produits." +
          (a.revele ? " Vérification : client <strong>" + a.qualite + "</strong>." : "") +
          (a.indiceFlair ? " Flair : semble <strong>" + a.indiceFlair + "</strong>." : "") + "</p>";
        html += '<div class="actions">';
        a.produits.forEach(function (p, i) {
          html += boutonAction("vendre", "Vendre le produit " + (i + 1),
            "Rendement promis " + p.rendementPromis + " % · commission " + formatEuros(p.commission) +
            " · portefeuille " + formatEuros(p.portefeuille), "", ' data-produit="' + i + '"');
        });
        html += '<div class="rangee">' +
          boutonAction("verifier", "Vérifier", etat.verifGratuite ? "1re gratuite" : "stress +1") +
          boutonAction("flair", "Flair (" + etat.flairRestant + ")", "fiabilité 60 %") + "</div>";
        html += boutonAction("passer", "Passer ce client", "");
        html += "</div>";
      } else if (etat.financeEnCours) {
        html += '<div class="actions">' + boutonAction("finir-annee", "Finir l'année",
          "Salaire +" + formatEuros(etat.salaireAnnuel) + " + revenus passifs") + "</div>";
      } else {
        html += '<div class="actions">' +
          boutonAction("commencer-annee", "Commencer l'année", "3 appels clients, puis le salaire tombe") +
          boutonAction("repos", "Année de repos", "stress −4, santé parfois +1") + "</div>";
      }
    } else if (etat.branche === "rue") {
      html += '<p class="sous">Crédibilité ' + etat.jauge + "/100 · Police " + Math.round(etat.police) +
        " · Rivalité " + Math.round(etat.rivalite) + "</p>";
      html += '<div class="actions">';
      if (etat.rang === 0) {
        html += boutonAction("vol", "Voler", "Risque prison " + Math.round(etat.risqueVolActuel) +
          " % · préparation niveau " + etat.preparation, "danger");
        html += boutonAction("preparation", "Préparer le coup", "Un an pour réduire le risque de prison");
      }
      if (etat.rang >= 1) {
        D.modesVente.forEach(function (m) {
          html += boutonAction("vente", "Vendre — " + m.nom,
            m.id === "rien" ? "Aucun revenu, aucun risque" : "Prison ~" + m.prison + " % avant jauges",
            m.id === "afond" ? "danger" : "", ' data-mode="' + m.id + '"');
        });
      }
      if (etat.rang >= 2) {
        if (etat.rang >= 3) {
          html += '<label class="sous" for="choix-arrestation">En cas d\'arrestation :</label>' +
            '<select id="choix-arrestation" class="choix-arrestation">' +
            '<option value="assumer">Assumer (crédibilité +15)</option>' +
            '<option value="donner">Donner un homme (peine réduite, crédibilité −20)</option></select>';
        }
        D.ciblesBraquage.forEach(function (c) {
          html += boutonAction("braquage", "Braquer : " + c.nom,
            "Butin " + formatEuros(c.gainMin) + " – " + formatEuros(c.gainMax) + " · prison ~" + c.prison + " %",
            "danger", ' data-cible="' + c.id + '"');
        });
      }
      if (etat.rang >= 1) html += boutonAction("vol", "Vol à l'ancienne", "Petits gains, risque " +
        Math.round(etat.risqueVolActuel) + " % prison", "");
      html += boutonAction("repos", "Se faire oublier un an", "stress −4, police et rivalité baissent");
      html += "</div>";
    } else { // influence
      html += '<p class="sous">Audience ' + fmtNombre(etat.audience) + " abonnés" +
        (etat.etudes.communication ? " · Communication : croissance +60 %" : "") + "</p>";
      html += '<div class="actions">' +
        boutonAction("publier", "Publier toute l'année", "Audience et revenus pub/sponsors, risque bad buzz 12 %") +
        boutonAction("repos", "Pause créative", "stress −4, santé parfois +1") + "</div>";
    }
    if (etat.journal && etat.journal.length) {
      html += '<div class="carte-journal"><h3>Derniers événements</h3>' +
        etat.journal.slice(0, 3).map(function (j) {
          return '<p><strong>' + j.age + " ans</strong> — " + echapper(j.texte) + "</p>";
        }).join("") + "</div>";
    }
    carte.innerHTML = html;
  }

  /* ---------- Panneaux bas ---------- */
  function ligne(label, valeur) {
    return '<div class="ligne"><span>' + label + "</span><strong>" + valeur + "</strong></div>";
  }
  function rendrePanneau(nom) {
    panneauOuvert = nom;
    document.querySelectorAll(".onglets button").forEach(function (b) {
      b.classList.toggle("actif", b.dataset.panneau === nom);
    });
    var p = $("panneau");
    p.classList.remove("cache");
    var branche = D.branches[etat.branche], rang = branche.rangs[etat.rang];
    var html = "";
    if (nom === "metier") {
      html += "<h3>" + branche.nom + " — " + echapper(rang.nom) + "</h3>";
      html += ligne("Ancienneté au rang", etat.anciennete + " an(s)");
      if (rang.req) {
        var jauge = etat.branche === "influence" ? etat.audience : etat.jauge;
        html += ligne("Promotion : ancienneté", etat.anciennete + " / " + rang.req.anciennete);
        html += ligne("Promotion : " + branche.jauge.toLowerCase(), fmtNombre(jauge) + " / " + fmtNombre(rang.req.jauge));
        var pct = Math.min(100, Math.min(etat.anciennete / rang.req.anciennete, jauge / rang.req.jauge) * 100);
        html += '<div class="progress"><div style="width:' + pct + '%"></div></div>';
        html += ligne("Prochain rang", echapper(branche.rangs[etat.rang + 1].nom));
      } else html += ligne("Rang", "Sommet atteint 🏆");
      if (etat.branche === "finance") {
        html += ligne("Salaire annuel", formatEuros(etat.salaireAnnuel));
        html += "<h3>Carnet clients (" + etat.clients.length + "/" + rang.clientsMax + ")</h3>";
        if (!etat.clients.length) html += '<p class="ligne">Aucun client suivi.</p>';
        etat.clients.forEach(function (c, i) {
          html += ligne("Client " + (i + 1) + " (" + c.annees + " an(s))",
            formatEuros(c.portefeuille) + " · ~" + formatEuros(c.portefeuille * 0.01) + "/an");
        });
      }
      if (etat.branche === "rue") {
        html += ligne("Années de prison", etat.anneesPrison);
        html += ligne("Risque de vol actuel", Math.round(etat.risqueVolActuel) + " % prison");
      }
      if (etat.branche === "influence") html += ligne("Audience", fmtNombre(etat.audience) + " abonnés");
      html += ligne("Quartier", D.quartiers[etat.quartier].nom + " (×" + D.quartiers[etat.quartier].mult.toString().replace(".", ",") + ")");
      if (etat.dette > 0) html += ligne("Dette banquier", formatEuros(etat.dette));
    }
    if (nom === "apprendre") {
      html += "<h3>Études (" + (etat.mental >= 4 ? D.dureeEtudesAmbitieux : D.dureeEtudes) + " ans" +
        (etat.mental >= 4 ? ", ambitieux" : "") + ")</h3><div class='actions'>";
      D.etudes.forEach(function (e) {
        var fait = etat.etudes[e.id];
        var enCours = etat.etudeEnCours && etat.etudeEnCours.id === e.id;
        html += boutonAction("etudier", (fait ? "✓ " : "") + e.nom +
          (enCours ? " — encore " + etat.etudeEnCours.anneesRestantes + " an(s)" : ""),
          e.effet, "", ' data-etude="' + e.id + '"' + (fait ? " disabled" : ""));
      });
      html += "</div><h3>Formation courte (1 an)</h3><div class='actions'>" +
        boutonAction("apprendre-video", "Formation vidéo — 200 €", "Gains +25 % l'année suivante") +
        boutonAction("apprendre-livre", "Livres — 600 €", "Jauge +5, stress −2") + "</div>";
    }
    if (nom === "outils") {
      html += "<h3>Déménager (1 an)</h3><div class='actions'>";
      D.quartiers.forEach(function (q, i) {
        html += boutonAction("demenager", q.nom + (i === etat.quartier ? " — actuel" : ""),
          "Prix " + formatEuros(q.prix) + " · gains ×" + q.mult.toString().replace(".", ",") +
          (q.immobilier ? "" : " · aucun immobilier"), "dore", ' data-quartier="' + i + '"' + (i === etat.quartier ? " disabled" : ""));
      });
      html += "</div><h3>Soins</h3><div class='actions'>";
      D.soins.forEach(function (s) {
        html += boutonAction("soin", s.nom + " — " + formatEuros(s.prix),
          "Santé +" + s.sante + (s.stress ? ", stress " + s.stress : "") + (s.annee ? " · coûte un an" : " · immédiat"),
          "", ' data-soin="' + s.id + '"');
      });
      html += "</div><h3>Boutique</h3><div class='actions'>";
      D.boutique.forEach(function (o) {
        var possede = etat.objets.indexOf(o.id) !== -1;
        html += boutonAction("objet", (possede ? "✓ " : "") + o.nom + " — " + formatEuros(o.prix),
          o.effet, "", ' data-objet="' + o.id + '"' + (possede ? " disabled" : ""));
      });
      html += "</div><h3>Cartes réseau</h3>";
      if (!etat.cartes.length) html += '<p class="ligne">Aucune carte. Achète-en une ci-dessous (4 000 €).</p>';
      html += "<div class='actions'>";
      etat.cartes.forEach(function (c, i) {
        var def = D.cartes.filter(function (x) { return x.id === c.id; })[0];
        html += boutonAction("carte", def.nom + (c.utilisee ? " — utilisée" : " — activer " + formatEuros(def.prixActivation)),
          def.effet, "", ' data-carte="' + i + '"' + (c.utilisee ? " disabled" : ""));
      });
      D.cartes.forEach(function (c) {
        html += boutonAction("acheter-carte", "Recruter : " + c.nom + " — 4 000 €", c.effet, "", ' data-carte-id="' + c.id + '"');
      });
      html += "</div><h3>Immobilier" + (etat.krach ? " 📉 prix de krach" : "") + "</h3>";
      if (!D.quartiers[etat.quartier].immobilier) {
        html += '<p class="ligne">Aucun bien à acheter dans un quartier dangereux. Déménage d\'abord.</p>';
      } else {
        html += "<div class='actions'>";
        D.biens.forEach(function (b) {
          html += boutonAction("acheter-bien", b.nom + " — " + formatEuros(etat.prixBiens[b.id]),
            "Travaux " + b.travauxAnnees + " an(s) / " + formatEuros(b.travauxPrix) +
            " · loyer ~" + formatEuros(etat.prixBiens[b.id] * D.rendementLocatif) + "/an",
            "dore", ' data-bien="' + b.id + '"');
        });
        html += "</div>";
      }
      if (etat.biens.length) {
        html += "<h3>Mes biens</h3><div class='actions'>";
        etat.biens.forEach(function (b, i) {
          html += boutonAction("bien-travaux", b.nom + " — valeur " + formatEuros(b.valeur),
            b.travauxRestants > 0 ? "Travaux : encore " + b.travauxRestants + " an(s)"
              : b.loue ? "Loué : +" + formatEuros(b.valeur * D.rendementLocatif) + "/an"
              : "Ni loué ni en travaux", "dore", ' data-bien-index="' + i + '"');
          html += '<div class="rangee">' +
            boutonAction("bien-location", b.loue ? "Retirer de la location" : "Mettre en location", "", "", ' data-bien-index="' + i + '"') +
            boutonAction("bien-vendre", "Vendre " + formatEuros(b.valeur * etat.marcheImmo), "", "", ' data-bien-index="' + i + '"') +
            "</div>";
        });
        html += "</div>";
      }
      html += "<h3>Combiner</h3><p class='ligne'>Recettes d'objets : bientôt.</p>";
      html += "<h3>Vie</h3><div class='actions'>" +
        boutonAction("abandonner", "Abandonner cette vie", "Recommencer une nouvelle naissance", "danger") + "</div>";
    }
    if (nom === "journal") {
      html += "<h3>Journal de vie</h3>";
      html += etat.journal.map(function (j) {
        return '<p class="journal-ligne"><strong>' + j.age + " ans</strong> — " + echapper(j.texte) + "</p>";
      }).join("");
    }
    p.innerHTML = html;
  }
  function fermerPanneau() {
    panneauOuvert = null;
    $("panneau").classList.add("cache");
    document.querySelectorAll(".onglets button").forEach(function (b) { b.classList.remove("actif"); });
  }

  /* ---------- Coup dur & histogramme ---------- */
  function montrerCoupDur() {
    var c = etat.coupDur;
    $("coup-dur-titre").textContent = c.titre;
    $("coup-dur-texte").textContent = c.texte;
    var bon = /Promotion|Diplôme|réussi|providentiel/.test(c.titre);
    $("coup-dur").className = "coup-dur" + (bon ? " bon" : "");
    bip(bon ? 660 : 160, 0.35, bon ? "sine" : "sawtooth");
  }
  function demanderPari(titre, issues, confirmer) {
    pariEnAttente = confirmer;
    $("histo-titre").textContent = titre;
    var couleurs = { prison: "#e03a2f", echec: "#6b7280", gain: "#35c26e" };
    $("histo-barres").innerHTML = issues.map(function (issue) {
      var pct = Math.round(issue.proba * 10) / 10;
      return '<div class="histo-ligne"><div class="histo-tete"><span>' + echapper(issue.label) +
        "</span><strong>" + pct.toString().replace(".", ",") + ' %</strong></div>' +
        '<div class="histo-barre"><div style="width:' + Math.max(2, issue.proba) +
        "%;background:" + (couleurs[issue.type] || "#2f7fe0") + '"></div></div></div>';
    }).join("");
    $("histo").classList.remove("cache");
  }

  /* ---------- Fin de vie ---------- */
  function ecranFin() {
    montrer("fin");
    fermerPanneau();
    var top = etat.top;
    $("fin-top").textContent = fmtTop(top);
    $("fin-fortune").textContent = formatEuros(etat.fortune);
    var env = D.environnements[etat.envNiveau - 1];
    var branche = etat.branche ? D.branches[etat.branche] : null;
    $("fin-details").innerHTML =
      ligne("Âge au décès", etat.age + " ans") +
      ligne("Cause", echapper(etat.causeMort || "—")) +
      ligne("Né en", echapper(etat.pays) + " (" + env.nom.toLowerCase() + ")") +
      ligne("Traits de départ", "Mental " + etat.mental + "/4 · Savoir " + etat.savoir +
        "/4 · Santé " + etat.santeTrait + "/4 · Rareté top " + etat.rarete + " %") +
      (branche ? ligne("Parcours", branche.nom + " — " + echapper(branche.rangs[etat.rang].nom)) : "") +
      ligne("Top au départ → final", fmtTop(etat.topDepart) + " → " + fmtTop(top)) +
      ligne("Années de prison", etat.anneesPrison) +
      ligne("Biens détenus", etat.biens.length);
    dessinerGraphique();
  }
  function dessinerGraphique() {
    var canvas = $("fin-graphique"), ctx = canvas.getContext("2d");
    var W = canvas.width, H = canvas.height, marge = 46;
    ctx.clearRect(0, 0, W, H);
    var histo = etat.historique;
    if (histo.length < 2) return;
    var maxF = Math.max.apply(null, histo.map(function (h) { return h.fortune; }).concat([1000]));
    var minAge = histo[0].age, maxAge = histo[histo.length - 1].age;
    function x(age) { return marge + (age - minAge) / Math.max(1, maxAge - minAge) * (W - marge - 14); }
    function y(f) {
      var v = Math.log10(Math.max(0, f) + 1000), vmax = Math.log10(maxF + 1000);
      return H - 34 - (v / vmax) * (H - 70);
    }
    ctx.strokeStyle = "#262c40"; ctx.fillStyle = "#9aa3b8"; ctx.font = "20px system-ui";
    [10000, 100000, 1000000, 10000000].forEach(function (seuil) {
      if (seuil > maxF * 1.4) return;
      ctx.beginPath(); ctx.moveTo(marge, y(seuil)); ctx.lineTo(W - 14, y(seuil)); ctx.stroke();
      ctx.fillText(formatEuros(seuil), 2, y(seuil) + 6);
    });
    ctx.strokeStyle = "#d9a521"; ctx.lineWidth = 3.5; ctx.beginPath();
    histo.forEach(function (h, i) { i === 0 ? ctx.moveTo(x(h.age), y(h.fortune)) : ctx.lineTo(x(h.age), y(h.fortune)); });
    ctx.stroke();
    ctx.fillStyle = "#f2f4fa";
    ctx.fillText(minAge + " ans", marge, H - 8);
    ctx.fillText(maxAge + " ans", W - 76, H - 8);
  }

  /* ---------- Boucle d'action (API) ---------- */
  function apresAction() {
    if (etat.mort && !etat.coupDur) { ecranFin(); return; }
    rendreJeu();
  }
  async function gererAction(action, el) {
    var d = el.dataset;
    try {
      switch (action) {
        case "vol": case "vente": case "braquage": {
          if (action === "vente" && d.mode === "rien") {
            await envoyerAction("vente", { mode: "rien" }); return;
          }
          var chemin = "/api/vies/" + vieId + "/histogramme?action=" + action +
            (action === "vente" ? "&mode=" + encodeURIComponent(d.mode) : "") +
            (action === "braquage" ? "&cible=" + encodeURIComponent(d.cible) : "");
          var histo = await api(chemin);
          var titre = action === "vol" ? "Vol — issues possibles"
            : action === "vente" ? "Vente — " + d.mode
            : "Braquage — " + D.ciblesBraquage.filter(function (c) {
                return c.id === d.cible; })[0].nom;
          var params = action === "vente" ? { mode: d.mode }
            : action === "braquage" ? { cible: d.cible,
                choix_arrestation: $("choix-arrestation")
                  ? $("choix-arrestation").value : "assumer" }
            : {};
          demanderPari(titre, histo.issues, function () {
            return envoyerAction(action, params);
          });
          return;
        }
        case "abandonner":
          if (window.confirm("Abandonner cette vie et voir ton bilan ?")) {
            adopterVie(await api("/api/vies/" + vieId + "/abandon",
                                 { method: "POST" }));
            fermerPanneau();
            ecranFin();
          }
          return;
        case "vendre":
          await envoyerAction(action, { produit: +d.produit }); bip(880, 0.12); return;
        case "etudier":
          await envoyerAction(action, { etude: d.etude }); fermerPanneau(); return;
        case "demenager":
          await envoyerAction(action, { quartier: +d.quartier }); fermerPanneau(); return;
        case "soin":
          await envoyerAction(action, { soin: d.soin }); return;
        case "objet":
          await envoyerAction(action, { objet: d.objet }); return;
        case "carte":
          await envoyerAction(action, { index: +d.carte }); return;
        case "acheter-carte":
          await envoyerAction(action, { carte: d.carteId }); return;
        case "acheter-bien":
          await envoyerAction(action, { bien: d.bien }); return;
        case "bien-travaux": case "bien-location": case "bien-vendre":
          await envoyerAction(action, { index: +d.bienIndex }); return;
        case "apprendre-video": case "apprendre-livre":
          await envoyerAction(action, {}); fermerPanneau(); return;
        default:
          await envoyerAction(action, {});
          bip(560, 0.12);
          return;
      }
    } catch (e) {
      montrerErreur(e.message);
      if (etat && etat.branche && !etat.mort) rendreJeu();
    }
  }

  /* ---------- Branchements ---------- */
  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-action]");
    if (el && etat) gererAction(el.dataset.action, el);
    var brancheEl = ev.target.closest("[data-branche]");
    if (brancheEl && etat && !brancheEl.disabled) {
      (async function () {
        try {
          adopterVie(await api("/api/vies/" + vieId + "/branche", {
            method: "POST",
            body: JSON.stringify({ branche: brancheEl.dataset.branche })
          }));
          rendreJeu(); bip(560, 0.2);
        } catch (e) { montrerErreur(e.message); }
      })();
    }
    var modeEl = ev.target.closest("[data-mode]");
    if (modeEl && !modeEl.disabled) {
      modeChoisi = modeEl.dataset.mode;
      document.querySelectorAll("[data-mode]").forEach(function (b) {
        b.classList.toggle("mode-actif", b === modeEl);
      });
    }
  });
  document.querySelectorAll(".onglets button").forEach(function (b) {
    b.addEventListener("click", function () {
      if (panneauOuvert === b.dataset.panneau) fermerPanneau();
      else rendrePanneau(b.dataset.panneau);
    });
  });
  async function nouvelleVie() {
    if (!D) throw new Error("Données du jeu pas encore chargées, réessaie dans une seconde.");
    adopterVie(await api("/api/vies", {
      method: "POST", body: JSON.stringify({ mode: modeChoisi })
    }));
    ecranNaissance(true);
    bip(392, 0.25);
  }
  $("btn-vivre").addEventListener("click", async function () {
    try {
      var stockee = vieStockee();
      if (stockee && !window.confirm(
          "Une vie est en cours côté serveur. L'écraser par une nouvelle naissance ?")) return;
      await nouvelleVie();
    } catch (e) { montrerErreur(e.message); }
  });
  $("btn-continuer").addEventListener("click", async function () {
    try {
      var stockee = vieStockee();
      if (!stockee) return;
      adopterVie(await api("/api/vies/" + stockee.id));
      if (etat.phase === "naissance" || !etat.branche) ecranNaissance(false);
      else if (etat.mort) ecranFin();
      else rendreJeu();
    } catch (e) {
      montrerErreur(e.message);
      try { localStorage.removeItem(CLE_VIE); } catch (err) {}
      majBoutonContinuer();
    }
  });
  $("btn-recommencer").addEventListener("click", async function () {
    try { await nouvelleVie(); } catch (e) { montrerErreur(e.message); }
  });
  $("btn-partager").addEventListener("click", function () {
    var texte = "1% — Né en " + etat.pays + ", mort à " + etat.age + " ans avec " +
      formatEuros(etat.fortune) + " (top mondial " + fmtTop(etat.top) + ").";
    if (navigator.share) navigator.share({ title: "1%", text: texte }).catch(function () {});
    else if (navigator.clipboard) {
      navigator.clipboard.writeText(texte).then(function () {
        $("btn-partager").textContent = "Bilan copié ✓";
      });
    }
  });
  $("coup-dur-ok").addEventListener("click", function () {
    etat.coupDur = null;
    $("coup-dur").classList.add("cache");
    if (etat.mort) ecranFin(); else rendreJeu();
  });
  $("histo-annuler").addEventListener("click", function () {
    pariEnAttente = null;
    $("histo").classList.add("cache");
  });
  $("histo-confirmer").addEventListener("click", async function () {
    $("histo").classList.add("cache");
    if (pariEnAttente) {
      var f = pariEnAttente; pariEnAttente = null;
      try { await f(); } catch (e) { montrerErreur(e.message); }
    }
  });

  // Réglages
  $("reg-son").checked = reglages.son;
  $("reg-musique").checked = reglages.musique;
  $("reg-volume").value = reglages.volume;
  function sauverReglages() {
    reglages.son = $("reg-son").checked;
    reglages.musique = $("reg-musique").checked;
    reglages.volume = +$("reg-volume").value;
    try { localStorage.setItem(CLE_REGLAGES, JSON.stringify(reglages)); } catch (e) {}
    majMusique();
  }
  ["reg-son", "reg-musique", "reg-volume"].forEach(function (id) {
    $(id).addEventListener("change", sauverReglages);
  });

  dessinerGlobe();
  majBoutonContinuer();
  montrer("accueil");
  api("/api/donnees").then(function (donnees) {
    D = donnees;
  }).catch(function (e) {
    montrerErreur("Impossible de charger les données du jeu : " + e.message);
  });
})();
