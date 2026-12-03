import React from 'react';
import {
  describeFingering,
  VIOLIN_STRINGS,
  type FingerNumber,
  type FingerPlacement,
  type NoteSpec,
  type ViolinStringId,
} from '../../core/music/theory';

export interface FingerboardTap {
  stringId: ViolinStringId;
  finger: FingerNumber;
  placement: FingerPlacement;
}

interface ViolinFingerboardProps {
  targetNote: NoteSpec | null;
  showGuide: boolean;
  interactive: boolean;
  lastFeedback?: {
    tap: FingerboardTap;
    correct: boolean;
  } | null;
  onTapPosition?: (tap: FingerboardTap) => void;
}

interface FretSlot {
  finger: FingerNumber;
  placement: FingerPlacement;
  semitone: number;
  y: number;
  label: string;
}

const SLOTS: FretSlot[] = [
  { finger: 0, placement: 'open', semitone: 0, y: 28, label: 'Solta' },
  { finger: 1, placement: 'low', semitone: 1, y: 74, label: '1 baixo' },
  { finger: 1, placement: 'normal', semitone: 2, y: 112, label: '1' },
  { finger: 2, placement: 'low', semitone: 3, y: 148, label: '2 baixo' },
  { finger: 2, placement: 'high', semitone: 4, y: 184, label: '2 alto' },
  { finger: 3, placement: 'normal', semitone: 5, y: 218, label: '3' },
  { finger: 3, placement: 'high', semitone: 6, y: 252, label: '3 alto' },
  { finger: 4, placement: 'normal', semitone: 7, y: 284, label: '4' },
];

const STRING_X: Record<ViolinStringId, number> = {
  0: 70,
  1: 124,
  2: 178,
  3: 232,
};

export const ViolinFingerboard: React.FC<ViolinFingerboardProps> = ({
  targetNote,
  showGuide,
  interactive,
  lastFeedback,
  onTapPosition,
}) => {
  const targetFingerings = targetNote?.fingerings ?? [];
  const primaryFingering = targetFingerings[0] ?? null;

  return (
    <div className="fingerboard-card">
      <div className="fingerboard-header">
        <span>Espelho do Violino · 1ª posição</span>
        {showGuide && primaryFingering && (
          <strong className="fingerboard-hint">{describeFingering(primaryFingering)}</strong>
        )}
      </div>

      <svg
        viewBox="0 0 304 316"
        className="fingerboard-svg"
        role="group"
        aria-label="Espelho do violino com as cordas Sol, Ré, Lá e Mi"
      >
        <defs>
          <linearGradient id="ebonyWood" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2c2621" />
            <stop offset="55%" stopColor="#1b1815" />
            <stop offset="100%" stopColor="#110f0d" />
          </linearGradient>
          <linearGradient id="mapleNeck" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#c78343" />
            <stop offset="50%" stopColor="#e2a868" />
            <stop offset="100%" stopColor="#b87336" />
          </linearGradient>
        </defs>

        {/* Borda sutil do braço em maple envernizado */}
        <path d="M 40 42 L 264 42 L 279 306 L 25 306 Z" fill="url(#mapleNeck)" opacity="0.88" />
        {/* Espelho de ébano */}
        <path d="M 45 43 L 259 43 L 273 304 L 31 304 Z" fill="url(#ebonyWood)" />
        {/* Pestana em marfim */}
        <rect x="42" y="36" width="220" height="9" rx="3.5" fill="#f3ead8" stroke="#c8bc9f" strokeWidth="1" />

        {/* Guias discretas das referências de 1ª posição */}
        {[112, 184, 218, 284].map((y) => (
          <line
            key={y}
            x1="46"
            x2="258"
            y1={y}
            y2={y}
            stroke="rgba(243,234,216,0.13)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
        ))}

        {/* Rótulos laterais das fôrmas */}
        {SLOTS.map((slot) => (
          <text
            key={`${slot.finger}-${slot.placement}`}
            x="15"
            y={slot.y + 4}
            fontSize="9.5"
            fontWeight="600"
            fill="var(--muted)"
            textAnchor="middle"
          >
            {slot.label}
          </text>
        ))}

        {/* As 4 cordas: Sol, Ré, Lá, Mi */}
        {VIOLIN_STRINGS.map((str) => {
          const x = STRING_X[str.id];
          const strokeW = 3.1 - str.id * 0.55;
          return (
            <g key={str.id}>
              <rect
                x={x - 16}
                y="2"
                width="32"
                height="20"
                rx="10"
                fill={str.color}
                opacity="0.14"
              />
              <text
                x={x}
                y="16"
                textAnchor="middle"
                fontSize="12.5"
                fontWeight="800"
                fill={str.color}
              >
                {str.name}
              </text>
              <line x1={x} x2={x} y1="40" y2="302" stroke="#dfd7c8" strokeWidth={strokeW} />
            </g>
          );
        })}

        {/* Pontos tocáveis por corda e semitom */}
        {VIOLIN_STRINGS.map((str) =>
          SLOTS.map((slot) => {
            const x = STRING_X[str.id];
            const isTarget =
              showGuide &&
              targetFingerings.some(
                (f) =>
                  f.stringId === str.id &&
                  f.finger === slot.finger &&
                  f.placement === slot.placement,
              );
            const isFeedback =
              lastFeedback &&
              lastFeedback.tap.stringId === str.id &&
              lastFeedback.tap.finger === slot.finger &&
              lastFeedback.tap.placement === slot.placement;

            let fill = 'transparent';
            let stroke = 'transparent';
            if (isFeedback) {
              fill = lastFeedback.correct ? '#1e8a5c' : '#c94034';
              stroke = '#fffdf9';
            } else if (isTarget) {
              fill = str.color;
              stroke = '#fff8ec';
            }

            return (
              <g
                key={`${str.id}-${slot.semitone}`}
                className={interactive ? 'finger-slot interactive' : 'finger-slot'}
                role={interactive ? 'button' : undefined}
                tabIndex={interactive ? 0 : undefined}
                aria-label={`${str.name} · ${slot.label}`}
                onClick={() => {
                  if (interactive) {
                    onTapPosition?.({
                      stringId: str.id,
                      finger: slot.finger,
                      placement: slot.placement,
                    });
                  }
                }}
                onKeyDown={(ev) => {
                  if (interactive && (ev.key === 'Enter' || ev.key === ' ')) {
                    ev.preventDefault();
                    onTapPosition?.({
                      stringId: str.id,
                      finger: slot.finger,
                      placement: slot.placement,
                    });
                  }
                }}
              >
                <circle cx={x} cy={slot.y} r="15" fill="transparent" />
                {isTarget && !isFeedback && (
                  <circle
                    cx={x}
                    cy={slot.y}
                    r="14"
                    fill="none"
                    stroke={str.color}
                    strokeWidth="1.8"
                    opacity="0.55"
                  />
                )}
                {(isTarget || isFeedback || interactive) && (
                  <circle
                    cx={x}
                    cy={slot.y}
                    r={isTarget || isFeedback ? 11 : 4.5}
                    fill={
                      isTarget || isFeedback
                        ? fill
                        : slot.finger === 0
                          ? 'rgba(243,234,216,0.34)'
                          : 'rgba(255,255,255,0.11)'
                    }
                    stroke={stroke}
                    strokeWidth="2"
                  />
                )}
                {(isTarget || isFeedback) && (
                  <text
                    x={x}
                    y={slot.y + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="800"
                    fill="#ffffff"
                    pointerEvents="none"
                  >
                    {slot.finger}
                  </text>
                )}
              </g>
            );
          }),
        )}
      </svg>
    </div>
  );
};
