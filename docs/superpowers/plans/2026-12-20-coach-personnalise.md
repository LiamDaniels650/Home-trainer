# Coach personnalisé — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** coach à contenu hebdomadaire avec recommandation du jour, séances vélo et renfo à la durée choisie, calibration, absences, choix vélo/renfo depuis l'accueil.

**Architecture:** générateur de séances vélo pur (`src/core/bikeBuild.ts`), durée du renfo dans `strength.ts`, nouveau
`plan.ts` (besoins de la semaine, classement des activités, recommandations, absences), écrans `Coach.tsx` et `Home.tsx`.

**Tech Stack:** Vite, Preact, TypeScript strict, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-coach-personnalise-design.md`

## Global Constraints

- Durées vélo 30/45/60/75/90/120 min ; renfo 10/15/20/30 min. Intensité jamais baissée pour raccourcir.
- Tableau des types de la spec recopié tel quel (pourcentages, répétitions, min–max).
- Absences en `dayKey` locaux (AAAA-MM-JJ), bornes incluses.
- Français, hors ligne.

## Review Focus

- Durée choisie plus courte que l'échauffement + retour au calme + 1 répétition : total exact quand même, format court signalé.
- Absence qui couvre toute la semaine : aucun besoin, aucun « manqué », recommandation « Bonne pause ».
- Sortie dehors et séance vélo le même jour : chaque activité ne remplit qu'un besoin.
- Séances guidées d'avant le coach (ids `preset-…`) classées correctement.
- Changement de jours en milieu de semaine : besoins recalculés sans erreur.

---

### Task 1: Générateur de séances vélo

**Files:** Create `src/core/bikeBuild.ts`, Test `tests/bikeBuild.test.ts`
**Produces:** `BikeType = 'seuil'|'force'|'sursous'|'vo2'|'sweetspot'|'tempo-long'|'accel'|'longue'|'endurance'|'recup'|'ramp'`,
`Category = 'montee'|'plat'|'longue'|'bonus'`, `BIKE_TYPES: Record<BikeType, {name; category; ...}>`,
`DURATIONS = [30,45,60,75,90,120]`, `buildBikeWorkout(type, minutes, light=false): Workout & { short: boolean }` (id `coach-<type>`,
nom « <Nom> <durée> »), `categoryOfWorkoutId(id?: string): Category | null` (coach-* et preset-*).
- [ ] Tests : total = minutes × 60 pour chaque type et durée (sauf rampe = preset) ; seuil 60 min = 2 × 15/5 ; 30 min seuil → format court ;
      intensité de travail toujours celle du tableau ; semaine allégée réduit les répétitions ; longue 120 = 3 blocs 80 %, allégée aucun ;
      catégories des presets. Implémenter. Commit.

### Task 2: Renfo à la durée choisie

**Files:** Modify `src/core/strength.ts`, `tests/strength.test.ts`
**Produces:** `STRENGTH_DURATIONS = [10,15,20,30]`, `buildBlocksFor(s, level, minutes?): Block[]` (sans minutes = `buildBlocks`).
- [ ] Tests : total ≤ minutes × 60 et ≥ 60 % ; 10 min niveau 3 garde les premiers exercices ; tours entre 1 et 4. Commit.

### Task 3: Plan du coach v2

**Files:** Rewrite `src/core/plan.ts`, `tests/plan.test.ts`; Modify `src/io/db.ts` (Settings `coachAway?: {from: string; to: string}[]`)
**Produces:** `CoachInput` (+ `away`), `isAway(input, key)`, `weekNeeds(input, now): Need[]` (`Need {kind: 'montee'|'plat'|'longue'|'renfo'; done: boolean; by?: string}`),
`weekDays(input, now): DayView[]`, `recommendBike(input, now): BikeAdvice {type: BikeType|null; reason; options: {type; status: 'conseille'|'possible'|'deconseille'; why?}[]; calibration: boolean; away: boolean}`,
`recommendRenfo(input, now): {sessionId; reason; done: boolean}`, `weekReview` (inchangé en sortie), `ROLE`-libellés.
- [ ] Tests des règles de la spec (calibration, fatigue, effort récent, week-end, urgence fin de semaine, semaine complète, absences, reprise, classement des activités). Commit.

### Task 4: Écrans

**Files:** `src/ui/Coach.tsx`, `src/ui/Home.tsx`, `src/ui/Strength.tsx` (durée), `src/app.tsx` (paramètre `min`), `README.md`
- [ ] Accueil : carte Vélo + Renfo (durées, Lancer, Autre séance). Coach : calibration, aujourd'hui avec options, contenu de la semaine, 7 jours, jours, absences.
- [ ] Vérification navigateur complète, tests, build, commit, push, déploiement.
