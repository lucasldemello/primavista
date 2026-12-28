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
  { finger: 0, placement: 'open', semitone: 0, y: 36, label: 'Solta' },
  { finger: 1, placement: 'low', semitone: 1, y: 82, label: '1 baixo' },
  { finger: 1, placement: 'normal', semitone: 2, y: 120, label: '1' },
  { finger: 2, placement: 'low', semitone: 3, y: 156, label: '2 baixo' },
  { finger: 2, placement: 'high', semitone: 4, y: 192, label: '2 alto' },
  { finger: 3, placement: 'normal', semitone: 5, y: 226, label: '3' },
  { finger: 3, placement: 'high', semitone: 6, y: 260, label: '3 alto' },
  { finger: 4, placement: 'normal', semitone: 7, y: 292, label: '4' },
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
        viewBox="0 0 304 322"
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
        <path d="M 40 50 L 264 50 L 279 314 L 25 314 Z" fill="url(#mapleNeck)" opacity="0.88" />
        {/* Espelho de ébano */}
        <path d="M 45 51 L 259 51 L 273 312 L 31 312 Z" fill="url(#ebonyWood)" />
        {/* Pestana em marfim */}
        <rect x="42" y="45" width="220" height="8" rx="3" fill="#f3ead8" stroke="#c8bc9f" strokeWidth="1" />

        {/* Guias discretas das referências de 1ª posição */}
        {[120, 192, 226, 292].map((y) => (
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

        {/* As 4 cordas: Sol, Ré, Lá, Mi (bem separadas do marcador 0) */}
        {VIOLIN_STRINGS.map((str) => {
          const x = STRING_X[str.id];
          const strokeW = 3.1 - str.id * 0.55;
          return (
            <g key={str.id}>
              <rect
                x={x - 16}
                y="1"
                width="32"
                height="19"
                rx="9.5"
                fill={str.color}
                opacity="0.16"
              />
              <text
                x={x}
                y="14"
                textAnchor="middle"
                fontSize="12"
                fontWeight="800"
                fill={str.color}
              >
                {str.name}
              </text>
              <line x1={x} x2={x} y1="48" y2="310" stroke="#dfd7c8" strokeWidth={strokeW} />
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
                <circle cx={x} cy={slot.y} r="14" fill="transparent" />
                {isTarget && !isFeedback && (
                  <circle
                    cx={x}
                    cy={slot.y}
                    r="12.5"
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
                    r={isTarget || isFeedback ? 9.5 : 4.5}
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
                    y={slot.y + 3.5}
                    textAnchor="middle"
                    fontSize="10.5"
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
