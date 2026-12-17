# Précision et statistiques : design

Date : 2026-12-17. L'utilisateur a validé toutes les suggestions sauf la comparaison avec un capteur de puissance.

## 1. Puissance dynamique (inertie)

La courbe Elite vaut à vitesse stable. Sur un home trainer classique, une partie de l'effort lance le volant d'inertie
(accélération), et le volant rend cette énergie quand on arrête de pédaler.

P = calib · P_Elite(v, niveau) + ΔF · v + m · v · dv/dt, bornée à 0.

- m : masse équivalente (roue + volant), **mesurée par le test de roue libre de référence**
  (m = T_ref / ∫ dv / F_ref). Sans référence : 10 kg par défaut (valeur prudente, sous-corrige plutôt que l'inverse).
- dv/dt : différence centrée sur 2 s (v_t − v_{t−2}) / 2. Une accélération de plus de 3 m/s² est physiquement
  impossible ici : on la traite comme un trou dans les données (reprise après pause) et on n'applique pas le terme d'inertie.
- En roue libre, le terme d'inertie compense la courbe : la puissance tombe à 0. Si un capteur de cadence indique
  0 tr/min, la puissance vaut 0.
- Version de courbe 3 : l'historique est recalculé une fois, comme pour la version 2.

## 2. Confirmation de la manette

Au moment de « Commencer » ou « Reprendre », l'app demande « Manette du Novo Force sur le niveau N ? », avec − / +
pour corriger. La séance démarre au niveau confirmé.

## 3. Cadence (prête pour un capteur)

- Lecture du pédalier dans la caractéristique CSC : capteur combiné, ou capteur de cadence seul connecté en plus
  (nouvelle ligne « Capteur de cadence » sur l'écran Rouler).
- Cadence en tr/min (compteur 16 bits, 0 après 3 s sans tour de pédalier). Elle est affichée en séance si un capteur
  envoie des données, enregistrée (`cad`), moyennée dans le résumé et exportée dans le TCX (`<Cadence>`).

## 5. Puissance normalisée et charge

- Puissance normalisée (NP) : moyenne glissante sur 30 s, puissance 4, moyenne, racine 4e. Il faut au moins 30 s.
- Intensité = NP / FTP ; charge (TSS) = heures × intensité² × 100.
- La FTP utilisée est celle du moment de la séance (enregistrée dans la séance), sinon la FTP actuelle.

## 6. Courbe de forme

Charge quotidienne → forme (moyenne exponentielle sur 42 jours), fatigue (7 jours), fraîcheur = forme − fatigue
de la veille. Graphique des 90 derniers jours dans Profil, avec les valeurs du jour.

## 7. Test de FTP

Séance prête à l'emploi « Test de FTP (rampe) » : 5 min d'échauffement à 45 %, puis paliers d'une minute de 50 % à 150 %
(+10 % par minute), et retour au calme. On s'arrête quand on ne peut plus tenir. FTP = 75 % de la meilleure minute.
Le détail de l'activité propose « Mettre à jour ma FTP ».

## 8. Efficacité cardio

EF = NP / FC moyenne, pour les séances d'au moins 20 min, avec FC, d'intensité < 0,8. Valeur affichée dans le détail
et tendance (10 dernières séances d'endurance) dans Profil.

## 9. Rappel de sauvegarde

Date du dernier export enregistrée. Bandeau sur l'accueil s'il y a au moins 5 activités et aucun export depuis 30 jours,
ou jamais, avec un bouton « Sauvegarder ».

## 10. Échauffement avant l'étalonnage

L'écran d'étalonnage propose « Échauffement de 10 min » (compte à rebours, vitesse en direct, bip à la fin, bouton
pour passer), puis enchaîne sur le test.
