# Inventaire « 1% » — observé / inféré / non vérifié

Reconstruction du premier build (v0.1.0) à partir de 3 vies jouées sur
l'interface publique du jeu d'origine (aucun code source, aucun asset récupéré).
Implémentation 100 % originale ; en attente d'alignement sur le repo du
développeur si celui-ci le transmet. **Pas de publication commerciale tant que
le périmètre exact de l'autorisation n'est pas confirmé.**

## Observé en partie (repris en mécanique)

- Accueil noir étoilé, globe en points, étiquettes de pays en % de naissances
  (Inde 17 %, France 0,5 %, source ONU/Insee arrondie), modes de jeu, bouton
  « Vivre », réglages son/musique/volume.
- Naissance pondérée par les naissances par pays ; révélation de 4 jauges /4 :
  Mental, Savoir, Environnement, Santé ; rareté globale.
- Savoir détermine l'âge de départ (en retard 20 ans, à l'heure 18, avance
  plus tôt) ; Santé /10 (excellente 10, en forme 9…) ; Environnement
  dangereux/défavorisé/stable/aisé/riche avec multiplicateur de gains
  (~×0,6 à ×1,25), cartes réseau de départ, immobilier absent si dangereux,
  métier de rue imposé si dangereux ; Mental ambitieux = études en 3 ans
  au lieu de 4.
- Écran de jeu : âge, santé /10 segmentée, « −1 santé dans X ans », fortune
  en très gros, Top mondial % avec delta depuis le départ, carte d'action
  principale (bleu légal, rouge illégal, doré immobilier), onglets
  Métier/Apprendre/Outils en panneaux bas, journal, notifications en une
  ligne, coups durs plein écran. Chaque action coûte un an.
- Top % : points réellement affichés en partie — 0 € ≈ 76 %, 13,5 k€ ≈ 23 %,
  47,6 k€ ≈ 15 %, 112 k€ ≈ 9,5 %, 271 k€ ≈ 7,6 %, 627 k€ ≈ 5,9 %,
  907 k€ ≈ 5,1 %, 1,5 M€ ≈ 4,5 %, 4,9 M€ ≈ 3,3 %, 19,8 M€ ≈ 2,2 %.
  Le build interpole logarithmiquement entre ces ancres (`js/data.js`).
  **Écart noté** : le panneau d'information du jeu affiche des seuils
  différents (10 k€/100 k€/1 M€/10 M€) ; le build suit les valeurs
  réellement affichées en partie, pas le panneau.
- 3 branches × 5 rangs, promotion par ancienneté + jauge. Conditions
  observées : Guetteur→Dealer ancienneté 2 + crédibilité 40,
  Dealer→Chef de bande 3 + 60, Chef→Parrain 5 + 75,
  Vendeur au téléphone→Courtier 4 + réputation 40, Courtier→Patron 8 + 60.
- Finance : salaire annuel croissant avec l'ancienneté (+3 %/an) et le
  quartier, 3 appels par an, 2 produits par client (rendement promis,
  commission), vérifier (1re gratuite puis stress +1, révèle la qualité),
  flair 2/an fiabilité 60 %, passer, carnet clients limité croissant avec le
  rang, clients ~1 % du portefeuille par an, départ après 10 ans ou produit
  toxique (remboursement 2× commission, coup dur), finir l'année =
  salaire + portefeuille + loyers.
- La rue : Guetteur, vol avec histogramme à 5 issues (prison 1 an, échec,
  3 gains), risque prison de départ 10 % croissant par vol, préparation en
  années réduisant le risque ; Dealer et + : vente en modes
  Rien/Discret/Normal/À fond (prison ~3/7/12 %), histogramme 4 issues,
  jauges police/rivalité ; Chef/Parrain : braquages (cibles, gros gains,
  prison ~30 % pour la bijouterie), choix assumer/donner un homme à
  l'arrestation aux rangs élevés ; prison = santé −1, crédibilité −10
  (assumer +15), temps avancé d'un coup. Histogrammes en barres colorées
  proportionnelles, % prison chiffré.
- Apprendre : études Finance/Droit/Communication/Médecine, 4 ans (3 si
  ambitieux) ; vidéos/livres à effets temporaires.
- Outils : déménager (5 quartiers, prix, multiplicateurs), soins
  (médicaments/hôpital/vacances : santé/stress contre argent/année),
  boutique d'objets permanents par branche, réseau (cartes
  avocat/banquier/journaliste activables contre argent), combiner.
- Immobilier (absent si dangereux) : biens du studio au gros bien, travaux
  en années en parallèle, prix fluctuants + krach périodique (badge, prix
  cassés), à la fin louer (revenu annuel) ou vendre.
- Événements : krach ~1 an sur 10 (portefeuille/clients touchés), maladie
  santé −1, vieillesse (santé qui baisse après ~40-45 ans selon trait),
  mort à santé 0, situations temporaires (opération de police = prison
  doublée, coin favorable = gains ×2) en notifications.
- Fin : bilan plein écran (Top final, fortune, âge/pays/cause, traits de
  départ, graphique de fortune avec repères), recommencer, partager.

## Inféré / extrapolé (cohérent, documenté, à aligner sur le repo)

- Rangs supérieurs non atteints en inventaire : Finance « Directeur de
  fonds » puis « Magnat de la finance » (salaires, conditions 8+75, 10+85),
  Rue Parrain→Président (7+88). Noms sobres, inventés pour ce build.
- Formules exactes inconnues : salaire de base par rang, commissions,
  gains de vente/braquage, prix des quartiers/soins/objets/cartes/biens,
  probabilités d'événements, déclin de santé, rareté globale. Valeurs
  calibrées par simulation de milliers de vies (voir README), toutes
  éditables dans `js/data.js`.
- Effets précis des études (emprunt/flair, prison sans coût santé,
  audience +60 %, +1 santé/5 ans), des cartes réseau et des objets :
  interprétations simples des libellés observés.
- Coût de la vie annuel ajouté pour éviter l'accumulation infinie des
  salaires de fin de carrière (non observé tel quel).
- Pondérations des pays au-delà de l'Inde et de la France : ordres de
  grandeur ONU arrondis, « Reste du monde » pour boucler à 100 %.

## Non vérifié / reconstruction originale assumée

- **Branche Influence entièrement reconstruite** (non observée en
  inventaire) : publier des vidéos par année, audience, revenus
  pub/sponsors, risque bad buzz, promotions à l'audience
  (Vidéaste → Influenceur → Créateur confirmé → Star des réseaux → Icône
  mondiale). À remplacer par la vraie mécanique si le repo arrive.
- Modes Classée / Vie du jour / Personnalisée : affichés « bientôt »,
  aucun faux compte ni classement inventé.
- Combiner : laissé « bientôt », aucune recette observée, aucune inventée.
- Sons et musique d'origine : non captés de façon fiable ; le build utilise
  de petits sons WebAudio originaux, coupés par défaut.
- Illettrisme : non rencontré sur les 3 vies d'inventaire (une partie plus
  ancienne l'avait montré : métiers bloqués sans savoir lire) ; non
  implémenté dans ce build.
- Persistance, partage et bilan : comportements reconstruits de façon
  standard (localStorage, Web Share / presse-papier).
