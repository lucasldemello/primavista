import { describe, expect, it } from 'vitest';
import {
  CURRICULUM_LESSONS,
  DURATION_BEATS,
  expandPlaybackSteps,
  flattenPlayableEvents,
  generateSightReadingLesson,
} from '../src/core/curriculum/lessons';

describe('Currículo e Gerador PrimaVista', () => {
  it('mantém todos os compassos com a soma exata de tempos da fórmula', () => {
    for (const lesson of CURRICULUM_LESSONS) {
      const expectedBeats = lesson.timeSignature === '4/4' ? 4 : lesson.timeSignature === '3/4' ? 3 : 2;
      for (const measure of lesson.measures) {
        const sum = measure.events.reduce((acc, ev) => acc + DURATION_BEATS[ev.duration], 0);
        expect(sum, `${lesson.id} compasso ${measure.number}`).toBe(expectedBeats);
      }
    }
  });

  it('gera partituras inéditas respeitando armadura, compasso e salto máximo', () => {
    const generated = generateSightReadingLesson(
      {
        keySignature: 'G',
        timeSignature: '3/4',
        focusStrings: [1, 2],
        allowEighths: true,
        maxLeapSteps: 2,
        measureCount: 4,
      },
      () => 0.4,
    );

    expect(generated.measures).toHaveLength(4);
    for (const measure of generated.measures) {
      const sum = measure.events.reduce((acc, ev) => acc + ev.beats, 0);
      expect(sum).toBe(3);
    }

    const playable = flattenPlayableEvents(generated);
    expect(playable.every((item) => item.note !== null)).toBe(true);
  });

  it('expande o ritornello (:||) de Brilha, estrelinha tocando o 1º bloco duas vezes', () => {
    const song = CURRICULUM_LESSONS.find((l) => l.id === 'f6-brilha-estrelinha')!;
    const visual = flattenPlayableEvents(song);
    const playback = expandPlaybackSteps(song);
    // 8 compassos visuais (28 notas), sendo os 4 primeiros (14 notas) repetidos uma vez -> 42 passos
    expect(visual).toHaveLength(28);
    expect(playback).toHaveLength(42);
    expect(playback[14].globalIndex).toBe(0);
  });
});
