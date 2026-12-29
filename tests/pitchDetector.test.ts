import { describe, expect, it } from 'vitest';
import { detectPitchYIN, PitchNoteGate } from '../src/audio/pitchDetector';

function makeViolinLikeWave(freqHz: number, sampleRate = 44100, length = 4096): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // Fundamental + 2º e 3º harmônicos para testar resistência a erro de oitava
    buf[i] =
      0.5 * Math.sin(2 * Math.PI * freqHz * t) +
      0.25 * Math.sin(2 * Math.PI * freqHz * 2 * t) +
      0.12 * Math.sin(2 * Math.PI * freqHz * 3 * t);
  }
  return buf;
}

describe('Detector de Pitch YIN para Violino', () => {
  it('identifica Sol3 (196 Hz), Ré4 (293.66 Hz), Lá4 (440 Hz) e Mi5 (659.25 Hz)', () => {
    const sampleRate = 44100;
    for (const expected of [196, 293.66, 440, 659.25]) {
      const wave = makeViolinLikeWave(expected, sampleRate);
      const detected = detectPitchYIN(wave, { sampleRate });
      expect(detected).not.toBeNull();
      expect(Math.abs(detected!.frequencyHz - expected)).toBeLessThan(2.5);
    }
  });

  it('identifica voz grave no modo solfejo quando minFreqHz = 85', () => {
    const sampleRate = 44100;
    for (const voiceFreq of [110, 146.83, 220]) {
      const wave = makeViolinLikeWave(voiceFreq, sampleRate);
      const detected = detectPitchYIN(wave, { sampleRate, minFreqHz: 85 });
      expect(detected).not.toBeNull();
      expect(Math.abs(detected!.frequencyHz - voiceFreq)).toBeLessThan(2.5);
    }
  });

  it('ignora silêncio abaixo do threshold RMS', () => {
    const silence = new Float32Array(4096);
    expect(detectPitchYIN(silence, { sampleRate: 44100 })).toBeNull();
  });

  it('exige troca de arco (re-attack) antes de aceitar duas notas repetidas e avisa erro sustentado', () => {
    const gate = new PitchNoteGate();
    // 1ª arcada em Lá4 (MIDI 69)
    expect(gate.evaluate({ nowMs: 0, targetMidi: 69, matched: true, confidence: 0.9, rms: 0.2, minConfidence: 0.68, holdMs: 110 }).status).toBe('none');
    expect(gate.evaluate({ nowMs: 120, targetMidi: 69, matched: true, confidence: 0.9, rms: 0.2, minConfidence: 0.68, holdMs: 110 }).status).toBe('accept');

    // Mesma arcada ainda soando logo depois (200ms, sem pausa) -> aguarda troca de arco
    expect(gate.evaluate({ nowMs: 200, targetMidi: 69, matched: true, confidence: 0.9, rms: 0.18, minConfidence: 0.68, holdMs: 110 }).status).toBe('wait-reattack');

    // Pequena pausa na troca de arco + nova arcada
    gate.evaluate({ nowMs: 260, targetMidi: 69, matched: false, confidence: 0, rms: 0, minConfidence: 0.68, holdMs: 110 });
    expect(gate.evaluate({ nowMs: 440, targetMidi: 69, matched: true, confidence: 0.9, rms: 0.22, minConfidence: 0.68, holdMs: 110 }).status).toBe('none');
    expect(gate.evaluate({ nowMs: 560, targetMidi: 69, matched: true, confidence: 0.9, rms: 0.22, minConfidence: 0.68, holdMs: 110 }).status).toBe('accept');

    // Nota errada segurada por >= 450ms -> wrong-note
    gate.reset();
    expect(gate.evaluate({ nowMs: 1000, targetMidi: 69, matched: false, confidence: 0.85, rms: 0.2, minConfidence: 0.68 }).status).toBe('none');
    expect(gate.evaluate({ nowMs: 1460, targetMidi: 69, matched: false, confidence: 0.85, rms: 0.2, minConfidence: 0.68 }).status).toBe('wrong-note');
  });
});
