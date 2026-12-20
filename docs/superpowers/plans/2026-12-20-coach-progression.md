# Coach v3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** paliers de progression, FTP proposée, bilan des efforts, W/kg et montées, progression des records, objectif daté, manette conseillée, forme du matin.

**Architecture:** tout est calculé depuis l'historique par des fonctions pures dans `src/core` (nouveaux fichiers
`efforts.ts`, `progression.ts`, `climbs.ts`), branchées dans `bikeBuild.ts`, `plan.ts`, `announce.ts`, puis dans l'UI.
Réglages ajoutés : `riderKg`, `coachGoal`, `dayForm`.

**Tech Stack:** Vite, Preact, TypeScript strict, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-coach-progression-design.md`

## Global Constraints

- Paliers 1 à 8 ; plafond `base × 1,12^(palier−1)` min, bases seuil 24, force 24, sursous 16, vo2 12, sweetspot 30, tempo-long 30, accel 6.
- Effort tenu ≥ 95 % et durée ≥ 90 % ; juste 90–95 % ; manqué < 90 % ou durée < 90 %.
- FTP proposée si 0,95 × meilleure 20 min ≥ FTP + 3 W ; jamais de baisse.
- Montée : ≥ 40 m de D+, pente moyenne ≥ 3 %, tolérance de redescente 10 m.
- Manette : bande [0,8 ; 1,25] × vref (× 0,75 en cadence basse), vref = vitesse à 75 % FTP au niveau habituel.
- Français, hors ligne, aucune nouvelle dépendance.

## Review Focus

- Séance coach arrêtée avant la fin : palier inchangé, pas de baisse (test Task 2).
- Ancienne séance guidée sans `results` ou sans étapes d'effort : bilan vide, pas de plantage (test Task 1).
- Poids non renseigné : pas de W/kg affiché, invitation à le saisir (UI Task 6).
- Route sans altitude : aucune montée, temps total quand même (test Task 4).
- Objectif dans le passé ou très lointain : cycle normal (test Task 5).

---

### Task 1: Bilan des efforts et FTP proposée

**Files:** Create `src/core/efforts.ts`, `tests/efforts.test.ts`

**Interfaces — Produces:**
- `type EffortStatus = 'tenu' | 'juste' | 'manque'`
- `interface Effort { index: number; targetW: number; avgW: number | null; pct: number | null; heldPct: number; cadence: number | null; status: EffortStatus }`
- `effortsOf(s: Session): Effort[]` — étapes `work` de `s.workout` (FTP `s.workout.ftp`), moyenne et durée depuis `s.workout.results[i]`, cadence moyenne des échantillons `step === i` avec `cad`.
- `effortsVerdict(e: Effort[]): { held: number; total: number; success: boolean; failed: boolean }` (success : tous tenus et au moins 1 ; failed : au moins un manqué).
- `proposedFtp(s: Session, currentFtp: number): number | null` — `round(0.95 × s.summary.best['1200'])` si ≥ currentFtp + 3, sinon null ; null pour le test en rampe (`preset-ftp-ramp`).

- [ ] Tests : 3 efforts à 98 %, 92 %, 80 % → statuts tenu/juste/manqué ; durée tenue 80 % → manqué ; séance sans workout → [] ; results absents → [] ; proposedFtp 200 W sur 20 min, FTP 180 → 190 ; FTP 189 → null ; ramp → null.
- [ ] Implémenter, `npx vitest run tests/efforts.test.ts` vert, commit.

### Task 2: Paliers et constructeur plafonné

**Files:** Create `src/core/progression.ts`, `tests/progression.test.ts` ; Modify `src/core/bikeBuild.ts`, `src/core/types.ts`, `tests/bikeBuild.test.ts`

**Interfaces — Consumes:** `effortsOf`, `effortsVerdict`. **Produces:**
- `STAGE_BASE: Partial<Record<BikeType, number>>`, `stageCap(type, stage): number` (minutes, arrondi).
- `stageOf(type: BikeType, sessions: Session[]): number` — 1..8, parcours chronologique des séances `workout.id === 'coach-'+type` : succès et ressenti ≤ 7 (ou absent) → +1 ; ressenti ≥ 9 ou failed → −1 ; séance non terminée (un effort avec heldPct < 90 et pas d'autre échec que celui-là ? non : règle simple) → la règle `failed` s'applique seulement si toutes les étapes ont été atteintes (`results[i].durationS > 0` pour la dernière étape d'effort) ; sinon inchangé.
- `buildBikeWorkout(type, minutes, light = false, stage?: number)` : si `stage` défini et type à intervalles, sélection plafonnée (spec §1). Retour ajoute `stage?: number` et `cap?: number`.
- `WorkoutStep.lowCadence?: boolean` ; les étapes `work` de `force` l'ont.

- [ ] Tests : stageCap('seuil',1)=24, ('seuil',3)=30 ; seuil 60 min palier 1 → 2 × 12 (24 min d'effort) ; palier 8 → identique à sans palier (2 × 20) ; total toujours = minutes ; stageOf : 2 réussites → 3 ; réussite ressenti 9 → reste/baisse à 1 (borne) ; séance arrêtée (dernière étape non atteinte) → inchangé ; manqué → −1 ; force : étapes work `lowCadence`.
- [ ] Implémenter, tests verts (bikeBuild compris), commit.

### Task 3: Manette conseillée et annonces

**Files:** Modify `src/core/workout.ts`, `src/core/announce.ts`, `src/ui/ride.ts`, `src/ui/Ride.tsx` ; Test `tests/workout.test.ts`, `tests/announce.test.ts`

**Interfaces — Produces:**
- `workoutLevel(targetW: number, current: number, vref: number, lowCadence: boolean, calib = 1, offsetN = 0): number` — garde `current` si la vitesse à tenir est dans la bande, sinon le niveau 1..8 dont la vitesse est la plus proche de `vref` (× 0,75 en cadence basse).
- `referenceSpeed(ftp, baseLevel, calib, offsetN) = speedForPower(0.75·ftp, baseLevel, …)`.
- `AnnounceState.levelFor?: (step: WorkoutStep) => number` et `level?: number` : `stepPhrase` ajoute « Passe au niveau N. » si différent, et « Cadence basse, 60 à 70. » si `lowCadence`. La vitesse annoncée est calculée au niveau conseillé.
- RideView : `stepLevel: number | null` (niveau conseillé de l'étape d'effort courante).

- [ ] Tests : cible dans la bande → niveau courant ; cible 2× plus forte → niveau plus haut ; cadence basse → niveau plus haut qu'en normal ; phrase avec « Passe au niveau 5. » ; phrase force avec « Cadence basse ».
- [ ] Implémenter + panneau « Manette : N » (mis en avant si ≠ niveau actuel), tests verts, commit.

### Task 4: Montées, W/kg, progression des records

**Files:** Create `src/core/climbs.ts`, `tests/climbs.test.ts` ; Modify `src/core/powercurve.ts`, `tests/` (powercurve dans `tests/climbs.test.ts` ou nouveau `tests/records.test.ts`)

**Interfaces — Produces:**
- `interface Climb { startM: number; endM: number; gainM: number; gradePct: number }`, `findClimbs(r: Route): Climb[]` (spec §4).
- `rideTimeS(r: Route, fromM: number, toM: number, watts: number, massKg: number): number` — intégration par pas de 50 m avec `steadySpeed(watts, pente, masse)`.
- `climbWatts(ftp: number, estS: number)`: 100 % FTP si l'estimation à 90 % ≤ 20 min, sinon 90 %.
- `wkgLabel(wkg: number): string` (loisir / bon niveau / très bon / compétition).
- `monthlyBest(sessions: Session[], key: BestKey, now: Date, months = 12): { month: string; watts: number | null }[]` (dans powercurve.ts).

- [ ] Tests : route synthétique plat 5 km + montée 5 km à 6 % → 1 montée ≈ 300 m, ≈ 6 % ; petite bosse 20 m → aucune ; route sans altitude → [] ; rideTimeS plus long en montée qu'à plat ; monthlyBest regroupe par mois.
- [ ] Implémenter, tests verts, commit.

### Task 5: Objectif daté et forme du matin dans le plan

**Files:** Modify `src/core/plan.ts`, `src/io/db.ts` (Settings `riderKg?`, `coachGoal?: {name; date}`, `dayForm?: {day; value: 'bien'|'moyen'|'fatigue'}`), `tests/plan.test.ts`

**Interfaces — Produces:** `CoachInput.goal?: { name: string; date: string }`, `CoachInput.form?: 'bien'|'moyen'|'fatigue'` (forme du jour, déjà filtrée sur aujourd'hui) ; `weekPhase(i, now): 'progression' | 'allegee' | 'affutage' | 'recuperation'` ; `goalCountdown(i, now): { name; days } | null` ; `BikeAdvice.shorter: boolean` (forme moyenne) ; `isLightWeek` = phase allégée ou récupération.

- [ ] Tests : objectif dans 3 jours → phase affûtage, besoins ['montee'] ; jour J → recommendBike null, raison /jour J/ ; objectif 4 semaines après → allégée ; 1 semaine avant → progression ; semaine après l'objectif → récupération (2 besoins) ; objectif passé de 3 semaines → cycle normal ; forme « fatigue » → endurance, séances clé déconseillées, renfo mobilité ; « fatigue » + fraîcheur < −15 → null ; « moyen » → séance clé conservée, shorter true.
- [ ] Implémenter, tests verts, commit.

### Task 6: Écrans, README, vérification, déploiement

**Files:** `src/ui/Coach.tsx`, `src/ui/Home.tsx`, `src/ui/ReviewCard.tsx`, `src/ui/SessionDetail.tsx`, `src/ui/Progress.tsx`, `src/ui/Routes.tsx`, `src/ui/Settings.tsx`, `src/ui/styles.css`, `README.md`

- [ ] Coach : palier par type (`stageOf`) passé à `buildBikeWorkout`, « Palier N » affiché ; forme du matin (3 boutons) sur la carte ; compte à rebours ; section « Mon objectif » (nom, date, supprimer) ; durée par défaut un cran plus courte si `shorter`.
- [ ] Résumé et fiche de séance : liste des efforts (cible, moyenne, %, statut) + verdict ; carte « Nouvelle FTP ? ».
- [ ] Profil : carte W/kg (ou invitation à saisir le poids), W/kg sur les records, « Progression des records » (barres par mois). Réglages : « Ton poids ».
- [ ] Route : montées détectées avec temps estimé, temps total estimé à 70 % FTP.
- [ ] Vérification navigateur (simulation), tests complets, build, commit, push branche + main, `npm run deploy`.
