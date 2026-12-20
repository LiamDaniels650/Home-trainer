# Coach personnalisé : conception

Date : 2026-12-20. Remplace la partie « Coach » de `2026-12-20-coach-renforcement-design.md` (le renforcement reste).
Validé par l'utilisateur au fil de la conversation (« 1. … 5. », renfo dès 15 min, vélo et renfo au choix chaque jour
depuis l'accueil).

## Intention

Le coach doit coller à l'utilisateur : progresser pour mieux grimper et aller plus vite sur le plat, 4 jours par
semaine, en choisissant chaque jour quoi faire et combien de temps, sans abîmer l'entraînement. Il fait l'étalonnage de
roue libre à chaque début de séance. Aucun point sensible.

- Anti-objectifs : un plan qui impose ; raccourcir une séance en baissant l'intensité ; compter des jours d'absence
  comme manqués.

## Approches

1. **Contenu de la semaine + recommandation du jour** (retenu) : le coach fixe ce que la semaine doit contenir ; chaque
   jour il recommande le plus utile selon les jours précédents ; l'utilisateur peut choisir autre chose.
2. Jours à rôle fixe (version actuelle) : simple, mais ne laisse pas choisir. Écarté.
3. Plan jour par jour recalculé à chaque séance : rigide à lire, déroutant quand on choisit autre chose. Écarté.

## Semaine

- Contenu d'une semaine de progression : 1 séance clé **montée**, 1 séance clé **plat**, 1 **sortie longue**,
  1 **renfo**. Le renfo peut se faire le même jour que le vélo.
- Cycle : 3 semaines de progression, 1 allégée (une seule séance clé, la plus ancienne des deux ; sortie longue
  remplacée par de l'endurance ; renfo Express).
- Jours d'entraînement disponibles = jours choisis moins les absences. Si moins de jours vélo que de besoins vélo :
  on retire d'abord la sortie longue, puis la séance clé plat.
- Retour après une absence de 7 jours ou plus : semaine de reprise (traitée comme une semaine allégée).
- Une activité compte pour un besoin selon son type : séances clé (ids ci-dessous), sortie longue = séance ≥ 75 min ou
  sortie dehors ≥ 90 min, renfo = un renfo. Sortie dehors < 90 min d'intensité ≥ 0,85 : séance clé montée.
  Le reste est du bonus (endurance).

## Calibration

Tant qu'aucun test de FTP en rampe n'a été fait depuis 42 jours avant l'activation, la recommandation vélo est le
**test de FTP en rampe** (il compte comme séance clé montée). Pas d'étalonnage ajouté : l'utilisateur le fait à chaque
séance. Le résultat du test propose la nouvelle FTP (déjà existant).

## Recommandation du jour (vélo)

Dans l'ordre : absence → rien ; fraîcheur < −25 → repos ; calibration à faire → rampe ; effort intense < 36 h ou
dernier ressenti ≥ 9 → la sortie longue si elle reste et qu'on est samedi/dimanche, sinon endurance (les séances clé
sont « déconseillées aujourd'hui » avec la raison) ; sinon séance clé restante (montée/plat : la moins récente) ;
samedi/dimanche avec sortie longue restante → sortie longue ; s'il reste autant de besoins que de jours, on ne peut plus
attendre : le besoin restant le plus important ; semaine complète → endurance en bonus ou repos.
Jour non prévu : « Repos conseillé », mais tout reste possible.

Options proposées : chaque besoin restant + Endurance + Récupération, marqués Conseillé / Possible / Déconseillé
(raison). Tout est lançable.

## Séances vélo à la durée choisie

Durées : 30, 45, 60, 75, 90, 120 min (test rampe : durée fixe). Construction : échauffement 10 min (8 à 30 min),
retour au calme 5 min (4 à 30 min) ; bloc principal = répétitions de la plus longue durée d'effort qui permet le nombre
minimum de répétitions, au plus le maximum ; temps restant : jusqu'à +5 min d'échauffement, le reste en endurance 65 %
avant le retour au calme. **L'intensité ne baisse jamais.** Si même la plus courte répétition ne permet pas le
minimum : format court, avec l'avertissement « Format court : l'essentiel est gardé, l'effet est moindre ». Semaine
allégée : maximum de répétitions − 1.

| Type | Catégorie | Effort % FTP | Récup % | Répétitions (effort/récup, min) | min–max |
|---|---|---|---|---|---|
| Seuil | montée | 97 | 55 | 20/5, 15/5, 12/4, 10/3, 8/3 | 2–3 |
| Force (cadence 60–70, manette dure) | montée | 88 | 55 | 12/4, 10/4, 8/3, 6/3 | 2–4 |
| Sur-sous (2' 105 % / 2' 90 %) | montée | bloc | 55 | 12/4, 8/3 | 2–3 |
| VO2 max | montée | 115 | 50 | 4/4, 3/3, 2/2 | 4–6 |
| Sweet spot | plat | 90 | 55 | 20/5, 15/5, 12/4, 10/4, 8/3 | 2–3 |
| Tempo long | plat | 82 | 55 | 30/5, 20/5, 15/4, 12/3, 10/3 | 2–3 |
| Accélérations | plat | 120 | 60 | 1/3, 1/2 | 6–10 |
| Sortie longue | longue | 65 + blocs 10' à 80 % (1 par 40 min, max 3 ; aucun en semaine allégée) | | | |
| Endurance | bonus | 65 | | | |
| Récupération | bonus | 55 | | | |

Rotation dans une catégorie : le type le moins récemment fait.

## Renfo à la durée choisie

Durées : 10, 15, 20, 30 min. Même niveau (effort/récup) ; nombre de tours = ce qui tient dans la durée (1 à 6), puis un tour partiel avec les premiers exercices ; si
un tour complet dépasse, on garde les premiers exercices (les séances listent gainage et fessiers en premier).
Recommandation : la séance de la rotation la moins récente si le renfo de la semaine n'est pas fait, sinon Mobilité en
bonus ; fatigue forte → Mobilité.

## Absences

Écran Coach, « Je ne peux pas m'entraîner » : ajout d'une période du … au … (dates), liste, suppression. Les jours
d'absence ne sont jamais « manqués ».

## Accueil

La carte du coach a deux parties, **Vélo** et **Renfo**. Chacune : séance conseillée et sa raison, puces de durée,
bouton Lancer, lien « Autre séance » vers l'écran Coach (liste des options). Jour d'absence : « Bonne pause ».

## Écran Coach

Calibration (si à faire), bilan du lundi/mardi (inchangé), aujourd'hui (vélo + renfo, options), contenu de la semaine
(coché / à faire), les 7 jours avec ce qui a été fait (et absences), mes jours, absences.
