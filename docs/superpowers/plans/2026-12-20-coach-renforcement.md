# Coach personnel et renforcement — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un coach hebdomadaire qui s'adapte et des séances de renforcement au poids du corps guidées par minuteur et voix.

**Architecture:** logique pure dans `src/core` (catalogue et déroulé du renfo, plan du coach), stockage IndexedDB v5
(`strength`), écrans Preact (`Coach`, `StrengthList`, `StrengthPlayer`). Le renfo et les sorties dehors passent par
le même mécanisme `ExtraLoad` (forme, fatigue, objectifs).

**Tech Stack:** Vite, Preact, TypeScript strict, Vitest (+ fake-indexeddb), idb, Web Speech.

**Spec:** `docs/superpowers/specs/2026-12-20-coach-renforcement-design.md`

## Global Constraints

- Interface en français ; tutoiement ; aucune ressource réseau à l'exécution (hors ligne).
- 4 jours par défaut : mardi, jeudi, samedi, dimanche (indices JS 2, 4, 6, 0).
- Cycle 4 semaines, la 4ᵉ allégée. Niveaux renfo : effort 30/40/50 s, récup 20/20/15 s, tours 2/3/3.
- Charge renfo = trainingLoad(durée, 0,6) ≈ durée_h × 36.
- Base IndexedDB v5, magasin `strength` (keyPath `id`).

## Review Focus

- Jours du coach modifiés à 0 jour ou 7 jours : le plan reste cohérent (au moins 1, au plus 7 ; rôles répartis dans l'ordre).
- Semaine d'avant le début du plan : pas de séances « manquées ».
- Pause du lecteur renfo puis reprise : le minuteur reprend où il était, pas de double annonce.
- Renfo interrompu avant la fin : enregistré avec la durée réellement faite si ≥ 3 min, sinon rien.
- Fuseau / changement de jour à minuit : comparaison des jours par `dayKey` local.

---

### Task 1: Catalogue et déroulé du renforcement

**Files:** Create `src/core/strength.ts`, Test `tests/strength.test.ts`

**Interfaces — Produces:**
- `Exercise { id; name; cue: string; how: string; unilateral?: boolean; stretch?: boolean }`, `EXERCISES: Exercise[]`
- `StrengthSession { id; name; description; exercises: string[]; stretchOnly?: boolean }`, `STRENGTH_SESSIONS` (6 : `renfo-gainage`, `renfo-jambes`, `renfo-dos`, `renfo-complet`, `renfo-express`, `renfo-mobilite`)
- `LEVELS = { 1: {workS:30,restS:20,rounds:2}, 2: {40,20,3}, 3: {50,15,3} }`
- `Block { kind: 'work'|'rest'; exId: string; durationS: number; round: number; side?: 'gauche'|'droite' }`
- `buildBlocks(s: StrengthSession, level: 1|2|3): Block[]` — par tour, chaque exercice (unilatéral = deux blocs gauche/droite), repos entre blocs, pas de repos final ; mobilité : 1 tour, 45 s par étirement sans repos.
- `totalS(blocks): number`, `blockAt(blocks, elapsedS): {index, block, remainingS} | null`
- `StrengthLog { id; sessionId; name; level; startedAt; durationS; completed: boolean; feeling?: number }`
- `suggestLevel(sessionId, logs): 1|2|3` (dernier log de cette séance : ressenti ≤ 5 → +1, ≥ 9 → −1, sinon même ; aucun → 1)
- `strengthLoad(durationS): number` = `trainingLoad(durationS, 60, 100)`

- [ ] Tests : `buildBlocks` niveau 2 d'une séance de 2 exercices dont 1 unilatéral → 3 tours × 3 blocs effort, repos intercalés, total = 9×40 + 8×20 ; mobilité sans repos ; `blockAt` bornes ; `suggestLevel` (aucun→1, 5→2, 9 au niveau 1→1, 3 plafonné) ; `strengthLoad(1800)` = 18 ; chaque séance ne référence que des exercices existants.
- [ ] Implémenter, tests verts, commit.

### Task 2: Stockage et charge du renfo

**Files:** Modify `src/io/db.ts`, `src/core/outdoor.ts` (ajout `strengthExtras(logs)`), Test `tests/db.test.ts`

**Interfaces — Produces:** `db.saveStrength(l)`, `db.listStrength(): StrengthLog[]` (récent d'abord), `db.deleteStrength(id)` ; `strengthExtras(logs): ExtraLoad[]` (intensité 0,6). Settings : `coachDays?: number[]`, `coachStart?: string` (ISO).
- [ ] Test : sauvegarde / liste triée ; base v4 existante montée en v5 sans perte.
- [ ] Implémenter (`oldVersion < 5` → `strength`), export/sauvegarde inclut `strength` (import tolérant s'il manque), commit.

### Task 3: Plan du coach

**Files:** Create `src/core/plan.ts`, Test `tests/plan.test.ts`

**Interfaces — Consumes:** `suggestWorkout` internals (fraîcheur via `fitnessSeries`, `dailyLoads`, `extraDaily`), `PRESETS`, `STRENGTH_SESSIONS`, `ExtraLoad`.
**Produces:**
- `Role = 'qualite'|'renfo'|'endurance'|'longue'`
- `DayPlan { date: string /*dayKey*/; role: Role | 'repos'; title; workoutId?: string; strengthId?: string; status: 'fait'|'manque'|'aujourdhui'|'a-venir'|'repos'; reason?: string }`
- `weekPlan(input: CoachInput, now: Date): { weekIndex: number; light: boolean; days: DayPlan[] }` avec `CoachInput { days: number[]; start: Date; sessions: Session[]; outdoor: ExtraLoad[]; strength: StrengthLog[]; ftp: number }`
- `todayPlan(input, now): DayPlan & { adapted?: string }` (règles d'adaptation de la spec)
- `weekReview(input, now): { done; planned; load; ctlDelta; advice } | null` (semaine précédente ; null si avant le début)
- Endurance longue : ajouter preset `preset-endurance-longue` (« Endurance longue 1 h 30 » : 10 min 55 %, 75 min 65 %, 5 min 50 %) dans `PRESETS`.
- Rôles : jours triés lundi→dimanche, rôles dans l'ordre [qualite, renfo, endurance, longue] ; 1–3 jours = préfixe de cette liste ; 5–7 jours = alterner ensuite endurance / renfo.
- Qualité : la moins récente parmi seuil, sweetspot, vo2 ; semaine légère : tempo ; test FTP si dernier test > 42 j et fraîcheur ≥ −5.
- Statut « fait » : session vélo (ou sortie dehors) ce jour pour un rôle vélo ; log renfo ce jour pour `renfo`.

- [ ] Tests : semaine 4 du cycle légère ; rôles de mar/jeu/sam/dim ; jour non prévu = repos ; jour passé sans activité = manqué, sauf avant `start` ; sortie dehors un samedi → longue faite ; fraîcheur < −25 → repos adapté ; séance intense < 36 h + qualité aujourd'hui → endurance ; ressenti ≥ 9 → qualité allégée en tempo ; `weekReview` compte fait/prévu.
- [ ] Implémenter, tests verts, commit.

### Task 4: Lecteur de renforcement

**Files:** Create `src/ui/Strength.tsx` (liste + détail + lecteur), Modify `src/app.tsx` (routes `/renfo/:id`, `/renfo/:id/go`), `src/ui/Workouts.tsx` (onglet « Renfo »), `src/ui/styles.css`, `src/core/announce.ts` (`strengthPhrase(block, ex, next)`), Test `tests/announce.test.ts`

- Lecteur : horloge à 1 s basée sur `Date.now()` (pas de dérive), pause/reprise, passer, arrêt ; voix au début d'un bloc (« Pont fessier, 40 secondes. Serre les fessiers en haut. », « Repos. Ensuite : squat. », « 3, 2, 1 » sur les 3 dernières secondes d'effort) ; wake lock ; fin → ressenti 1–10, Enregistrer → `saveStrength` → `/renfo/:id`.
- Arrêt avant la fin : enregistrer si ≥ 180 s (completed false), sinon rien.
- Détail : description, liste d'exercices (consignes), niveau proposé (modifiable 1–3), durée, Commencer, historique.
- [ ] Test `strengthPhrase` ; implémenter ; vérification navigateur (simulation) ; commit.

### Task 5: Écran Coach, accueil, activités, objectifs

**Files:** Create `src/ui/Coach.tsx`, Modify `src/app.tsx` (`/coach`), `src/ui/Home.tsx` (carte « Ton coach » remplace « Séance du jour », extras = sorties dehors + renfo), `src/ui/Progress.tsx`, `src/ui/History.tsx` (cartes renfo), `src/ui/kit.tsx`, `README.md`

- Coach : bilan (lundi/mardi), aujourd'hui (Lancer : vélo → `setPendingWorkout` + `/connexion` ; renfo → `/renfo/:id`), semaine 7 jours avec statut, choix des jours (7 cases, 1 à 7 jours), « Activer le coach » pose `coachStart` à aujourd'hui.
- [ ] Implémenter ; vérification navigateur complète (coach, renfo du début à la fin avec voix simulée, activités) ; tests + build ; commit ; push branche + main ; `npm run deploy`.
