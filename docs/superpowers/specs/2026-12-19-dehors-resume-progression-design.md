# Sorties dehors, résumé de fin de séance, progression : design

Date : 2026-12-19. Validé par l'utilisateur (« 1 2 et 3 »).

## 1. Sorties dehors (Strava)

But : la forme, la fatigue, la séance du jour et les objectifs tiennent compte des sorties vélo dehors.

- Autorisation Strava : `activity:write,activity:read_all` (lecture en plus). Les droits accordés sont gardés ;
  sans lecture, les Réglages proposent de reconnecter Strava.
- Import : `GET /api/v3/athlete/activities?after=…&per_page=100`, page par page. Garder les sorties vélo
  (`Ride`, `MountainBikeRide`, `GravelRide`, `EBikeRide`) qui ne sont pas sur home trainer (`trainer` faux).
  Les séances envoyées par l'app (home trainer, Vélo virtuel) sont donc exclues.
- Premier import : 90 derniers jours. Ensuite, depuis la dernière sortie connue. Automatique à l'ouverture de l'app
  si plus de 6 h depuis le dernier import, et bouton « Importer maintenant ».
- Stockage : base IndexedDB v4, magasin `outdoor` (id Strava, nom, date, durée en mouvement, distance, D+,
  FC moyenne et max, puissance normalisée si capteur, type).
- Charge estimée, dans cet ordre :
  1. capteur de puissance (`device_watts` et `weighted_average_watts`) : charge habituelle avec la FTP ;
  2. sinon FC moyenne : intensité = FC moyenne / (0,9 × FC max), charge = heures × intensité² × 100 ;
  3. sinon durée et dénivelé : intensité 0,65, + 0,02 par tranche de 10 m de D+ par km, plafonnée à 0,85.
- Prise en compte : forme / fatigue / fraîcheur, séance du jour (une sortie dehors intense compte comme une
  séance intense), objectifs de la semaine. Pas dans la courbe de puissance ni les records.
- Affichage : les sorties dehors apparaissent dans Activités (carte distincte, lien vers Strava, pas de détail).

## 2. Résumé de fin de séance

Après « Terminer », le détail de l'activité s'ouvre avec un encart de résumé en haut :
- records battus (5 s, 1 min, 5 min, 20 min, 1 h) par rapport aux séances précédentes ;
- charge de la séance ;
- comparaison avec la séance précédente du même type (même séance guidée, même route, sinon séance libre
  de durée proche à ±25 %) : puissance moyenne, puissance normalisée, FC moyenne ;
- ressenti de 1 à 10 et commentaire, gardés avec la séance ;
- « Valider » ; si l'envoi automatique est activé (Réglages → Strava), la séance part sur Strava, avec le ressenti
  et le commentaire dans la description.

## 3. Progression sur une même séance

Sur la fiche d'une séance guidée et d'une route : la liste de tes tentatives et une courbe.
- Séance guidée : puissance normalisée (sinon moyenne) à chaque tentative.
- Route : pourcentage parcouru et vitesse moyenne sur la route ; meilleure tentative mise en avant.
- Les séances guidées enregistrées avant l'identifiant de séance sont rattachées par leur nom.
