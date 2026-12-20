# Coach v3 : progression, FTP, bilan des efforts, W/kg, records, objectif, manette, forme du matin

Demande : « Fais tout » sur les 8 propositions. L'utilisateur travaille en autonomie (« fais tout toi-même ») :
les choix ci-dessous sont les miens. Priorité de l'utilisateur : mieux grimper et aller plus vite sur le plat,
4 jours par semaine. Matériel : Elite Novo Force (manette 1 à 8), capteur de vitesse seul, ceinture cardio.

## Objectifs / non-objectifs

- Objectif : que le coach fasse progresser semaine après semaine sans tests à répétition, et que l'utilisateur voie
  ses progrès en montée (W/kg, records, temps sur un col).
- Non-objectifs : synchroniser la montre Amazfit (sommeil, VFC) ; plans de plusieurs objectifs à la fois.
- Anti-objectifs : baisser la FTP tout seul ; changer la manette toutes les 30 s ; une question bloquante chaque matin.

## Approches considérées

1. **Tout calculer depuis l'historique (retenue)** : paliers, FTP proposée, bilans sont des fonctions pures des
   séances enregistrées. Rien de nouveau à stocker sauf les réglages (poids, objectif, forme du jour). Pas de
   migration, l'import/export continue de marcher, tout est testable.
2. Stocker un état de progression par type : plus simple à lire mais se désynchronise si on supprime ou importe
   une séance.
3. Progression par l'intensité (+1 % par palier) : contraire à « on rallonge les efforts », et vite trop dur.

## 1. Paliers de progression (séances clé)

Chaque type à intervalles (seuil, force, sur-sous, VO2, sweet spot, tempo long, accélérations) a un palier 1 à 8,
recalculé depuis les séances `coach-<type>`, dans l'ordre :
- séance **réussie** (tous les efforts tenus, voir §3) et ressenti absent ou ≤ 7 → palier + 1 ;
- ressenti ≥ 9, ou un effort « manqué » → palier − 1 ;
- sinon (effort « juste », séance arrêtée avant la fin…) → inchangé. Bornes 1 et 8. Départ : palier 1.

Le palier plafonne le **temps d'effort total** : `plafond = base × 1,12^(palier−1)` minutes (arrondi), bases :
seuil 24, force 24, sur-sous 16, VO2 12, sweet spot 30, tempo long 30, accélérations 6. Le constructeur de séance
choisit, parmi les répétitions du type et n entre min et max qui tiennent dans le temps, la combinaison au plus
grand temps d'effort ≤ plafond (à égalité, la répétition la plus longue) ; si aucune ne respecte le plafond, la plus
petite combinaison au minimum de répétitions. Le temps libéré passe en endurance 65 % (comme aujourd'hui).
Sans palier (séances hors coach), l'algorithme actuel est inchangé. L'écran affiche « Palier 3 » et ce qui
changera la prochaine fois si c'est réussi.

## 2. FTP proposée automatiquement

Après chaque séance (résumé de fin et fiche de la séance) : si 95 % de la meilleure puissance sur 20 min de la
séance dépasse la FTP actuelle d'au moins 3 W, carte « Nouvelle FTP ? » avec le calcul et un bouton « Mettre ma FTP
à X W ». Le test en rampe garde son calcul (75 % de la meilleure minute). Jamais de baisse automatique.

## 3. Bilan de chaque effort

Pour une séance guidée : chaque étape « effort » donne cible (W), moyenne (W), % de la cible, durée tenue, et la
cadence moyenne si un capteur de cadence l'a fournie. Statut : **tenu** ≥ 95 % et durée ≥ 90 % de l'étape ;
**juste** 90–95 % ; **manqué** < 90 % ou durée < 90 %. Affiché dans le résumé de fin et la fiche de la séance,
avec une phrase : « 3 efforts sur 3 tenus : palier suivant la prochaine fois ».

## 4. Poids, W/kg, temps sur un col

Réglages : « Ton poids (kg) » (`riderKg`, cycliste seul ; le poids cycliste + vélo existant reste pour la vitesse
sur route). Profil : carte « Watts par kilo » (FTP/kg, records 5 min et 20 min en W/kg, repère indicatif :
< 2,5 loisir, 2,5–3,2 bon niveau, 3,2–4 très bon, > 4 compétition). Route : liste des **montées** détectées
(≥ 40 m de D+ et pente moyenne ≥ 3 %, segments de montée continus avec tolérance de 10 m de redescente), avec
longueur, pente moyenne, D+, et temps estimé à 90 % de la FTP (montée courte ≤ 20 min : 100 %), calculé avec la
physique existante et le poids cycliste + vélo ; plus le temps estimé de toute la route à 70 % de la FTP.

## 5. Records de puissance

Carte « Courbe de puissance » existante + W/kg à côté de chaque record si le poids est connu, et carte « Progression
des records » : pour 5 s / 1 min / 5 min / 20 min (choix segmenté), le meilleur de chaque mois sur 12 mois (barres).

## 6. Objectif daté

Écran Coach, « Mon objectif » : nom + date (une seule). Effets :
- compte à rebours sur l'accueil et le coach (« J-23 : Ventoux ») ;
- semaines comptées à rebours depuis la semaine de l'objectif (k = 0) : k = 0 **affûtage** (besoin : une séance clé
  montée courte, conseillée 45 min ; pas de longue ni de renfo ; le jour J : « C'est le jour J ! », rien d'autre) ;
  k ≥ 1 : allégée si k multiple de 4, sinon progression ; k = −1 (semaine après) : allégée (récupération) ;
- objectif passé de plus d'une semaine ou à plus de 26 semaines : cycle normal depuis l'activation.

## 7. Manette conseillée pendant les séances guidées

Vitesse de référence `vref` = vitesse pour 75 % de la FTP au niveau habituel (réglage « niveau par défaut »).
Pour une étape d'effort, si la vitesse à tenir au niveau actuel sort de [0,8·vref ; 1,25·vref] (étape
« cadence basse » : bornes × 0,75), on conseille le niveau dont la vitesse est la plus proche de la référence. Les
étapes non-effort gardent le niveau. Affichage « Manette : 5 » dans le panneau de séance (mis en avant si différent),
et l'annonce vocale de l'étape ajoute « Passe au niveau 5. » quand il faut changer. Les étapes de force portent
`lowCadence: true` (annonce « Cadence basse, 60 à 70. »).

## 8. Forme du matin

Accueil, carte du coach : « Comment tu te sens ? Bien / Moyen / Fatigué » (une touche, modifiable, pour le jour même ;
réglage `dayForm: {day, value}`). Fatigué → comme un effort intense récent (séances clé déconseillées, endurance ou
récupération ; renfo → mobilité) ; si en plus la fraîcheur < −15 : repos. Moyen → la séance clé reste conseillée,
durée proposée un cran plus courte, raison « Forme moyenne : version courte ». Bien ou pas de réponse → inchangé.

## Laissé au constructeur

Mise en page, textes exacts, ordre des cartes, tests.
