"use strict";
/*
 * gameData.js — Toutes les données éditables du jeu (équilibrage).
 * Porté tel quel depuis le premier build v0.1.0 (js/data.js), aucun
 * rééquilibrage dans ce lot. Reconstruction originale : aucun code ni
 * asset repris du site d'origine.
 * Modifie les chiffres ici, le moteur (gameEngine.js) les lira tels quels.
 * Données versionnées : une vie garde la version avec laquelle elle a commencé.
 *
 * tier pays : 1 = très défavorisé ... 5 = très aisé (influence les traits de naissance)
 * poids : part approximative des naissances mondiales (%), source ONU/Insee arrondie.
 */
const GAME_DATA = {

  pays: [
    { nom: "Inde", poids: 17.0, tier: 2 },
    { nom: "Chine", poids: 6.0, tier: 3 },
    { nom: "Nigeria", poids: 7.0, tier: 1 },
    { nom: "Pakistan", poids: 6.0, tier: 1 },
    { nom: "Indonésie", poids: 5.0, tier: 2 },
    { nom: "RD Congo", poids: 4.0, tier: 1 },
    { nom: "Éthiopie", poids: 3.5, tier: 1 },
    { nom: "États-Unis", poids: 3.5, tier: 5 },
    { nom: "Bangladesh", poids: 3.0, tier: 2 },
    { nom: "Brésil", poids: 2.5, tier: 3 },
    { nom: "Philippines", poids: 2.3, tier: 2 },
    { nom: "Égypte", poids: 2.2, tier: 2 },
    { nom: "Mexique", poids: 2.0, tier: 3 },
    { nom: "Tanzanie", poids: 1.6, tier: 1 },
    { nom: "Vietnam", poids: 1.5, tier: 3 },
    { nom: "Iran", poids: 1.4, tier: 3 },
    { nom: "Turquie", poids: 1.4, tier: 3 },
    { nom: "Ouganda", poids: 1.4, tier: 1 },
    { nom: "Russie", poids: 1.3, tier: 3 },
    { nom: "Thaïlande", poids: 1.2, tier: 3 },
    { nom: "Kenya", poids: 1.2, tier: 2 },
    { nom: "Myanmar", poids: 1.1, tier: 1 },
    { nom: "Irak", poids: 1.1, tier: 2 },
    { nom: "Afghanistan", poids: 1.1, tier: 1 },
    { nom: "Algérie", poids: 1.0, tier: 2 },
    { nom: "Soudan", poids: 1.0, tier: 1 },
    { nom: "Japon", poids: 0.7, tier: 5 },
    { nom: "Allemagne", poids: 0.7, tier: 5 },
    { nom: "Royaume-Uni", poids: 0.6, tier: 5 },
    { nom: "France", poids: 0.5, tier: 5 },
    { nom: "Italie", poids: 0.4, tier: 4 },
    { nom: "Espagne", poids: 0.3, tier: 4 },
    { nom: "Reste du monde", poids: 16.5, tier: 2 }
  ],

  // Ancres Top mondial % selon fortune (€) — valeurs réellement affichées en partie
  // lors de l'inventaire. Interpolation logarithmique entre ancres (gameEngine.js).
  ancresTop: [
    { fortune: -100000, top: 97 },
    { fortune: -10000, top: 90 },
    { fortune: 0, top: 76 },
    { fortune: 13500, top: 23 },
    { fortune: 47600, top: 15 },
    { fortune: 112000, top: 9.5 },
    { fortune: 271000, top: 7.6 },
    { fortune: 627000, top: 5.9 },
    { fortune: 907000, top: 5.1 },
    { fortune: 1500000, top: 4.5 },
    { fortune: 4900000, top: 3.3 },
    { fortune: 19800000, top: 2.2 },
    { fortune: 100000000, top: 1.2 },
    { fortune: 1000000000, top: 0.4 }
  ],

  // Jauges de naissance /4
  traits: {
    mental: ["Prudent", "Équilibré", "Déterminé", "Ambitieux"],
    savoir: ["En retard", "À l'heure", "En avance", "Précoce"],
    sante: ["Fragile", "Moyenne", "En forme", "Excellente"]
  },
  ageDepartParSavoir: [20, 18, 17, 16],      // index = savoir - 1
  santeParTrait: [7, 8, 9, 10],              // santé /10 de départ

  // Environnement de naissance (niveau 1..5) puis quartiers de déménagement
  environnements: [
    { nom: "Dangereux", mult: 0.6, fortuneDepart: 0, cartes: 0, immobilier: false, rueForcee: true },
    { nom: "Défavorisé", mult: 0.8, fortuneDepart: 0, cartes: 0, immobilier: true, rueForcee: false },
    { nom: "Stable", mult: 1.0, fortuneDepart: 1000, cartes: 1, immobilier: true, rueForcee: false },
    { nom: "Aisé", mult: 1.12, fortuneDepart: 6000, cartes: 2, immobilier: true, rueForcee: false },
    { nom: "Riche", mult: 1.25, fortuneDepart: 25000, cartes: 2, immobilier: true, rueForcee: false }
  ],
  quartiers: [
    { nom: "Quartier dangereux", prix: 0, mult: 0.6, immobilier: false },
    { nom: "Quartier défavorisé", prix: 500, mult: 0.8, immobilier: true },
    { nom: "Quartier stable", prix: 3000, mult: 1.0, immobilier: true },
    { nom: "Quartier aisé", prix: 15000, mult: 1.12, immobilier: true },
    { nom: "Quartier riche", prix: 60000, mult: 1.25, immobilier: true }
  ],

  // 3 branches × 5 rangs.
  // req : conditions pour PASSER au rang suivant (ancienneté au rang + jauge).
  // Finance : jauge = réputation /100. Rue : crédibilité /100.
  // Influence : jauge = audience (abonnés), reconstruction originale (non observée).
  branches: {
    finance: {
      nom: "Finance", couleur: "#2f7fe0", jauge: "Réputation",
      rangs: [
        { nom: "Vendeur au téléphone", salaire: 14000, clientsMax: 6,  req: { anciennete: 4, jauge: 40 } },
        { nom: "Courtier",              salaire: 32000, clientsMax: 12, req: { anciennete: 8, jauge: 60 } },
        { nom: "Patron",                salaire: 65000, clientsMax: 20, req: { anciennete: 8, jauge: 75 } },
        { nom: "Directeur de fonds",    salaire: 140000, clientsMax: 30, req: { anciennete: 10, jauge: 85 } },
        { nom: "Magnat de la finance",  salaire: 350000, clientsMax: 45, req: null }
      ]
    },
    rue: {
      nom: "La rue", couleur: "#e03a2f", jauge: "Crédibilité",
      rangs: [
        { nom: "Guetteur",       req: { anciennete: 2, jauge: 40 } },
        { nom: "Dealer",         req: { anciennete: 3, jauge: 60 } },
        { nom: "Chef de bande",  req: { anciennete: 5, jauge: 75 } },
        { nom: "Parrain",        req: { anciennete: 7, jauge: 88 } },
        { nom: "Président",      req: null }
      ]
    },
    influence: {
      nom: "Influence", couleur: "#9b4de0", jauge: "Audience",
      rangs: [
        { nom: "Vidéaste",          req: { anciennete: 2, jauge: 10000 } },
        { nom: "Influenceur",       req: { anciennete: 3, jauge: 100000 } },
        { nom: "Créateur confirmé", req: { anciennete: 4, jauge: 500000 } },
        { nom: "Star des réseaux",  req: { anciennete: 5, jauge: 2000000 } },
        { nom: "Icône mondiale",    req: null }
      ]
    }
  },

  // La rue — vente (Dealer et +) : risque prison %, gain de base annuel (€)
  modesVente: [
    { id: "rien",    nom: "Rien",    prison: 0,  gainBase: 0 },
    { id: "discret", nom: "Discret", prison: 3,  gainBase: 9000 },
    { id: "normal",  nom: "Normal",  prison: 7,  gainBase: 20000 },
    { id: "afond",   nom: "À fond",  prison: 12, gainBase: 42000 }
  ],
  // Braquages (Chef de bande et +)
  ciblesBraquage: [
    { id: "superette", nom: "Supérette", prison: 15, gainMin: 8000,   gainMax: 25000,  anneesPrison: 2 },
    { id: "bijouterie", nom: "Bijouterie", prison: 30, gainMin: 60000, gainMax: 180000, anneesPrison: 3 },
    { id: "banque",    nom: "Banque",    prison: 45, gainMin: 250000, gainMax: 900000, anneesPrison: 4 }
  ],

  etudes: [
    { id: "finance", nom: "Finance", effet: "Emprunt possible, flair +1 par an" },
    { id: "droit", nom: "Droit", effet: "La prison ne coûte plus de santé" },
    { id: "communication", nom: "Communication", effet: "Audience +60 % à chaque publication" },
    { id: "medecine", nom: "Médecine", effet: "+1 santé tous les 5 ans" }
  ],
  dureeEtudes: 4, dureeEtudesAmbitieux: 3,

  soins: [
    { id: "medicaments", nom: "Médicaments", prix: 300, sante: 1, stress: 0, annee: false },
    { id: "hopital", nom: "Hôpital", prix: 4000, sante: 2, stress: -2, annee: true },
    { id: "vacances", nom: "Vacances", prix: 2500, sante: 1, stress: -5, annee: true }
  ],

  // Boutique : objets permanents (un par branche + un général)
  boutique: [
    { id: "costume", nom: "Costume impeccable", branche: "finance", prix: 3000, effet: "Commissions +20 %" },
    { id: "moto", nom: "Moto rapide", branche: "rue", prix: 6000, effet: "Risque de prison −2 pts" },
    { id: "studio", nom: "Studio pro", branche: "influence", prix: 8000, effet: "Audience +30 % par publication" },
    { id: "montre", nom: "Montre de luxe", branche: "toutes", prix: 20000, effet: "Jauge de branche +5 (une fois)" }
  ],

  // Cartes réseau : activables contre argent, effet ponctuel fort
  cartes: [
    { id: "avocat", nom: "Avocat", prixActivation: 5000, effet: "Annule la prochaine peine de prison" },
    { id: "banquier", nom: "Banquier", prixActivation: 3000, effet: "Emprunt de 20 000 € à 0 % (remboursé sur les gains)" },
    { id: "journaliste", nom: "Journaliste", prixActivation: 3000, effet: "Annule le prochain bad buzz / +50 % audience" }
  ],

  biens: [
    { id: "studio", nom: "Studio", prix: 45000, travauxAnnees: 1, travauxPrix: 6000 },
    { id: "appartement", nom: "Appartement", prix: 140000, travauxAnnees: 2, travauxPrix: 20000 },
    { id: "maison", nom: "Maison", prix: 320000, travauxAnnees: 2, travauxPrix: 45000 },
    { id: "immeuble", nom: "Immeuble", prix: 900000, travauxAnnees: 3, travauxPrix: 150000 },
    { id: "domaine", nom: "Domaine", prix: 3000000, travauxAnnees: 3, travauxPrix: 500000 }
  ],
  rendementLocatif: 0.05,      // loyer annuel = 5 % de la valeur
  plusValueTravaux: 1.45,      // valeur après travaux = prix d'achat × 1,45

  evenements: {
    probaKrach: 0.10,          // ~1 an sur 10
    probaMaladie: 0.06,
    probaSituation: 0.10,      // opération de police OU coin favorable
    ageVieillesse: 42          // la santé commence à baisser vers 40-45 ans
  }
};

module.exports = GAME_DATA;
