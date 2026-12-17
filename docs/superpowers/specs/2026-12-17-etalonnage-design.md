# Test d'étalonnage (roue libre) : design

Date : 2026-12-17. Validé par l'utilisateur (« Oui » au principe proposé).

## Problème

La puissance vient du tableau Elite, valable pour un réglage « nominal ». Pression du pneu et serrage du rouleau
varient d'une séance à l'autre, et l'utilisateur ne peut pas les reproduire exactement. Il faut des séances comparables.

## Principe

Test de roue libre : roue lancée au-dessus de 35 km/h, l'utilisateur arrête de pédaler, l'app mesure le temps
pour passer de 32 à 16 km/h, à un niveau de manette fixe (niveau 1 par défaut, enregistré avec la référence).

Modèle : en roue libre, m·dv/dt = −F(v), où m est une masse équivalente inconnue (roue + volant d'inertie) et F la force
de freinage. Le premier test sert de **référence** et est supposé égal au réglage nominal d'Elite :
F_ref(v) = P_Elite(v, niveau) / v. On en déduit m = T_ref / ∫ dv / F_ref(v).

Un test ultérieur donne T. On cherche le **frottement en plus** ΔF (en newtons, constant) tel que
∫ m / (F_ref(v) + ΔF) dv = T, par dichotomie (fonction monotone de ΔF).

Correction : P(v) = calib · P_Elite(v, niveau) + ΔF · v. Elle est **additive** : un pneu ou un rouleau plus serré ajoute à peu près
le même frottement quel que soit le niveau de la manette.

## Comportement

- Écran « Étalonnage » (Réglages, et lien depuis l'écran Capteurs) : consignes, puis test guidé.
  1. « Accélère au-dessus de 35 km/h ».
  2. Au-dessus de 35 km/h pendant 2 s : « Arrête de pédaler ! » avec un bip.
  3. Mesure jusqu'à 14 km/h (30 s maximum).
  4. Résultat.
- Mesure : vitesses calculées entre événements CSC successifs (horodatage au 1/1024 s, rebouclage géré),
  passages à 32 puis 16 km/h interpolés. Refus si la vitesse remonte de plus de 1,5 km/h (on a repédalé), si un
  passage manque, ou si les données sont trop rares.
- Premier test réussi : « Enregistrer comme référence » (T_ref, niveau, date).
- Tests suivants : écart affiché en W à 30 km/h, et bouton « Appliquer ». La correction est gardée dans les réglages
  et s'applique à toutes les séances suivantes jusqu'au prochain test.
  Écart de plus de 30 % sur le temps : avertissement (capteur, pneu à plat, rouleau qui patine), mais application possible.
- La correction est enregistrée avec chaque séance (`offsetN`) et dans le brouillon. Le recalcul de l'historique l'utilise.
- L'écran Capteurs montre la correction en cours et la date du dernier test.
- « Réinitialiser » : supprime la référence et la correction.
- Le mode simulation (?sim=1) sait simuler une roue libre pour tester l'écran.

## Limites assumées

- La justesse absolue dépend de la proximité entre le réglage de référence et celui d'Elite. Seul un capteur
  de puissance peut le vérifier.
- Le test doit être fait au niveau de la référence.
