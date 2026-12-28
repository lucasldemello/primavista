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

  setMinFreqHz(minFreqHz: number): void {
    this.minFreqHz = minFreqHz;
  }

  async start(
    onPitch: (pitch: DetectedPitch | null) => void,
    options?: { minFreqHz?: number },
  ): Promise<void> {
    this.stop();
    if (options?.minFreqHz) {
      this.minFreqHz = options.minFreqHz;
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
