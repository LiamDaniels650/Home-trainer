# Coach personnel et renforcement au poids du corps : conception

Date : 2026-12-20. Validé par l'utilisateur (« Progresser en général, 4 jours par semaine, ça me va »).

## Intention

L'utilisateur veut un coach qui l'accompagne semaine après semaine (pas seulement une séance du jour) et des séances
de renforcement sans aucun matériel pour progresser à vélo. Objectif : progresser en général, 4 jours par semaine.

- Objectifs : un plan hebdomadaire qui s'adapte (fatigue, séances manquées, sorties dehors, ressenti), expliqué en
  une phrase par décision ; un bilan chaque lundi ; des séances de renforcement guidées (minuteur + voix) dont le
  niveau monte progressivement.
- Non-objectifs : discussion libre avec une IA (option plus tard, clé payante) ; préparation d'une course datée ;
  matériel (élastiques, haltères).
- Anti-objectifs : un plan rigide qui culpabilise (une séance manquée n'est pas rattrapée de force) ; un écran de
  renforcement qui demande de toucher le téléphone pendant les exercices.

## Approches envisagées

1. **Coach intégré à règles** (retenu) : gratuit, hors ligne, prévisible, réutilise la séance du jour, la forme et
   la fatigue existantes.
2. Coach IA conversationnel : plus souple, mais clé Anthropic payante, réseau obligatoire, réponses moins prévisibles.
   Écarté pour l'instant, possible plus tard en complément.
3. Plans figés téléchargés (type plan 8 semaines) : simples mais ne s'adaptent pas. Écarté.

## Coach

- Réglages du coach : jours d'entraînement (4 jours, par défaut mardi, jeudi, samedi, dimanche), modifiables.
  Date de début du plan = première activation.
- Cycle de 4 semaines : 3 semaines de progression puis 1 semaine allégée.
- Semaine type (4 jours, dans l'ordre des jours choisis) :
  1. **Qualité** vélo : alterne seuil, sweet spot, VO2 max (la moins récente) ; semaine allégée : tempo.
  2. **Renforcement** : séance du programme (voir plus bas), rotation.
  3. **Endurance** vélo : endurance 45 min ; semaine allégée : récupération 30 min.
  4. **Longue** : endurance longue (sortie dehors bienvenue, ou séance « Endurance longue 1 h 30 ») ;
     semaine allégée : endurance 45 min.
  Toutes les 6 semaines environ, si frais, la séance qualité devient le test de FTP.
- Adaptation du jour (affichée avec la raison) :
  - fraîcheur < −25 : repos à la place ;
  - séance intense (ou sortie dehors intense) dans les 36 h et séance du jour intense : remplacée par de l'endurance ;
  - ressenti de la dernière séance ≥ 9/10 et séance du jour intense : allégée ;
  - séance manquée : pas rattrapée, le plan continue.
- Une sortie dehors un jour de vélo prévu compte comme faite. Le renforcement compte le jour où il est fait.
- Hors jours prévus : « Repos » ou « Séance libre si tu as envie ».
- Bilan du lundi (carte en haut de l'écran Coach pendant le lundi et le mardi) : séances faites / prévues, charge,
  évolution de la forme, phrase de conseil pour la semaine (allégée ou non).
- Écran **Coach** (depuis l'accueil, la carte « Séance du jour » devient « Ton coach ») : la semaine (7 jours, statut
  fait / manqué / à venir / repos), la séance d'aujourd'hui avec bouton Lancer, le bilan, les réglages des jours.

## Renforcement

- Catalogue d'exercices sans matériel, pensés pour le cycliste, chacun avec description courte et consigne :
  gainage ventral, gainage latéral, pont fessier, pont fessier une jambe, squat, fente arrière, chaise contre un mur,
  superman, bird-dog, dead bug, montées de genoux, mollets, pompes (genoux possibles), étirements (fléchisseurs de
  hanche, ischios, quadriceps, fessiers, dos).
- 6 séances : Gainage du cycliste, Jambes et fessiers, Dos et posture, Complet 20 min, Express 15 min,
  Mobilité et étirements.
- 3 niveaux : durée d'effort 30 / 40 / 50 s, récupération 20 / 20 / 15 s, 2 / 3 / 3 tours. Niveau proposé par séance :
  monte d'un cran si le dernier ressenti ≤ 5, baisse si ≥ 9.
- Lecteur : exercice en cours en grand, compte à rebours, exercice suivant, pause, passer ; voix : nom et consigne au
  début de chaque exercice, « Repos, ensuite : … », « 3, 2, 1 ». Écran gardé allumé.
- À la fin : ressenti 1–10, enregistrement dans un nouveau magasin `strength` (base IndexedDB v5).
- Charge : durée × 0,6² (≈ 18 pour 30 min), comptée dans la fatigue / forme, la semaine et les objectifs ; visible
  dans Activités.
- Accès : onglet Séances, nouvel onglet « Renfo » à côté de Vélo et Routes.

## Laissé au constructeur

Textes exacts des exercices, composition précise des séances, mise en page, durées de l'endurance longue.
