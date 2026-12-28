import React from 'react';
import type { PitchReading } from '../../core/music/theory';

interface TunerMeterProps {
  active: boolean;
  reading: PitchReading | null;
  targetSolfege?: string;
  centsFromTarget?: number | null;
  promptText?: string;
}

export const TunerMeter: React.FC<TunerMeterProps> = ({
  active,
  reading,
  targetSolfege,
  centsFromTarget,
  promptText = 'Toque uma nota no violino…',
}) => {
  const clamped = Math.max(-50, Math.min(50, centsFromTarget ?? reading?.centsOff ?? 0));
  const needlePercent = 50 + clamped; // 0% (-50c) .. 100% (+50c)
  const inTune = Math.abs(clamped) <= 18 && reading !== null;

  return (
    <div className={`tuner-bar ${active ? 'is-active' : ''}`} aria-live="polite">
      <div className="tuner-top">
        <span className="tuner-detected">
          {!active
            ? 'Microfone desligado'
            : reading
              ? `Ouvindo: ${reading.solfegeName}`
              : promptText}
        </span>
        {targetSolfege && <span className="tuner-target">Alvo: {targetSolfege}</span>}
      </div>

      <div className="tuner-track" role="meter" aria-valuemin={-50} aria-valuemax={50} aria-valuenow={clamped}>
        <div className="tuner-sweet-spot" />
        <div
          className={`tuner-needle ${inTune ? 'in-tune' : ''}`}
          style={{ left: `${needlePercent}%` }}
        />
      </div>

      <div className="tuner-labels">
        <span>Baixo (♭)</span>
        <span>
          {reading
            ? `${clamped > 0 ? '+' : ''}${clamped} cents${inTune ? ' · Afinado!' : ''}`
            : 'Centro = afinado'}
        </span>
        <span>Alto (♯)</span>
      </div>
    </div>
  );
};
