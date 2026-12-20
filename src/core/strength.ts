/** Renforcement musculaire au poids du corps, pensé pour le cycliste : exercices, séances, déroulé minuté. */
import { trainingLoad } from './metrics';

export interface Exercise {
  id: string;
  name: string;
  /** consigne courte, lue à voix haute */
  cue: string;
  /** comment le faire */
  how: string;
  /** un côté puis l'autre */
  unilateral?: boolean;
  stretch?: boolean;
}

export const EXERCISES: Exercise[] = [
  { id: 'planche', name: 'Gainage ventral', cue: 'Corps bien droit, serre le ventre.', how: 'Sur les avant-bras et la pointe des pieds, coudes sous les épaules. Le corps forme une ligne droite : ni fesses en l\'air, ni dos creusé.' },
  { id: 'planche-laterale', name: 'Gainage latéral', cue: 'Hanches hautes, ne t\'affaisse pas.', how: 'Sur un avant-bras, coude sous l\'épaule, pieds l\'un sur l\'autre (ou genoux au sol pour faciliter). Monte le bassin pour aligner épaules, hanches et pieds.', unilateral: true },
  { id: 'dead-bug', name: 'Dead bug', cue: 'Bas du dos collé au sol, bouge lentement.', how: 'Sur le dos, bras tendus vers le plafond, genoux pliés à 90°. Allonge un bras et la jambe opposée sans décoller le bas du dos, reviens, change de côté.' },
  { id: 'bird-dog', name: 'Bird dog', cue: 'Dos plat, ne bascule pas le bassin.', how: 'À quatre pattes, mains sous les épaules et genoux sous les hanches. Tends un bras devant et la jambe opposée derrière, tiens une seconde, reviens. Garde ce côté pendant tout l\'exercice.', unilateral: true },
  { id: 'superman', name: 'Superman', cue: 'Regarde le sol, monte doucement.', how: 'À plat ventre, bras tendus devant. Décolle en même temps bras, poitrine et jambes de quelques centimètres, tiens deux secondes, redescends.' },
  { id: 'pont-fessier', name: 'Pont fessier', cue: 'Pousse dans les talons, serre les fessiers en haut.', how: 'Sur le dos, genoux pliés, pieds à plat largeur de hanches. Monte le bassin jusqu\'à aligner genoux, hanches et épaules, redescends sans poser.' },
  { id: 'pont-une-jambe', name: 'Pont fessier une jambe', cue: 'Bassin bien horizontal.', how: 'Comme le pont fessier, mais une jambe tendue en l\'air. Le bassin ne doit pas pencher d\'un côté.', unilateral: true },
  { id: 'squat', name: 'Squat', cue: 'Fesses en arrière, genoux dans l\'axe des pieds.', how: 'Pieds largeur d\'épaules. Descends comme pour t\'asseoir, cuisses vers l\'horizontale, dos droit, talons au sol. Remonte en poussant dans le sol.' },
  { id: 'fente-arriere', name: 'Fente arrière', cue: 'Buste droit, genou avant au-dessus de la cheville.', how: 'Debout, recule une jambe et descends jusqu\'à ce que le genou arrière frôle le sol. Remonte en poussant sur la jambe avant. Reste sur la même jambe.', unilateral: true },
  { id: 'chaise', name: 'Chaise contre un mur', cue: 'Cuisses à l\'horizontale, respire.', how: 'Dos contre un mur, descends jusqu\'à avoir les genoux à 90°, comme assis sur une chaise invisible. Tiens la position.' },
  { id: 'mollets', name: 'Montées sur pointes', cue: 'Monte haut, redescends lentement.', how: 'Debout, pieds parallèles (sur une marche si possible, appui léger sur un mur). Monte sur la pointe des pieds puis redescends en contrôlant.' },
  { id: 'montees-genoux', name: 'Montées de genoux', cue: 'Genoux à hauteur de hanches, rythme soutenu.', how: 'Sur place, cours en montant les genoux le plus haut possible, bras actifs. Version douce : en marchant.' },
  { id: 'pompes', name: 'Pompes', cue: 'Corps gainé, poitrine vers le sol.', how: 'Mains un peu plus larges que les épaules. Descends la poitrine près du sol en gardant le corps droit, remonte. Plus facile : genoux au sol.' },
  { id: 'etirement-psoas', name: 'Étirement du psoas', cue: 'Bassin vers l\'avant, sans cambrer.', how: 'Un genou au sol, l\'autre pied devant (fente basse). Avance doucement le bassin jusqu\'à sentir l\'étirement à l\'avant de la hanche du genou au sol. Très utile après des heures sur le vélo.', unilateral: true, stretch: true },
  { id: 'etirement-ischios', name: 'Étirement des ischio-jambiers', cue: 'Dos droit, penche-toi depuis les hanches.', how: 'Assis, jambes tendues devant toi. Penche le buste vers l\'avant, dos droit, jusqu\'à sentir l\'arrière des cuisses. Pas d\'à-coups.', stretch: true },
  { id: 'etirement-quadriceps', name: 'Étirement des quadriceps', cue: 'Genoux serrés, bassin en avant.', how: 'Debout, une main contre un mur, attrape ta cheville et ramène le talon vers les fesses. Genoux côte à côte.', unilateral: true, stretch: true },
  { id: 'etirement-fessiers', name: 'Étirement des fessiers', cue: 'Tire doucement le genou vers toi.', how: 'Sur le dos, pose une cheville sur le genou opposé et tire la cuisse de la jambe d\'appui vers la poitrine.', unilateral: true, stretch: true },
  { id: 'chat-vache', name: 'Chat et vache', cue: 'Bouge avec la respiration.', how: 'À quatre pattes, arrondis le dos en expirant, puis creuse-le doucement en inspirant. Mouvement lent et ample.', stretch: true },
  { id: 'posture-enfant', name: 'Posture de l\'enfant', cue: 'Relâche les épaules, respire.', how: 'À genoux, fesses sur les talons, allonge le buste et les bras devant toi au sol. Relâche le dos.', stretch: true },
];

export interface StrengthSession { id: string; name: string; description: string; exercises: string[] }

export const STRENGTH_SESSIONS: StrengthSession[] = [
  { id: 'renfo-gainage', name: 'Gainage du cycliste', description: 'Un tronc solide transmet mieux la puissance et soulage le dos en position.', exercises: ['planche', 'dead-bug', 'planche-laterale', 'bird-dog', 'pont-fessier'] },
  { id: 'renfo-jambes', name: 'Jambes et fessiers', description: 'Force et stabilité des jambes, une jambe à la fois comme sur le vélo.', exercises: ['squat', 'fente-arriere', 'pont-une-jambe', 'chaise', 'mollets'] },
  { id: 'renfo-dos', name: 'Dos et posture', description: 'Contre le dos voûté et les épaules en avant des longues sorties.', exercises: ['superman', 'bird-dog', 'pont-fessier', 'dead-bug', 'pompes'] },
  { id: 'renfo-complet', name: 'Complet', description: 'Tout le corps : jambes, tronc et haut du corps.', exercises: ['squat', 'pompes', 'planche', 'fente-arriere', 'pont-fessier', 'planche-laterale'] },
  { id: 'renfo-express', name: 'Express', description: 'Court et efficace, pour les jours chargés.', exercises: ['squat', 'planche', 'pont-fessier', 'montees-genoux'] },
  { id: 'renfo-mobilite', name: 'Mobilité et étirements', description: 'Hanches, cuisses et dos : à faire au calme, après une sortie ou le soir.', exercises: ['etirement-psoas', 'etirement-ischios', 'etirement-quadriceps', 'etirement-fessiers', 'chat-vache', 'posture-enfant'] },
];

export type Level = 1 | 2 | 3;
export const LEVELS: Record<Level, { workS: number; restS: number; rounds: number }> = {
  1: { workS: 30, restS: 20, rounds: 2 },
  2: { workS: 40, restS: 20, rounds: 3 },
  3: { workS: 50, restS: 15, rounds: 3 },
};
const STRETCH_S = 45;

export interface Block {
  kind: 'work' | 'rest';
  /** exercice fait (effort) ou à venir (repos) */
  exId: string;
  durationS: number;
  round: number;
  side?: 'gauche' | 'droite';
}

export const exercise = (id: string): Exercise => EXERCISES.find((e) => e.id === id)!;

function blocksWith(exIds: string[], workS: number, restS: number, rounds: number): Block[] {
  const work: Block[] = [];
  for (let round = 1; round <= rounds; round++) {
    for (const id of exIds) {
      const sides: (Block['side'])[] = exercise(id).unilateral ? ['gauche', 'droite'] : [undefined];
      for (const side of sides) work.push({ kind: 'work', exId: id, durationS: workS, round, ...(side ? { side } : {}) });
    }
  }
  const out: Block[] = [];
  work.forEach((b, i) => {
    if (i > 0 && restS > 0) out.push({ kind: 'rest', exId: b.exId, durationS: restS, round: b.round, ...(b.side ? { side: b.side } : {}) });
    out.push(b);
  });
  return out;
}

function params(s: StrengthSession, level: Level) {
  return s.exercises.every((id) => exercise(id).stretch) ? { workS: STRETCH_S, restS: 0, rounds: 1 } : LEVELS[level];
}

/** Déroulé complet : tours, côtés, repos entre deux efforts (le repos porte l'exercice suivant). */
export function buildBlocks(s: StrengthSession, level: Level): Block[] {
  const { workS, restS, rounds } = params(s, level);
  return blocksWith(s.exercises, workS, restS, rounds);
}

export const STRENGTH_DURATIONS = [10, 15, 20, 30];
const MAX_ROUNDS = 6;

/**
 * Déroulé qui tient dans `minutes` : même effort et même repos que le niveau, autant de tours que possible (1 à 6) puis un tour partiel ;
 * si un tour complet est trop long, on garde les premiers exercices (gainage et fessiers sont listés en premier).
 */
export function buildBlocksFor(s: StrengthSession, level: Level, minutes?: number): Block[] {
  if (!minutes) return buildBlocks(s, level);
  const { workS, restS } = params(s, level);
  const target = minutes * 60;
  let ids = s.exercises;
  while (ids.length > 1 && totalS(blocksWith(ids, workS, restS, 1)) > target) ids = ids.slice(0, -1);
  const round = totalS(blocksWith(ids, workS, restS, 1));
  const rounds = Math.min(MAX_ROUNDS, Math.max(1, Math.floor((target + restS) / (round + restS))));
  const out = blocksWith(ids, workS, restS, rounds);
  if (rounds === MAX_ROUNDS) return out;
  // tour partiel avec les premiers exercices, tant que ça tient
  for (const id of ids) {
    const sides: (Block['side'])[] = exercise(id).unilateral ? ['gauche', 'droite'] : [undefined];
    const add = sides.flatMap((side): Block[] => [
      ...(restS > 0 ? [{ kind: 'rest' as const, exId: id, durationS: restS, round: rounds + 1, ...(side ? { side } : {}) }] : []),
      { kind: 'work', exId: id, durationS: workS, round: rounds + 1, ...(side ? { side } : {}) },
    ]);
    if (totalS(out) + totalS(add) > target) break;
    out.push(...add);
  }
  return out;
}

export function totalS(blocks: Block[]): number {
  return blocks.reduce((a, b) => a + b.durationS, 0);
}

/** Bloc en cours à `elapsedS` secondes, ou null une fois la séance finie. */
export function blockAt(blocks: Block[], elapsedS: number): { index: number; block: Block; remainingS: number } | null {
  let t = 0;
  for (let i = 0; i < blocks.length; i++) {
    const end = t + blocks[i].durationS;
    if (elapsedS < end) return { index: i, block: blocks[i], remainingS: Math.ceil(end - elapsedS) };
    t = end;
  }
  return null;
}

export interface StrengthLog {
  id: string;
  sessionId: string;
  name: string;
  level: Level;
  startedAt: string;
  durationS: number;
  completed: boolean;
  feeling?: number;
}

/** Niveau proposé : d'après le ressenti de la dernière fois (≤ 5 : on monte, ≥ 9 : on baisse). */
export function suggestLevel(sessionId: string, logs: StrengthLog[]): Level {
  const last = logs.filter((l) => l.sessionId === sessionId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  if (!last) return 1;
  const f = last.feeling;
  const next = f != null && f <= 5 ? last.level + 1 : f != null && f >= 9 ? last.level - 1 : last.level;
  return Math.min(3, Math.max(1, next)) as Level;
}

/** Charge du renforcement : intensité 0,6 (100 = une heure à la FTP). */
export function strengthLoad(durationS: number): number {
  return trainingLoad(durationS, 60, 100);
}
