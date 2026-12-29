import React from 'react';
import type { PitchReading } from '../../core/music/theory';

interface TunerMeterProps {
  active: boolean;
  reading: PitchReading | null;
  targetSolfege?: string;
  centsFromTarget?: number | null;
  toleranceCents?: number;
  holdProgress?: number;
  reattackPending?: boolean;
  reattackLabel?: string;
  promptText?: string;
  onTapPlayReference?: () => void;
}

export const TunerMeter: React.FC<TunerMeterProps> = ({
  active,
  reading,
  targetSolfege,
  centsFromTarget,
  toleranceCents = 35,
  holdProgress = 0,
  reattackPending = false,
  reattackLabel = '↺ Troque o arco para a próxima nota',
  promptText = 'Toque uma nota no violino…',
  onTapPlayReference,
}) => {
  const maxScale = toleranceCents > 50 ? 75 : 50;
  const rawCents = centsFromTarget ?? reading?.centsOff ?? 0;
  const clamped = Math.max(-maxScale, Math.min(maxScale, rawCents));
  const needlePercent = 50 + (clamped / maxScale) * 50;
  const inTune = Math.abs(rawCents) <= toleranceCents && reading !== null;
  const sweetSpotWidth = Math.min(84, Math.round((toleranceCents / maxScale) * 100));
  const sweetSpotLeft = (100 - sweetSpotWidth) / 2;

  const directionHint = !reading
    ? 'Centro = afinado'
    : inTune
      ? `✓ Afinado (${rawCents > 0 ? '+' : ''}${rawCents}c)`
      : rawCents < 0
        ? `↑ Suba (${rawCents}c)`
        : `↓ Abaixe (+${rawCents}c)`;

  return (
    <div
      className={`tuner-bar ${active ? 'is-active' : ''} ${onTapPlayReference ? 'is-tappable' : ''}`}
      aria-live="polite"
      onClick={onTapPlayReference}
      role={onTapPlayReference ? 'button' : undefined}
      tabIndex={onTapPlayReference ? 0 : undefined}
      onKeyDown={(ev) => {
        if (onTapPlayReference && (ev.key === 'Enter' || ev.key === ' ')) {
          ev.preventDefault();
          onTapPlayReference();
        }
      }}
    >
      <div className="tuner-top">
        <span className="tuner-detected">
          {!active
            ? 'Microfone desligado'
            : reading
              ? `Ouvindo: ${reading.solfegeName}`
              : promptText}
        </span>
        {targetSolfege && (
          <span className="tuner-target">
            Alvo: {targetSolfege}
            {onTapPlayReference ? ' · ▶' : ''}
          </span>
        )}
      </div>

      {reattackPending ? (
        <div className="tuner-reattack-banner">{reattackLabel}</div>
      ) : (
        <div
          className="tuner-track"
          role="meter"
          aria-valuemin={-maxScale}
          aria-valuemax={maxScale}
          aria-valuenow={clamped}
        >
          <div
            className="tuner-sweet-spot"
            style={{ left: `${sweetSpotLeft}%`, width: `${sweetSpotWidth}%` }}
          />
          {holdProgress > 0 && (
            <div
              className="tuner-hold-fill"
              style={{ width: `${Math.round(holdProgress * 100)}%` }}
            />
          )}
          <div
            className={`tuner-needle ${inTune ? 'in-tune' : ''}`}
            style={{ left: `${needlePercent}%` }}
          />
        </div>
      )}

      <div className="tuner-labels">
        <span>Grave (♭)</span>
        <span className={inTune ? 'is-intune-label' : ''}>{directionHint}</span>
        <span>Agudo (♯)</span>
      </div>
    </div>
  );
};
