export type ViolinStringId = 0 | 1 | 2 | 3;

export type FingerNumber = 0 | 1 | 2 | 3 | 4;

export type FingerPlacement = 'open' | 'low' | 'normal' | 'high';

export type KeySignatureId = 'C' | 'G' | 'D' | 'A' | 'F';

export interface ViolinStringInfo {
  id: ViolinStringId;
  name: 'Sol' | 'Ré' | 'Lá' | 'Mi';
  openMidi: number;
  vexKey: string;
  color: string;
}

export interface FingeringOption {
  stringId: ViolinStringId;
  stringName: ViolinStringInfo['name'];
  finger: FingerNumber;
  placement: FingerPlacement;
  semitoneOffset: number;
}

export interface NoteSpec {
  id: string;
  midi: number;
  solfege: string;
  baseName: 'Dó' | 'Ré' | 'Mi' | 'Fá' | 'Sol' | 'Lá' | 'Si';
  accidental: '#' | 'b' | null;
  octave: number;
  vexKey: string;
  staffStep: number; // E4 (1ª linha) = 0; D4 = -1; G3 = -5; A4 = 3; E5 = 7
  isAnchor: boolean;
  fingerings: FingeringOption[];
}

export interface KeySignatureInfo {
  id: KeySignatureId;
  vexSpec: string;
  label: string;
  sharpsOrFlats: string;
  handPatternHint: string;
}

export const VIOLIN_STRINGS: readonly ViolinStringInfo[] = [
  { id: 0, name: 'Sol', openMidi: 55, vexKey: 'g/3', color: '#7c4d2b' },
  { id: 1, name: 'Ré', openMidi: 62, vexKey: 'd/4', color: '#2b5d7c' },
  { id: 2, name: 'Lá', openMidi: 69, vexKey: 'a/4', color: '#245c44' },
  { id: 3, name: 'Mi', openMidi: 76, vexKey: 'e/5', color: '#8f3f2b' },
] as const;

export const KEY_SIGNATURES: Record<KeySignatureId, KeySignatureInfo> = {
  C: {
    id: 'C',
    vexSpec: 'C',
    label: 'Sem acidentes (Dó maior)',
    sharpsOrFlats: 'Todas naturais',
    handPatternHint: '2º dedo junto do 1º nas cordas Sol, Ré e Lá (Fá♮, Dó♮, Sol♮).',
  },
  G: {
    id: 'G',
    vexSpec: 'G',
    label: '1 sustenido · Fá♯ (Sol maior)',
    sharpsOrFlats: 'Fá♯',
    handPatternHint: 'Corda Ré com 2º–3º juntos (Fá♯); corda Lá com 1º–2º juntos (Dó♮).',
  },
  D: {
    id: 'D',
    vexSpec: 'D',
    label: '2 sustenidos · Fá♯, Dó♯ (Ré maior)',
    sharpsOrFlats: 'Fá♯ e Dó♯',
    handPatternHint: 'Padrão 1 (2º–3º juntos) nas cordas Ré e Lá.',
  },
  A: {
    id: 'A',
    vexSpec: 'A',
    label: '3 sustenidos · Fá♯, Dó♯, Sol♯ (Lá maior)',
    sharpsOrFlats: 'Fá♯, Dó♯ e Sol♯',
    handPatternHint: 'Padrão 1 nas cordas Lá e Mi; Sol♯ na corda Mi com 2º dedo alto.',
  },
  F: {
    id: 'F',
    vexSpec: 'F',
    label: '1 bemol · Sib (Fá maior)',
    sharpsOrFlats: 'Sib',
    handPatternHint: '1º dedo baixo na corda Lá (Sib) e 2º dedo baixo em Ré/Lá.',
  },
};

const SOLFEGE_NAMES: readonly NoteSpec['baseName'][] = [
  'Dó',
  'Ré',
  'Mi',
  'Fá',
  'Sol',
  'Lá',
  'Si',
];
const VEX_LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'] as const;
const DIATONIC_PC = [0, 2, 4, 5, 7, 9, 11] as const;

// Mapeamento completo de digitação na 1ª posição por semitom acima da corda solta (0..7)
const SEMITONE_TO_FINGER: Record<number, { finger: FingerNumber; placement: FingerPlacement }> = {
  0: { finger: 0, placement: 'open' },
  1: { finger: 1, placement: 'low' },
  2: { finger: 1, placement: 'normal' },
  3: { finger: 2, placement: 'low' },
  4: { finger: 2, placement: 'high' },
  5: { finger: 3, placement: 'normal' },
  6: { finger: 3, placement: 'high' },
  7: { finger: 4, placement: 'normal' },
};

const ANCHOR_MIDIS = new Set([55, 62, 69, 72, 76]); // Sol3, Ré4, Lá4, Dó5, Mi5

interface RawNoteDef {
  midi: number;
  letterIdx: number;
  accidental: '#' | 'b' | null;
  octave: number;
}

const RAW_FIRST_POSITION_NOTES: RawNoteDef[] = [
  // Corda Sol (G3 = 55 até D4 = 62)
  { midi: 55, letterIdx: 4, accidental: null, octave: 3 }, // Sol3
  { midi: 56, letterIdx: 4, accidental: '#', octave: 3 },  // Sol#3
  { midi: 57, letterIdx: 5, accidental: null, octave: 3 }, // Lá3
  { midi: 58, letterIdx: 6, accidental: 'b', octave: 3 },  // Sib3
  { midi: 59, letterIdx: 6, accidental: null, octave: 3 }, // Si3
  { midi: 60, letterIdx: 0, accidental: null, octave: 4 }, // Dó4
  { midi: 61, letterIdx: 0, accidental: '#', octave: 4 },  // Dó#4
  // Corda Ré (D4 = 62 até A4 = 69)
  { midi: 62, letterIdx: 1, accidental: null, octave: 4 }, // Ré4
  { midi: 63, letterIdx: 2, accidental: 'b', octave: 4 },  // Mib4
  { midi: 64, letterIdx: 2, accidental: null, octave: 4 }, // Mi4
  { midi: 65, letterIdx: 3, accidental: null, octave: 4 }, // Fá4
  { midi: 66, letterIdx: 3, accidental: '#', octave: 4 },  // Fá#4
  { midi: 67, letterIdx: 4, accidental: null, octave: 4 }, // Sol4
  { midi: 68, letterIdx: 4, accidental: '#', octave: 4 },  // Sol#4
  // Corda Lá (A4 = 69 até E5 = 76)
  { midi: 69, letterIdx: 5, accidental: null, octave: 4 }, // Lá4
  { midi: 70, letterIdx: 6, accidental: 'b', octave: 4 },  // Sib4
  { midi: 71, letterIdx: 6, accidental: null, octave: 4 }, // Si4
  { midi: 72, letterIdx: 0, accidental: null, octave: 5 }, // Dó5
  { midi: 73, letterIdx: 0, accidental: '#', octave: 5 },  // Dó#5
  { midi: 74, letterIdx: 1, accidental: null, octave: 5 }, // Ré5
  { midi: 75, letterIdx: 1, accidental: '#', octave: 5 },  // Ré#5
  // Corda Mi (E5 = 76 até B5 = 83)
  { midi: 76, letterIdx: 2, accidental: null, octave: 5 }, // Mi5
  { midi: 77, letterIdx: 3, accidental: null, octave: 5 }, // Fá5
  { midi: 78, letterIdx: 3, accidental: '#', octave: 5 },  // Fá#5
  { midi: 79, letterIdx: 4, accidental: null, octave: 5 }, // Sol5
  { midi: 80, letterIdx: 4, accidental: '#', octave: 5 },  // Sol#5
  { midi: 81, letterIdx: 5, accidental: null, octave: 5 }, // Lá5
  { midi: 82, letterIdx: 6, accidental: 'b', octave: 5 },  // Sib5
  { midi: 83, letterIdx: 6, accidental: null, octave: 5 }, // Si5
];

function computeFingerings(midi: number): FingeringOption[] {
  const options: FingeringOption[] = [];
  for (const str of VIOLIN_STRINGS) {
    const offset = midi - str.openMidi;
    const mapping = SEMITONE_TO_FINGER[offset];
    if (mapping) {
      options.push({
        stringId: str.id,
        stringName: str.name,
        finger: mapping.finger,
        placement: mapping.placement,
        semitoneOffset: offset,
      });
    }
  }
  // Prioriza corda solta quando disponível (ex: Ré4 na corda Ré antes de 4º dedo na corda Sol)
  return options.sort((a, b) => a.finger - b.finger);
}

function makeNoteId(base: NoteSpec['baseName'], acc: '#' | 'b' | null, octave: number): string {
  const accToken = acc === '#' ? 's' : acc === 'b' ? 'b' : '';
  return `${base.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')}${accToken}${octave}`;
}

export const FIRST_POSITION_NOTES: readonly NoteSpec[] = RAW_FIRST_POSITION_NOTES.map((raw) => {
  const baseName = SOLFEGE_NAMES[raw.letterIdx];
  const accGlyph = raw.accidental === '#' ? '♯' : raw.accidental === 'b' ? '♭' : '';
  const solfege = `${baseName}${accGlyph}`;
  const vexAcc = raw.accidental ?? '';
  const vexKey = `${VEX_LETTERS[raw.letterIdx]}${vexAcc}/${raw.octave}`;
  // E4 = octave 4, letterIdx 2 -> 4*7 + 2 = 30
  const staffStep = raw.octave * 7 + raw.letterIdx - 30;
  // Sanity check para garantir coerência de semitom
  const expectedBasePc = DIATONIC_PC[raw.letterIdx];
  const shift = raw.accidental === '#' ? 1 : raw.accidental === 'b' ? -1 : 0;
  const expectedMidi = (raw.octave + 1) * 12 + expectedBasePc + shift;
  if (expectedMidi !== raw.midi) {
    throw new Error(`Erro na definição da nota ${solfege}${raw.octave}: MIDI ${raw.midi} != ${expectedMidi}`);
  }
  return {
    id: makeNoteId(baseName, raw.accidental, raw.octave),
    midi: raw.midi,
    solfege,
    baseName,
    accidental: raw.accidental,
    octave: raw.octave,
    vexKey,
    staffStep,
    isAnchor: ANCHOR_MIDIS.has(raw.midi),
    fingerings: computeFingerings(raw.midi),
  };
});

export function getNoteById(id: string): NoteSpec | undefined {
  return FIRST_POSITION_NOTES.find((n) => n.id === id);
}

export function getNoteByMidi(midi: number): NoteSpec | undefined {
  return FIRST_POSITION_NOTES.find((n) => n.midi === midi);
}

export function getNotesForKey(keyId: KeySignatureId): NoteSpec[] {
  const keyRules: Record<KeySignatureId, (n: NoteSpec) => boolean> = {
    C: (n) => n.accidental === null,
    G: (n) => (n.baseName === 'Fá' ? n.accidental === '#' : n.accidental === null),
    D: (n) =>
      n.baseName === 'Fá' || n.baseName === 'Dó' ? n.accidental === '#' : n.accidental === null,
    A: (n) =>
      n.baseName === 'Fá' || n.baseName === 'Dó' || n.baseName === 'Sol'
        ? n.accidental === '#'
        : n.accidental === null,
    F: (n) => (n.baseName === 'Si' ? n.accidental === 'b' : n.accidental === null),
  };
  return FIRST_POSITION_NOTES.filter(keyRules[keyId]);
}

export function describeStaffPosition(note: Pick<NoteSpec, 'staffStep'>): string {
  const d = note.staffStep;
  if (d >= 0 && d <= 8) {
    return d % 2 === 0
      ? `${d / 2 + 1}ª linha da pauta`
      : `${(d + 1) / 2}º espaço da pauta`;
  }
  const above = d > 8;
  const dist = above ? d - 8 : -d;
  const side = above ? 'acima' : 'abaixo';
  if (dist === 1) return `Espaço logo ${side} da pauta`;
  return dist % 2 === 0
    ? `${dist / 2}ª linha suplementar ${side}`
    : `Espaço após a ${Math.floor(dist / 2)}ª linha suplementar ${side}`;
}

export function describeInterval(prev: NoteSpec, next: NoteSpec): string {
  const diff = next.staffStep - prev.staffStep;
  if (diff === 0) {
    if (prev.midi === next.midi) return 'Mesma nota';
    return next.midi > prev.midi ? 'Mesma linha/espaço (subiu meio tom)' : 'Mesma linha/espaço (desceu meio tom)';
  }
  const dir = diff > 0 ? 'Subiu' : 'Desceu';
  const abs = Math.abs(diff);
  if (abs === 1) return `${dir} 1 degrau (nota vizinha)`;
  if (abs === 2) return `${dir} uma terça (pulou uma linha/espaço)`;
  if (abs === 3) return `${dir} uma quarta`;
  if (abs === 4) return `${dir} uma quinta (corda vizinha!)`;
  return `${dir} ${abs + 1}ª`;
}

export function describeFingering(opt: FingeringOption): string {
  if (opt.finger === 0) return `Corda ${opt.stringName} solta`;
  const qualifier =
    opt.placement === 'low' ? ' (baixo)' : opt.placement === 'high' ? ' (alto)' : '';
  return `Corda ${opt.stringName} · ${opt.finger}º dedo${qualifier}`;
}

export function midiToFrequency(midi: number, a4Hz = 440): number {
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

const CHROMATIC_SOLFEGE = [
  'Dó',
  'Dó♯',
  'Ré',
  'Mib',
  'Mi',
  'Fá',
  'Fá♯',
  'Sol',
  'Sol♯',
  'Lá',
  'Sib',
  'Si',
] as const;

export interface PitchReading {
  frequencyHz: number;
  nearestMidi: number;
  centsOff: number; // -50 .. +50 em relação à nota mais próxima
  solfegeName: string;
  note: NoteSpec | undefined;
}

export function frequencyToPitchReading(frequencyHz: number, a4Hz = 440): PitchReading {
  const exactMidi = 69 + 12 * Math.log2(frequencyHz / a4Hz);
  const nearestMidi = Math.round(exactMidi);
  const centsOff = Math.round((exactMidi - nearestMidi) * 100);
  const pc = ((nearestMidi % 12) + 12) % 12;
  const note = getNoteByMidi(nearestMidi);
  return {
    frequencyHz,
    nearestMidi,
    centsOff,
    solfegeName: note?.solfege ?? CHROMATIC_SOLFEGE[pc],
    note,
  };
}

export function matchViolinPitch(
  frequencyHz: number,
  targetMidi: number,
  toleranceCents = 35,
  a4Hz = 440,
  anyOctave = false,
): { matched: boolean; centsFromTarget: number; reading: PitchReading } {
  const reading = frequencyToPitchReading(frequencyHz, a4Hz);
  let effectiveTargetMidi = targetMidi;

  if (anyOctave) {
    const exactMidi = 69 + 12 * Math.log2(frequencyHz / a4Hz);
    const octaveShift = Math.round((exactMidi - targetMidi) / 12);
    effectiveTargetMidi = targetMidi + octaveShift * 12;
  }

  const targetFreq = midiToFrequency(effectiveTargetMidi, a4Hz);
  const centsFromTarget = Math.round(1200 * Math.log2(frequencyHz / targetFreq));
  return {
    matched: Math.abs(centsFromTarget) <= toleranceCents,
    centsFromTarget,
    reading,
  };
}

export function findClosestViolinString(
  frequencyHz: number,
  a4Hz = 440,
): { stringInfo: ViolinStringInfo; centsOff: number } {
  let best = VIOLIN_STRINGS[0];
  let bestCents = Infinity;

  for (const s of VIOLIN_STRINGS) {
    const targetFreq = midiToFrequency(s.openMidi, a4Hz);
    const cents = Math.round(1200 * Math.log2(frequencyHz / targetFreq));
    if (Math.abs(cents) < Math.abs(bestCents)) {
      best = s;
      bestCents = cents;
    }
  }

  return { stringInfo: best, centsOff: bestCents };
}
