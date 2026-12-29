import { describe, expect, it } from 'vitest';
import {
  describeFingering,
  describeInterval,
  describeStaffPosition,
  findClosestViolinString,
  FIRST_POSITION_NOTES,
  frequencyToPitchReading,
  getNoteById,
  getNotesForKey,
  matchViolinPitch,
} from '../src/core/music/theory';

describe('Teoria e digitação do violino em 1ª posição', () => {
  it('cobre as 4 cordas soltas com Sol, Ré, Lá, Mi e suas frequências corretas', () => {
    const sol = getNoteById('sol3');
    const re = getNoteById('re4');
    const la = getNoteById('la4');
    const mi = getNoteById('mi5');

    expect(sol?.midi).toBe(55);
    expect(re?.midi).toBe(62);
    expect(la?.midi).toBe(69);
    expect(mi?.midi).toBe(76);
    expect(la?.isAnchor).toBe(true);
    expect(describeFingering(re!.fingerings[0])).toBe('Corda Ré solta');
  });

  it('diferencia Fá♯ (2º dedo alto) de Fá natural (2º dedo baixo) na corda Ré', () => {
    const faNat = getNoteById('fa4')!;
    const faSharp = getNoteById('fas4')!;

    expect(faNat.fingerings[0]).toMatchObject({
      stringName: 'Ré',
      finger: 2,
      placement: 'low',
    });
    expect(faSharp.fingerings[0]).toMatchObject({
      stringName: 'Ré',
      finger: 2,
      placement: 'high',
    });
  });

  it('filtra notas coerentes para armaduras diferentes (0♯ vs 2♯)', () => {
    const cMajor = getNotesForKey('C').map((n) => n.id);
    const dMajor = getNotesForKey('D').map((n) => n.id);

    expect(cMajor).toContain('fa4');
    expect(cMajor).not.toContain('fas4');
    expect(dMajor).toContain('fas4');
    expect(dMajor).toContain('dos5');
    expect(dMajor).not.toContain('fa4');
  });

  it('descreve posições na pauta e intervalos em português claro', () => {
    const re4 = getNoteById('re4')!;
    const mi4 = getNoteById('mi4')!;
    const fas4 = getNoteById('fas4')!;

    expect(describeStaffPosition(re4)).toBe('Espaço logo abaixo da pauta');
    expect(describeStaffPosition(mi4)).toBe('1ª linha da pauta');
    expect(describeInterval(re4, mi4)).toBe('Subiu 1 degrau (nota vizinha)');
    expect(describeInterval(re4, fas4)).toBe('Subiu uma terça (pulou uma linha/espaço)');
  });

  it('reconhece afinação dentro da tolerância e aceita qualquer oitava no solfejo', () => {
    const match = matchViolinPitch(442, 69, 35, 440);
    expect(match.matched).toBe(true);
    expect(match.reading.note?.solfege).toBe('Lá');
    expect(frequencyToPitchReading(293.66).note?.id).toBe('re4');

    // Voz cantando Mi4 (329.63 Hz) ou Ré3 (146.83 Hz) para alvo Mi5 (MIDI 76) / Ré4 (MIDI 62)
    const solfegeMi = matchViolinPitch(329.63, 76, 45, 440, true);
    expect(solfegeMi.matched).toBe(true);
    expect(solfegeMi.reading.solfegeName).toBe('Mi');

    const solfegeReGrave = matchViolinPitch(146.83, 62, 45, 440, true);
    expect(solfegeReGrave.matched).toBe(true);
    expect(solfegeReGrave.reading.solfegeName).toBe('Ré');

    const closestA = findClosestViolinString(442, 442);
    expect(closestA.stringInfo.name).toBe('Lá');
    expect(closestA.centsOff).toBe(0);

    const closestG = findClosestViolinString(196, 440);
    expect(closestG.stringInfo.name).toBe('Sol');
    expect(Math.abs(closestG.centsOff)).toBeLessThanOrEqual(1);
    expect(FIRST_POSITION_NOTES.length).toBeGreaterThan(20);
  });
});
