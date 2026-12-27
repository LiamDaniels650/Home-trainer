# Home Trainer : app perso pour Elite Novo Force

Application web personnelle pour enregistrer les séances sur home trainer **Elite Novo Force**,
avec un **capteur de vitesse Bluetooth** et une **ceinture cardio Bluetooth**, sur **iPhone (via Bluefy)**.

- Distance et vitesse calculées à partir des tours de roue réels et de ta circonférence de roue
- Puissance **estimée** (vitesse + niveau de résistance 1 à 8), cohérente d'une séance à l'autre
- **Routes GPX** : roule sur une vraie route (profil, tracé, pente, niveau conseillé, vitesse réaliste selon ton poids)
- **Séances guidées** (fractionné) : cible en watts et **vitesse à tenir** à ton niveau de résistance, compte à rebours, bips
- Historique, graphiques, zones cardio, progression, records
- Envoi direct vers **Strava**, ou export `.tcx`
- Données stockées **uniquement sur ton iPhone** (pas de compte, pas de serveur)

## 1. Mise en ligne

L'app est un site statique hébergé gratuitement sur GitHub Pages. Seul le code y est publié, jamais tes données.

- GitHub Pages est réglé sur **Settings → Pages → Source : Deploy from a branch → `gh-pages` / `(root)`**.
- Pour publier une nouvelle version : `npm run deploy`. Le script lance les tests, construit l'app et l'envoie sur `gh-pages`.
- Adresse : **https://liamdaniels650.github.io/Home-trainer/**
- À chaque envoi sur `main`, le workflow « Tests » vérifie que les tests passent et que l'app se construit.

## 2. Installer sur l'iPhone

1. Installe **Bluefy – Web BLE Browser** depuis l'App Store (gratuit).
   Safari ne sait pas se connecter aux capteurs Bluetooth, Bluefy oui.
2. Dans Bluefy, ouvre `https://liamdaniels650.github.io/Home-trainer/` et ajoute-la aux favoris.
3. Autorise le Bluetooth quand Bluefy le demande.

## 3. Premiers réglages (onglet Réglages)

- **Circonférence de roue** : 2105 mm pour un pneu 700×25c. Pour être précis, marque le pneu,
  fais un tour de roue au sol et mesure la distance.
- **Niveau par défaut** : 3.
- **FC max** : pour les zones cardio.
- **Sauvegarde** : exporte régulièrement ton historique (Fichiers ou iCloud Drive).

## 4. Une séance

1. **Démarrer une séance** → **Connecter** le capteur de vitesse (fais tourner la roue pour le réveiller),
   puis la ceinture.
2. **Commencer**. L'écran reste allumé.
3. Si tu bouges la manette de résistance, change aussi le niveau avec **− / +** dans l'app.
4. **Terminer** : la séance est enregistrée. Si Bluefy se ferme en pleine séance, l'accueil propose de la reprendre.

## 5. Séances guidées

1. Dans **Réglages → Séances guidées**, renseigne ta **FTP**. L'app propose 95 % de ton record sur 20 minutes.
2. Onglet **Séances** : choisis une séance prête à l'emploi, ou crée la tienne (étapes, blocs répétés).
3. **Lancer cette séance** → capteurs → **Commencer**. Pour chaque étape, l'app affiche :
   - la puissance cible et la vitesse à tenir à ton niveau actuel ;
   - en couleur, si tu es dans la cible (vert), en dessous (orange) ou au-dessus (rouge).

   Des bips annoncent les changements d'étape (garde le son de l'iPhone activé).
4. Sur Strava, chaque étape devient un tour.

## 6. Rouler sur une route (GPX)

1. Exporte un itinéraire en **GPX** : sur Strava, Komoot ou Garmin Connect, choisis « Exporter GPX » et enregistre-le dans Fichiers.
2. Onglet **Séances → Routes → Importer un fichier GPX**.
3. Dans **Réglages → Routes**, renseigne ton **poids total** (toi + vélo).
4. **Rouler sur cette route** → capteurs → **Commencer**. Pendant la séance, l'app affiche :
   - la pente des 100 m à venir ;
   - **« Passe au niveau X »** quand il faut bouger la manette (touche le bouton une fois la manette réglée) ;
   - le profil, le tracé, les km et le dénivelé restants ;
   - la vitesse sur la route, calculée à partir de ta puissance, de ton poids et de la pente.
5. Sur Strava, la séance arrive avec la carte du tracé, en **Vélo virtuel**. La distance de l'historique reste celle de ton capteur de roue.

## 7. Connecter Strava (une seule fois)

1. Sur un navigateur connecté à Strava, va sur **https://www.strava.com/settings/api** et crée une application :
   - Nom : `Home Trainer` · Catégorie : `Training`
   - Site web : `https://liamdaniels650.github.io`
   - **Authorization Callback Domain** : `liamdaniels650.github.io`
2. Dans l'app (Réglages → Strava), colle le **Client ID** et le **Client Secret**.
3. Touche **Connecter à Strava** et accepte l'importation et la lecture des activités.
4. Ensuite, dans chaque séance : **Envoyer sur Strava**, ou coche « Envoyer chaque séance sur Strava quand je valide le résumé ».

Si tu étais connecté avant la lecture des activités, les Réglages proposent **Reconnecter Strava** : c'est nécessaire une fois.

## Sorties dehors (depuis Strava)

Tes sorties vélo dehors (pas le home trainer ni le vélo virtuel) sont importées de Strava : 90 jours la première fois,
puis automatiquement toutes les 6 h à l'ouverture de l'app, ou avec **Importer maintenant** (Réglages → Strava).
Elles apparaissent dans Activités (le lien ouvre Strava) et comptent dans la forme, la fatigue, la séance du jour,
la semaine et les objectifs. Leur charge est estimée : capteur de puissance s'il y en a un, sinon FC moyenne
rapportée à 90 % de ta FC max, sinon d'après la durée et le dénivelé. Elles ne comptent pas dans la courbe de puissance.

## Résumé de fin de séance et progression

Après « Terminer », l'activité s'ouvre sur un résumé : records battus, charge, comparaison avec la dernière fois
(même séance guidée, même route, ou séance libre de durée proche), ressenti de 1 à 10 et commentaire.
**Valider** l'enregistre ; avec l'envoi automatique, la séance part sur Strava avec ton ressenti en description.

Sur la fiche d'une séance guidée ou d'une route, **Ta progression** montre toutes tes tentatives et leur évolution.

Si l'envoi échoue, utilise **Exporter .tcx** puis importe le fichier sur strava.com (menu « + » → Importer une activité).

## Ton coach

Accueil → « Activer ton coach ». Choisis tes jours (4 par défaut : mardi, jeudi, samedi, dimanche). La toute première
séance est une **calibration** : le test de FTP en rampe, qui fixe les cibles de toutes les séances.

Chaque semaine contient quatre choses : une **séance clé montée** (seuil, force à basse cadence, sur-sous, VO2 max),
une **séance clé plat** (sweet spot, tempo long, accélérations), une **sortie longue** et un **renforcement**. Une
sortie dehors compte (longue si elle dure 1 h 30 ou plus, montée si elle était intense). Trois semaines de progression,
puis une semaine allégée.

Chaque jour, l'accueil propose une partie **Vélo** et une partie **Renfo** : la séance conseillée et pourquoi
(d'après ce qui reste dans la semaine, ta fatigue, tes efforts récents et ton ressenti), la **durée** à choisir au
moment de lancer (vélo 30 min à 2 h, renfo 10 à 30 min) et le bouton Lancer. Raccourcir enlève des répétitions,
jamais de l'intensité. « Autre séance » montre tout ce qui est possible, marqué Conseillé, Possible ou Déconseillé.

Écran Coach → « Je ne peux pas m'entraîner » : ajoute tes absences (du … au …). Ces jours-là, rien n'est prévu ni
compté comme manqué, et la semaine s'adapte. Le lundi et le mardi, un bilan de la semaine passée s'affiche.

### Progression, forme et objectif

- **Paliers** : chaque séance clé (seuil, force, sur-sous, VO2, sweet spot, tempo long, accélérations) a un palier de
  1 à 8 qui plafonne le temps d'effort. Tous les efforts tenus (≥ 95 % de la cible) et ressenti ≤ 7 : palier suivant.
  Un effort manqué ou un ressenti ≥ 9 : un palier de moins.
- **Bilan des efforts** : après une séance guidée, chaque effort avec sa cible, ta moyenne et « Tenu / Juste / Manqué ».
- **FTP proposée** : si tu tiens plus que prévu sur 20 min, l'app propose d'augmenter ta FTP (jamais de baisse automatique).
- **Forme du matin** : Bien / Moyen / Fatigué sur la carte du coach. Moyen : version plus courte ; Fatigué : endurance
  ou repos.
- **Objectif daté** (écran Coach) : compte à rebours, semaines comptées à rebours, affûtage la semaine de l'objectif,
  récupération la semaine d'après.
- **Manette** : pendant une séance guidée, l'app dit quand changer le niveau de la manette (« Passe au niveau 6 ») et
  annonce les efforts en cadence basse.

## Coach IA (gratuit, facultatif)

Analyse d'une séance, bilan du lundi et questions au coach, avec les modèles **gratuits** d'OpenRouter.

1. Sur openrouter.ai, crée un compte puis une clé (Keys). Pas besoin d'acheter de crédits.
2. Dans Réglages → Coach IA, colle la clé : elle est vérifiée puis gardée **uniquement sur l'iPhone** (jamais dans le code ni dans les sauvegardes exportées).
3. Modèle : `openrouter/free` (choisit seul un modèle gratuit) ou un nom finissant par `:free`. Les modèles payants sont refusés : rien ne peut être facturé.

Où le trouver : bouton « Analyser la séance » dans le détail d'une activité, « Bilan de la semaine » et « Parler au coach IA » sur l'écran du coach.

Limites : environ 50 demandes par jour sans crédits (compteur dans la conversation), et les modèles gratuits sont parfois saturés : l'app réessaie puis passe par le routeur gratuit. Le plan du coach reste celui de l'app ; l'IA l'explique et le commente.

Confidentialité : seulement quand tu touches un bouton IA, tes chiffres d'entraînement des 14 derniers jours et ta question partent chez OpenRouter et le fournisseur du modèle. Certains fournisseurs gratuits gardent ces textes : tu peux les exclure sur openrouter.ai → Settings → Privacy.

## Montées et watts par kilo

Réglages → « Ton poids » : le Profil affiche tes **W/kg** (au seuil et sur tes records) et la progression de tes
records mois par mois. Sur une route, l'app détecte les **montées** et estime ton temps à l'allure que tu peux tenir.

## Renforcement sans matériel

Séances → Renfo : six séances pour le cycliste (gainage, jambes et fessiers, dos et posture, complet, express,
mobilité). Trois niveaux, et une durée au choix (10, 15, 20 ou 30 min) ; le minuteur et la voix annoncent chaque exercice, le repos et le compte à rebours.
Après la séance, ton ressenti règle le niveau suivant (5/10 ou moins : on monte, 9/10 ou plus : on baisse).
Le renforcement compte dans ta forme, ta fatigue et tes objectifs.

## Annonces vocales

L'app parle pendant la séance (Réglages → Annonces vocales) :
- **séance guidée** : chaque nouvelle étape (« Effort, 3 minutes, 240 watts. Vise 36,8 kilomètres-heure. »),
  « Dans 10 secondes : récupération », et la fin de la séance ;
- **route** : chaque nouveau conseil de manette (« Pente de 6 pour cent. Passe au niveau 5. ») ;
- **point régulier** toutes les 10 minutes par défaut : temps, distance, puissance moyenne, cardio ;
- **incidents** : contact de la ceinture perdu, capteur de vitesse déconnecté ou reconnecté.

Monte le son de l'iPhone et coupe le mode silencieux. Le bouton « Tester la voix » des Réglages permet de vérifier.

## Hors ligne

Après un premier chargement, l'app s'ouvre même sans internet, et se met à jour toute seule quand le réseau
revient. Les Réglages indiquent si le mode hors ligne est actif dans ton navigateur.

## Un capteur ne répond pas ?

Écran **Rouler → Diagnostic Bluetooth** : pour chaque capteur, l'état, le nombre de messages reçus, leur cadence,
le contenu décodé (tours de roue, vitesse, fréquence cardiaque, contact de peau), les octets bruts, la dernière
erreur et un conseil (« aucun message : capteur endormi, pile faible ou utilisé par un autre appareil »…).

## Limites connues

- Si la ceinture cardio cesse d'envoyer des données pendant 8 s, l'app relance la connexion toute seule.
  L'écran Capteurs affiche le nombre de coupures.
- À chaque séance, choisis le capteur dans la liste Bluetooth : Bluefy ne permet pas de le reconnecter
  sans un appui. En cours de séance, la reconnexion est automatique.
- L'envoi direct vers Strava n'a pas pu être testé avant ta première utilisation. S'il échoue, l'export `.tcx`
  marche toujours.

## À propos de la puissance

La puissance est **estimée** à partir de la vitesse de la roue et du niveau de résistance, avec le **tableau
puissance/vitesse fourni par le support Elite** pour les 8 niveaux du Novo Force (repris par le projet open source
[vpower-elite-novo-force](https://github.com/TamanhoErudito/vpower-elite-novo-force), licence MIT). Il colle à la
valeur publiée par Elite : 690 W à 40 km/h au niveau 8. Entre les points du tableau, l'app interpole sans dépassement.

Pour une estimation juste :
- le **niveau affiché dans l'app** doit toujours être celui de la **manette** du home trainer ;
- garde la **même pression de pneu** et le **même serrage du rouleau** d'une séance à l'autre ;
- le réglage **Calibration** corrige un écart constant si tu as un capteur de puissance pour comparer.

### Puissance dynamique

La courbe Elite vaut à vitesse stable. L'app ajoute l'énergie qui lance le volant d'inertie quand tu accélères, et
retire celle qu'il rend quand la roue ralentit seule : en roue libre, la puissance tombe à 0 W. La masse du volant est
mesurée par le test de roue libre de référence (10 kg par défaut avant le premier test). Avec un capteur de cadence,
0 tr/min donne aussi 0 W.

### Statistiques d'entraînement

- **Puissance normalisée, intensité et charge** dans le détail de chaque activité (charge 100 = une heure à ta FTP).
- **Forme, fatigue, fraîcheur** dans Profil, calculées sur tes charges des 6 dernières semaines et des 7 derniers jours.
- **Efficacité cardio** (watts par pulsation) sur tes séances d'endurance d'au moins 20 minutes.
- **Test de FTP (rampe)** dans les séances prêtes à l'emploi : à la fin, l'app propose ta nouvelle FTP (75 % de ta meilleure minute).

### Séance du jour, objectifs, courbe de puissance

- **Séance du jour** (accueil) : proposée d'après ta fraîcheur, ta dernière séance intense et ton dernier test de FTP.
- **Objectifs de la semaine** (Réglages) : séances, heures et charge, avec des jauges sur l'accueil.
- **Courbe de puissance** (Profil) : meilleure puissance de 5 s à 1 h, record absolu et 90 derniers jours.
- **Zones de puissance** (détail d'une activité) : temps passé dans les 7 zones, d'après ta FTP.

### Test d'étalonnage (roue libre)

Le serrage du rouleau et la pression du pneu changent un peu à chaque séance. Le test de roue libre le mesure :
**Réglages → Étalonnage** (ou « Tester › » sur l'écran Capteurs).

1. Échauffe-toi 10 minutes, mets la manette sur le niveau indiqué (1 par défaut).
2. Accélère au-dessus de 35 km/h ; au bip, arrête de pédaler et laisse la roue ralentir seule jusqu'à 10 km/h, assis et
   immobile (ton poids appuie le pneu sur le rouleau).
3. L'app enchaîne **3 lancers** et garde celui du milieu (médiane) : un lancer raté pèse peu. Elle affiche la précision
   obtenue (« ± 1 W ») et prévient si les lancers sont irréguliers.

La mesure ajuste le modèle physique de la roue libre sur **tous** les points du capteur entre 34 et 10 km/h (et non plus
sur les deux seuls passages à 32 et 16 km/h) : en simulation avec un capteur bruité, l'erreur baisse d'environ un tiers
et un message perdu ne fait plus échouer le test. Le résultat reste exprimé en temps équivalent de 32 à 16 km/h, donc
les références enregistrées avant restent valables.

Le **premier test** sert de référence (ton réglage habituel est considéré comme celui d'Elite). Ensuite, un test en début
de séance indique si l'installation freine plus ou moins (« +8 W à 30 km/h ») et **corrige la puissance** des séances
suivantes. La correction est un frottement en plus ou en moins (en newtons), identique quel que soit le niveau.

Les séances enregistrées avant ce changement ont été recalculées automatiquement : vitesse et niveau étant conservés
seconde par seconde, le recalcul est exact. La progression des anciennes séances sur route n'a pas été refaite.

## Développement

```bash
npm install
npm run dev        # puis ouvrir http://localhost:5173/Home-trainer/?sim=1 (capteurs simulés)
npm test           # tests unitaires (Vitest)
npm run build
```
