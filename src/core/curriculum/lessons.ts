import {
  getNoteById,
  getNotesForKey,
  type KeySignatureId,
  type NoteSpec,
  type ViolinStringId,
} from '../music/theory';

export type DurationCode = 'q' | 'h' | 'hd' | '8' | 'qr'; // semínima, mínima, mínima pontuada, colcheia, pausa semínima

export type BowDirection = 'down' | 'up';

export type PracticeMode = 'mic' | 'solfege' | 'fingerboard' | 'rhythm' | 'interval';

export interface ScoreEvent {
  noteId: string | null; // null quando for pausa
  duration: DurationCode;
  beats: number;
  bow?: BowDirection;
  slurStart?: boolean;
  slurEnd?: boolean;
}

export interface MeasureSpec {
  number: number;
  events: ScoreEvent[];
  repeatStart?: boolean;
  repeatEnd?: boolean;
}

export interface LessonSpec {
  id: string;
  phase: 1 | 2 | 3 | 4 | 5 | 6;
  phaseTitle: string;
  title: string;
  subtitle: string;
  goal: string;
  recommendedMode: PracticeMode;
  supportedModes: PracticeMode[];
  keySignature: KeySignatureId;
  timeSignature: '4/4' | '3/4' | '2/4';
  defaultBpm: number;
  focusStrings: ViolinStringId[];
  focusNoteIds: string[];
  measures: MeasureSpec[];
}

export const DURATION_BEATS: Record<DurationCode, number> = {
  q: 1,
  qr: 1,
  '8': 0.5,
  h: 2,
  hd: 3,
};

function e(
  noteId: string | null,
  duration: DurationCode = 'q',
  bow?: BowDirection,
): ScoreEvent {
  return { noteId, duration, beats: DURATION_BEATS[duration], bow };
}

export const CURRICULUM_LESSONS: readonly LessonSpec[] = [
  // FASE 1 — Âncoras e Pulso (Cordas Soltas)
  {
    id: 'f1-ancoras-re-la',
    phase: 1,
    phaseTitle: 'Fase 1 · Âncoras e Pulso',
    title: 'Cordas Ré e Lá no pulso',
    subtitle: 'Fixe as duas âncoras centrais na pauta antes de apertar os dedos.',
    goal: 'Ler Ré (abaixo da 1ª linha) e Lá (2º espaço) mantendo a pulsação constante.',
    recommendedMode: 'mic',
    supportedModes: ['mic', 'fingerboard', 'rhythm'],
    keySignature: 'C',
    timeSignature: '4/4',
    defaultBpm: 60,
    focusStrings: [1, 2],
    focusNoteIds: ['re4', 'la4'],
    measures: [
      { number: 1, events: [e('re4', 'q', 'down'), e('re4', 'q', 'up'), e('la4', 'q', 'down'), e('la4', 'q', 'up')] },
      { number: 2, events: [e('la4', 'q', 'down'), e(null, 'qr'), e('re4', 'q', 'up'), e(null, 'qr')] },
      { number: 3, events: [e('re4', 'q', 'down'), e('la4', 'q', 'up'), e('re4', 'q', 'down'), e('la4', 'q', 'up')] },
      { number: 4, events: [e('la4', 'h', 'down'), e('re4', 'h', 'up')] },
    ],
  },
  {
    id: 'f1-quatro-cordas',
    phase: 1,
    phaseTitle: 'Fase 1 · Âncoras e Pulso',
    title: 'As 4 âncoras: Sol, Ré, Lá, Mi',
    subtitle: 'Cada corda solta é um farol visual na clave de sol.',
    goal: 'Reconhecer de imediato Sol grave, Ré, Lá e Mi agudo com pausas de 1 tempo.',
    recommendedMode: 'fingerboard',
    supportedModes: ['mic', 'fingerboard', 'rhythm'],
    keySignature: 'C',
    timeSignature: '4/4',
    defaultBpm: 60,
    focusStrings: [0, 1, 2, 3],
    focusNoteIds: ['sol3', 're4', 'la4', 'mi5'],
    measures: [
      { number: 1, events: [e('sol3', 'q', 'down'), e('re4', 'q', 'up'), e('la4', 'q', 'down'), e('mi5', 'q', 'up')] },
      { number: 2, events: [e('mi5', 'q', 'down'), e(null, 'qr'), e('la4', 'q', 'up'), e(null, 'qr')] },
      { number: 3, events: [e('re4', 'q', 'down'), e('sol3', 'q', 'up'), e('re4', 'q', 'down'), e('la4', 'q', 'up')] },
      { number: 4, events: [e('mi5', 'h', 'down'), e('sol3', 'h', 'up')] },
    ],
  },

  // FASE 2 — Primeiros Degraus (1º dedo + Leitura Relativa)
  {
    id: 'f2-degraus-re',
    phase: 2,
    phaseTitle: 'Fase 2 · Primeiros Degraus',
    title: 'Subir e descer 1 degrau na corda Ré',
    subtitle: 'Ré fica abaixo da pauta; Mi está na 1ª linha.',
    goal: 'Ler a movimentação linha ↔ espaço sem parar para contar linhas.',
    recommendedMode: 'interval',
    supportedModes: ['mic', 'fingerboard', 'interval', 'rhythm'],
    keySignature: 'D',
    timeSignature: '4/4',
    defaultBpm: 64,
    focusStrings: [1],
    focusNoteIds: ['re4', 'mi4'],
    measures: [
      { number: 1, events: [e('re4', 'q', 'down'), e('mi4', 'q', 'up'), e('re4', 'q', 'down'), e('mi4', 'q', 'up')] },
      { number: 2, events: [e('mi4', 'h', 'down'), e('re4', 'q', 'up'), e(null, 'qr')] },
      { number: 3, events: [e('mi4', 'q', 'down'), e('mi4', 'q', 'up'), e('re4', 'q', 'down'), e('mi4', 'q', 'up')] },
      { number: 4, events: [e('re4', 'h', 'down'), e('mi4', 'h', 'up')] },
    ],
  },
  {
    id: 'f2-degraus-la',
    phase: 2,
    phaseTitle: 'Fase 2 · Primeiros Degraus',
    title: 'Corda Lá e salto para Ré',
    subtitle: 'Lá (2º espaço) sobe para Si (3ª linha).',
    goal: 'Alternar Ré–Mi e Lá–Si combinando degraus e troca de corda.',
    recommendedMode: 'mic',
    supportedModes: ['mic', 'fingerboard', 'interval'],
    keySignature: 'D',
    timeSignature: '4/4',
    defaultBpm: 66,
    focusStrings: [1, 2],
    focusNoteIds: ['re4', 'mi4', 'la4', 'si4'],
    measures: [
      { number: 1, events: [e('la4', 'q', 'down'), e('si4', 'q', 'up'), e('la4', 'q', 'down'), e('re4', 'q', 'up')] },
      { number: 2, events: [e('re4', 'q', 'down'), e('mi4', 'q', 'up'), e('la4', 'h', 'down')] },
      { number: 3, events: [e('si4', 'q', 'down'), e('la4', 'q', 'up'), e('mi4', 'q', 'down'), e('re4', 'q', 'up')] },
      { number: 4, events: [e('la4', 'h', 'down'), e('si4', 'h', 'up')] },
    ],
  },

  // FASE 3 — As Fôrmas da Mão (2º dedo alto vs baixo + Armadura)
  {
    id: 'f3-fa-sustenido-vs-natural',
    phase: 3,
    phaseTitle: 'Fase 3 · Fôrmas da Mão e Armaduras',
    title: 'Fá♯ (alto) vs. Fá natural (baixo)',
    subtitle: 'A mesma linha/espaço muda o lugar do 2º dedo conforme a armadura.',
    goal: 'Diferenciar na hora o 2º dedo colado no 3º (Fá♯) do 2º dedo colado no 1º (Fá♮).',
    recommendedMode: 'fingerboard',
    supportedModes: ['mic', 'fingerboard', 'interval'],
    keySignature: 'C',
    timeSignature: '3/4',
    defaultBpm: 62,
    focusStrings: [1],
    focusNoteIds: ['re4', 'mi4', 'fa4', 'fas4', 'sol4'],
    measures: [
      { number: 1, events: [e('re4', 'q', 'down'), e('mi4', 'q', 'up'), e('fa4', 'q', 'down')] },
      { number: 2, events: [e('sol4', 'h', 'up'), e('fa4', 'q', 'down')] },
      { number: 3, events: [e('re4', 'q', 'up'), e('mi4', 'q', 'down'), e('fas4', 'q', 'up')] },
      { number: 4, events: [e('sol4', 'hd', 'down')] },
    ],
  },
  {
    id: 'f3-re-maior-armadura',
    phase: 3,
    phaseTitle: 'Fase 3 · Fôrmas da Mão e Armaduras',
    title: 'Armadura de Ré maior (Fá♯ e Dó♯)',
    subtitle: 'Quando há 2 sustenidos na clave, Fá e Dó são altos sem repetir o sinal.',
    goal: 'Ler um trecho em 3/4 aplicando a armadura nas cordas Ré e Lá.',
    recommendedMode: 'mic',
    supportedModes: ['mic', 'fingerboard', 'interval'],
    keySignature: 'D',
    timeSignature: '3/4',
    defaultBpm: 66,
    focusStrings: [1, 2],
    focusNoteIds: ['re4', 'mi4', 'fas4', 'la4', 'si4', 'dos5'],
    measures: [
      { number: 1, events: [e('re4', 'q', 'down'), e('mi4', 'q', 'up'), e('fas4', 'q', 'down')] },
      { number: 2, events: [e('la4', 'h', 'up'), e('si4', 'q', 'down')] },
      { number: 3, events: [e('dos5', 'q', 'up'), e('si4', 'q', 'down'), e('la4', 'q', 'up')] },
      { number: 4, events: [e('fas4', 'q', 'down'), e('mi4', 'q', 'up'), e('re4', 'q', 'down')] },
    ],
  },

  // FASE 4 — Fluência, Colcheias e Terças
  {
    id: 'f4-colcheias-tercas',
    phase: 4,
    phaseTitle: 'Fase 4 · Fluência e Subdivisão',
    title: 'Colcheias e saltos de terça',
    subtitle: 'Linha para linha ou espaço para espaço: pule uma nota sem contar.',
    goal: 'Ler grupos de duas colcheias mantendo a mão firme na corda Lá.',
    recommendedMode: 'rhythm',
    supportedModes: ['mic', 'fingerboard', 'rhythm', 'interval'],
    keySignature: 'D',
    timeSignature: '2/4',
    defaultBpm: 64,
    focusStrings: [1, 2],
    focusNoteIds: ['re4', 'fas4', 'la4', 'dos5', 're5'],
    measures: [
      { number: 1, events: [e('la4', '8', 'down'), e('si4', '8', 'up'), e('dos5', 'q', 'down')] },
      { number: 2, events: [e('re5', '8', 'up'), e('dos5', '8', 'down'), e('la4', 'q', 'up')] },
      { number: 3, events: [e('fas4', 'q', 'down'), e('la4', 'q', 'up')] },
      { number: 4, events: [e('re4', 'h', 'down')] },
    ],
  },

  // FASE 5 — Região Completa (Sol, Mi e 4º dedo)
  {
    id: 'f5-sol-mi-quarto-dedo',
    phase: 5,
    phaseTitle: 'Fase 5 · Região Completa da 1ª Posição',
    title: 'Linhas suplementares e 4º dedo',
    subtitle: 'Corda Sol abaixo da pauta, corda Mi acima, e 4º dedo afinado pela solta.',
    goal: 'Ler das linhas suplementares inferiores às superiores sem hesitar.',
    recommendedMode: 'mic',
    supportedModes: ['mic', 'fingerboard', 'interval'],
    keySignature: 'G',
    timeSignature: '4/4',
    defaultBpm: 66,
    focusStrings: [0, 1, 2, 3],
    focusNoteIds: ['sol3', 'la3', 'si3', 'do4', 're4', 'mi5', 'fas5', 'sol5', 'la5'],
    measures: [
      { number: 1, events: [e('sol3', 'q', 'down'), e('la3', 'q', 'up'), e('si3', 'q', 'down'), e('do4', 'q', 'up')] },
      { number: 2, events: [e('re4', 'h', 'down'), e('la4', 'h', 'up')] },
      { number: 3, events: [e('mi5', 'q', 'down'), e('fas5', 'q', 'up'), e('sol5', 'q', 'down'), e('la5', 'q', 'up')] },
      { number: 4, events: [e('sol5', 'q', 'down'), e('mi5', 'q', 'up'), e('re4', 'h', 'down')] },
    ],
  },

  // FASE 6 — Repertório Real
  {
    id: 'f6-brilha-estrelinha',
    phase: 6,
    phaseTitle: 'Fase 6 · Repertório Aplicado',
    title: 'Brilha, estrelinha (Lá maior)',
    subtitle: 'No fim do 4º compasso está o ritornello (:||) — a barra de repetição que manda tocar o 1º bloco duas vezes.',
    goal: 'Tocar o bloco A com ritornello (:||) e seguir para a parte B.',
    recommendedMode: 'mic',
    supportedModes: ['mic', 'fingerboard', 'rhythm'],
    keySignature: 'A',
    timeSignature: '4/4',
    defaultBpm: 76,
    focusStrings: [2, 3],
    focusNoteIds: ['la4', 'si4', 'dos5', 're5', 'mi5', 'fas5'],
    measures: [
      { number: 1, events: [e('la4', 'q', 'down'), e('la4', 'q', 'up'), e('mi5', 'q', 'down'), e('mi5', 'q', 'up')] },
      { number: 2, events: [e('fas5', 'q', 'down'), e('fas5', 'q', 'up'), e('mi5', 'h', 'down')] },
      { number: 3, events: [e('re5', 'q', 'up'), e('re5', 'q', 'down'), e('dos5', 'q', 'up'), e('dos5', 'q', 'down')] },
      { number: 4, repeatEnd: true, events: [e('si4', 'q', 'up'), e('si4', 'q', 'down'), e('la4', 'h', 'up')] },
      { number: 5, events: [e('mi5', 'q', 'down'), e('mi5', 'q', 'up'), e('re5', 'q', 'down'), e('re5', 'q', 'up')] },
      { number: 6, events: [e('dos5', 'q', 'down'), e('dos5', 'q', 'up'), e('si4', 'h', 'down')] },
      { number: 7, events: [e('mi5', 'q', 'up'), e('mi5', 'q', 'down'), e('re5', 'q', 'up'), e('re5', 'q', 'down')] },
      { number: 8, events: [e('dos5', 'q', 'up'), e('dos5', 'q', 'down'), e('si4', 'h', 'up')] },
    ],
  },
  {
    id: 'f6-nona-sinfonia',
    phase: 6,
    phaseTitle: 'Fase 6 · Repertório Aplicado',
    title: '9ª Sinfonia de Beethoven (Ode à Alegria)',
    subtitle: 'Versão simplificada para iniciantes em Ré maior (cordas Ré e Lá, 2º–3º dedos juntos).',
    goal: 'Tocar a melodia inteira em 4/4 alternando as cordas Ré e Lá.',
    recommendedMode: 'fingerboard',
    supportedModes: ['mic', 'fingerboard', 'rhythm'],
    keySignature: 'D',
    timeSignature: '4/4',
    defaultBpm: 72,
    focusStrings: [1, 2],
    focusNoteIds: ['re4', 'mi4', 'fas4', 'sol4', 'la4'],
    measures: [
      { number: 1, events: [e('fas4', 'q', 'down'), e('fas4', 'q', 'up'), e('sol4', 'q', 'down'), e('la4', 'q', 'up')] },
      { number: 2, events: [e('la4', 'q', 'down'), e('sol4', 'q', 'up'), e('fas4', 'q', 'down'), e('mi4', 'q', 'up')] },
      { number: 3, events: [e('re4', 'q', 'down'), e('re4', 'q', 'up'), e('mi4', 'q', 'down'), e('fas4', 'q', 'up')] },
      { number: 4, events: [e('fas4', 'q', 'down'), e('mi4', 'q', 'up'), e('mi4', 'h', 'down')] },
      { number: 5, events: [e('fas4', 'q', 'up'), e('fas4', 'q', 'down'), e('sol4', 'q', 'up'), e('la4', 'q', 'down')] },
      { number: 6, events: [e('la4', 'q', 'up'), e('sol4', 'q', 'down'), e('fas4', 'q', 'up'), e('mi4', 'q', 'down')] },
      { number: 7, events: [e('re4', 'q', 'up'), e('re4', 'q', 'down'), e('mi4', 'q', 'up'), e('fas4', 'q', 'down')] },
      { number: 8, events: [e('mi4', 'q', 'up'), e('re4', 'q', 'down'), e('re4', 'h', 'up')] },
    ],
  },
];

export interface SightReadingGeneratorOptions {
  keySignature: KeySignatureId;
  timeSignature: '4/4' | '3/4' | '2/4';
  focusStrings: ViolinStringId[];
  allowEighths: boolean;
  maxLeapSteps: number; // 1 = só degraus, 2 = até terças, 4 = saltos até quinta
  measureCount: number;
}

/**
 * Gera uma partitura inédita de leitura à primeira vista respeitando a armadura,
 * cordas escolhidas, alcance de salto e fórmula de compasso.
 */
export function generateSightReadingLesson(
  opts: SightReadingGeneratorOptions,
  random: () => number = Math.random,
): LessonSpec {
  const keyNotes = getNotesForKey(opts.keySignature).filter((n) =>
    n.fingerings.some((f) => opts.focusStrings.includes(f.stringId)),
  );
  const pool: NoteSpec[] = keyNotes.length ? keyNotes : getNotesForKey('D');

  const beatsPerMeasure = opts.timeSignature === '4/4' ? 4 : opts.timeSignature === '3/4' ? 3 : 2;
  const measures: MeasureSpec[] = [];
  let prev = pool[Math.floor(random() * pool.length)];
  let bowIndex = 0;

  for (let m = 1; m <= opts.measureCount; m++) {
    const events: ScoreEvent[] = [];
    let remaining = beatsPerMeasure;

    while (remaining > 0.001) {
      const canHalf = remaining >= 2 && m === opts.measureCount && remaining === 2;
      const canEighths = opts.allowEighths && remaining >= 1 && random() < 0.35;
      const duration: DurationCode = canHalf ? 'h' : canEighths ? '8' : 'q';
      const count = duration === '8' ? 2 : 1;

      for (let i = 0; i < count; i++) {
        const candidates = pool.filter(
          (n) => Math.abs(n.staffStep - prev.staffStep) <= opts.maxLeapSteps,
        );
        const pickFrom = candidates.length ? candidates : pool;
        const chosen = pickFrom[Math.floor(random() * pickFrom.length)];
        const bow: BowDirection = bowIndex % 2 === 0 ? 'down' : 'up';
        bowIndex++;
        events.push(e(chosen.id, duration, bow));
        prev = chosen;
        remaining -= DURATION_BEATS[duration];
      }
    }
    measures.push({ number: m, events });
  }

  return {
    id: `sight-${Date.now()}`,
    phase: 6,
    phaseTitle: 'Gerador PrimaVista',
    title: `Leitura inédita · ${opts.timeSignature}`,
    subtitle: 'Partitura gerada na hora para treinar leitura sem decorar.',
    goal: 'Mantenha o olho um tempo à frente da nota atual.',
    recommendedMode: 'mic',
    supportedModes: ['mic', 'fingerboard', 'rhythm', 'interval'],
    keySignature: opts.keySignature,
    timeSignature: opts.timeSignature,
    defaultBpm: 64,
    focusStrings: opts.focusStrings,
    focusNoteIds: pool.map((n) => n.id),
    measures,
  };
}

export function flattenPlayableEvents(
  lesson: LessonSpec,
): Array<{ measureNumber: number; indexInMeasure: number; globalIndex: number; event: ScoreEvent; note: NoteSpec | null }> {
  const flat: Array<{
    measureNumber: number;
    indexInMeasure: number;
    globalIndex: number;
    event: ScoreEvent;
    note: NoteSpec | null;
  }> = [];
  let globalIndex = 0;
  for (const measure of lesson.measures) {
    measure.events.forEach((ev, indexInMeasure) => {
      flat.push({
        measureNumber: measure.number,
        indexInMeasure,
        globalIndex,
        event: ev,
        note: ev.noteId ? (getNoteById(ev.noteId) ?? null) : null,
      });
      globalIndex++;
    });
  }
  return flat;
}

/**
 * Expande barras de repetição (ritornello :||) para o playback seguir a ordem real da partitura,
 * mantendo o globalIndex visual de cada nota para o cursor voltar ao início do bloco repetido.
 */
export function expandPlaybackSteps(
  lesson: LessonSpec,
): Array<{ globalIndex: number; midi: number | null; beats: number }> {
  const flat = flattenPlayableEvents(lesson);
  const byMeasure = new Map<number, typeof flat>();
  for (const item of flat) {
    if (!byMeasure.has(item.measureNumber)) byMeasure.set(item.measureNumber, []);
    byMeasure.get(item.measureNumber)!.push(item);
  }

  const steps: Array<{ globalIndex: number; midi: number | null; beats: number }> = [];
  let repeatStartIdx = 0;
  const repeatedOnce = new Set<number>();

  for (let i = 0; i < lesson.measures.length; i++) {
    const m = lesson.measures[i];
    if (m.repeatStart) repeatStartIdx = i;

    for (const item of byMeasure.get(m.number) ?? []) {
      steps.push({
        globalIndex: item.globalIndex,
        midi: item.note?.midi ?? null,
        beats: item.event.beats,
      });
    }

    if (m.repeatEnd && !repeatedOnce.has(m.number)) {
      repeatedOnce.add(m.number);
      i = repeatStartIdx - 1;
    }
  }
  return steps;
}
