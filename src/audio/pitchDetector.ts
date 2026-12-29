export interface YinOptions {
  sampleRate: number;
  minFreqHz?: number;
  maxFreqHz?: number;
  threshold?: number;
  rmsThreshold?: number;
}

export interface DetectedPitch {
  frequencyHz: number;
  confidence: number; // 0..1
  rms: number;
}

/**
 * Implementação pura do algoritmo YIN (de Cheveigné & Kawahara, 2002)
 * ajustada para a extensão do violino (~185 Hz a ~1400 Hz).
 */
export function detectPitchYIN(
  buffer: Float32Array,
  options: YinOptions,
): DetectedPitch | null {
  const {
    sampleRate,
    minFreqHz = 180,
    maxFreqHz = 1400,
    threshold = 0.15,
    rmsThreshold = 0.012,
  } = options;

  // 1. Gate de energia (RMS) para ignorar silêncio de fundo
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    sumSq += buffer[i] * buffer[i];
  }
  const rms = Math.sqrt(sumSq / buffer.length);
  if (rms < rmsThreshold) return null;

  const halfSize = Math.floor(buffer.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreqHz));
  const maxTau = Math.min(halfSize - 1, Math.ceil(sampleRate / minFreqHz));
  if (maxTau <= minTau) return null;

  const diff = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let acc = 0;
    for (let i = 0; i < halfSize; i++) {
      const delta = buffer[i] - buffer[i + tau];
      acc += delta * delta;
    }
    diff[tau] = acc;
  }

  // 2. Função de diferença normalizada cumulativa (CMNDF)
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum === 0 ? 1 : (diff[tau] * tau) / runningSum;
  }

  // 3. Primeiro mínimo local abaixo do threshold
  let tauEstimate = -1;
  for (let tau = minTau; tau < maxTau; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  if (tauEstimate === -1) return null;

  // 4. Interpolação parabólica para precisão sub-amostra
  let betterTau = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxTau) {
    const s0 = cmndf[tauEstimate - 1];
    const s1 = cmndf[tauEstimate];
    const s2 = cmndf[tauEstimate + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) {
      betterTau = tauEstimate + (s2 - s0) / denom;
    }
  }

  const frequencyHz = sampleRate / betterTau;
  if (!Number.isFinite(frequencyHz) || frequencyHz < minFreqHz || frequencyHz > maxFreqHz) {
    return null;
  }

  return {
    frequencyHz,
    confidence: Math.max(0, Math.min(1, 1 - cmndf[tauEstimate])),
    rms,
  };
}

export class MicrophonePitchTracker {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private buffer: Float32Array<ArrayBuffer> = new Float32Array(2048);

  private minFreqHz = 180;
  private threshold = 0.16;
  private rmsThreshold = 0.012;

  setProfile(profile: 'violin' | 'voice'): void {
    if (profile === 'voice') {
      this.minFreqHz = 85;
      this.threshold = 0.24;
      this.rmsThreshold = 0.007;
    } else {
      this.minFreqHz = 180;
      this.threshold = 0.16;
      this.rmsThreshold = 0.012;
    }
  }

  async start(
    onPitch: (pitch: DetectedPitch | null) => void,
    options?: { profile?: 'violin' | 'voice' },
  ): Promise<void> {
    this.stop();
    if (options?.profile) {
      this.setProfile(options.profile);
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const ctx = new AudioContext();
    await ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    source.connect(analyser);

    this.stream = stream;
    this.ctx = ctx;
    this.analyser = analyser;
    this.buffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

    const tick = () => {
      if (!this.analyser || !this.ctx) return;
      this.analyser.getFloatTimeDomainData(this.buffer);
      const result = detectPitchYIN(this.buffer, {
        sampleRate: this.ctx.sampleRate,
        minFreqHz: this.minFreqHz,
        threshold: this.threshold,
        rmsThreshold: this.rmsThreshold,
      });
      onPitch(result);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
  }
}

export type GateStatus = 'accept' | 'wait-reattack' | 'wrong-note' | 'none';

export interface GateEvaluation {
  status: GateStatus;
  holdProgress: number; // 0..1
}

/**
 * Controla estabilidade, detecção de erro sustentado e separação de ataque (re-attack)
 * entre notas consecutivas, evitando que notas repetidas disparem na mesma arcada.
 */
export class PitchNoteGate {
  private lastMatchedMidi: number | null = null;
  private lastMatchedAt = 0;
  private peakRmsDuringMatch = 0;
  private prevRms = 0;
  private sawBreakSinceMatch = true;
  private stableSince: number | null = null;
  private stableMidi: number | null = null;
  private wrongSince: number | null = null;
  private lastValidAt = 0;

  reset(): void {
    this.lastMatchedMidi = null;
    this.lastMatchedAt = 0;
    this.peakRmsDuringMatch = 0;
    this.prevRms = 0;
    this.sawBreakSinceMatch = true;
    this.stableSince = null;
    this.stableMidi = null;
    this.wrongSince = null;
    this.lastValidAt = 0;
  }

  evaluate(params: {
    nowMs: number;
    targetMidi: number;
    matched: boolean;
    confidence: number;
    rms: number;
    minConfidence: number;
    holdMs?: number;
  }): GateEvaluation {
    const {
      nowMs,
      targetMidi,
      matched,
      confidence,
      rms,
      minConfidence,
      holdMs = 110,
    } = params;

    const isOnsetSpike = this.prevRms > 0 && rms > this.prevRms * 1.65 && rms > 0.025;
    this.prevRms = rms;

    if (!matched || confidence < minConfidence || rms < this.peakRmsDuringMatch * 0.45) {
      if (!matched || rms < this.peakRmsDuringMatch * 0.45) {
        this.sawBreakSinceMatch = true;
      }
      if (nowMs - this.lastValidAt > 60) {
        this.stableSince = null;
      }

      // Se segurou uma nota errada com boa confiança por >= 450ms, avisa para corrigir
      if (!matched && confidence >= minConfidence && rms > 0.01) {
        if (this.wrongSince === null) this.wrongSince = nowMs;
        if (nowMs - this.wrongSince >= 450) {
          return { status: 'wrong-note', holdProgress: 0 };
        }
      } else {
        this.wrongSince = null;
      }
      return { status: 'none', holdProgress: 0 };
    }

    this.wrongSince = null;
    if (isOnsetSpike) {
      this.sawBreakSinceMatch = true;
    }

    // Nota repetida: exige troca de arco/separação ou intervalo mínimo de 220ms
    if (this.lastMatchedMidi === targetMidi) {
      const elapsed = nowMs - this.lastMatchedAt;
      if (!this.sawBreakSinceMatch && elapsed < 620) {
        return { status: 'wait-reattack', holdProgress: 0 };
      }
      if (elapsed < 220) {
        return { status: 'wait-reattack', holdProgress: 0 };
      }
    } else if (this.lastMatchedMidi !== null && nowMs - this.lastMatchedAt < 140) {
      return { status: 'none', holdProgress: 0 };
    }

    this.lastValidAt = nowMs;
    if (rms > this.peakRmsDuringMatch) {
      this.peakRmsDuringMatch = rms;
    }

    if (this.stableMidi !== targetMidi || this.stableSince === null) {
      this.stableMidi = targetMidi;
      this.stableSince = nowMs;
      return { status: 'none', holdProgress: 0.05 };
    }

    const held = nowMs - this.stableSince;
    const holdProgress = Math.min(1, held / holdMs);

    if (held >= holdMs) {
      this.lastMatchedMidi = targetMidi;
      this.lastMatchedAt = nowMs;
      this.peakRmsDuringMatch = rms;
      this.sawBreakSinceMatch = false;
      this.stableSince = null;
      return { status: 'accept', holdProgress: 1 };
    }

    return { status: 'none', holdProgress };
  }
}
