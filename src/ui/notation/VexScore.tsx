import React, { useEffect, useRef } from 'react';
import {
  Accidental,
  Annotation,
  BarlineType,
  Beam,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveNote,
  Voice,
} from 'vexflow';
import type { LessonSpec } from '../../core/curriculum/lessons';
import { getNoteById, KEY_SIGNATURES, type KeySignatureId } from '../../core/music/theory';

export type StepOutcome = 'correct' | 'wrong' | 'pending';

interface VexScoreProps {
  lesson: LessonSpec;
  activeGlobalIndex: number;
  outcomes: Record<number, StepOutcome>;
  showFingers: boolean;
  showAnchorMarks: boolean;
  onSelectNoteIndex?: (globalIndex: number) => void;
}

const KEY_DEFAULT_ACCIDENTAL: Record<KeySignatureId, Record<string, '#' | 'b' | null>> = {
  C: {},
  G: { Fá: '#' },
  D: { Fá: '#', Dó: '#' },
  A: { Fá: '#', Dó: '#', Sol: '#' },
  F: { Si: 'b' },
};

export const VexScore: React.FC<VexScoreProps> = ({
  lesson,
  activeGlobalIndex,
  outcomes,
  showFingers,
  showAnchorMarks,
  onSelectNoteIndex,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';

    const isCompact = typeof window !== 'undefined' && window.innerWidth < 540;
    const measuresPerRow = isCompact ? 1 : 2;
    const rows = Math.ceil(lesson.measures.length / measuresPerRow);
    const width = isCompact ? 372 : 720;
    const rowHeight = 148;
    const height = Math.max(170, rows * rowHeight + 24);

    const renderer = new Renderer(container, Renderer.Backends.SVG);
    renderer.resize(width, height);
    const context = renderer.getContext();

    const [numBeatsStr, beatValueStr] = lesson.timeSignature.split('/');
    const numBeats = Number(numBeatsStr);
    const beatValue = Number(beatValueStr);

    let globalIdx = 0;

    lesson.measures.forEach((measure, mIdx) => {
      const row = Math.floor(mIdx / measuresPerRow);
      const col = mIdx % measuresPerRow;
      const isFirstInRow = col === 0;
      const isVeryFirst = mIdx === 0;

      const x = isCompact ? 10 : isFirstInRow ? 16 : 372;
      const staveWidth = isCompact ? 352 : isFirstInRow ? 356 : 332;
      const y = 26 + row * rowHeight;

      const stave = new Stave(x, y, staveWidth);
      if (isFirstInRow) {
        stave.addClef('treble');
        const vexKey = KEY_SIGNATURES[lesson.keySignature].vexSpec;
        if (vexKey !== 'C') {
          stave.addKeySignature(vexKey);
        }
      }
      if (isVeryFirst) {
        stave.addTimeSignature(lesson.timeSignature);
      }
      if (measure.repeatStart) {
        stave.setBegBarType(BarlineType.REPEAT_BEGIN);
      }
      if (measure.repeatEnd) {
        stave.setEndBarType(BarlineType.REPEAT_END);
      } else if (mIdx === lesson.measures.length - 1) {
        stave.setEndBarType(BarlineType.END);
      }

      stave.setContext(context).draw();

      const staveNotes: StaveNote[] = [];
      const eighthRun: StaveNote[] = [];
      const beams: Beam[] = [];
      const clickableIndices: number[] = [];

      const flushEighths = () => {
        if (eighthRun.length >= 2) {
          beams.push(new Beam([...eighthRun]));
        }
        eighthRun.length = 0;
      };

      const keyDefaults = KEY_DEFAULT_ACCIDENTAL[lesson.keySignature];

      for (const ev of measure.events) {
        const currentGlobal = globalIdx++;
        const note = ev.noteId ? getNoteById(ev.noteId) : undefined;
        const isDottedHalf = ev.duration === 'hd';
        const vfDuration = isDottedHalf ? 'h' : ev.duration;

        const sn = new StaveNote({
          keys: [note ? note.vexKey : 'b/4'],
          duration: vfDuration,
          dots: isDottedHalf ? 1 : 0,
          autoStem: ev.duration !== 'qr',
        });

        if (isDottedHalf) {
          Dot.buildAndAttach([sn], { all: true });
        }

        if (note) {
          const expectedByKey = keyDefaults[note.baseName] ?? null;
          if (note.accidental && note.accidental !== expectedByKey) {
            sn.addModifier(new Accidental(note.accidental), 0);
          } else if (!note.accidental && expectedByKey !== null) {
            sn.addModifier(new Accidental('n'), 0);
          }

          if (ev.bow) {
            const bowSymbol = ev.bow === 'down' ? '∏' : 'V';
            sn.addModifier(
              new Annotation(bowSymbol)
                .setFont('sans-serif', 11, 'bold')
                .setVerticalJustification(Annotation.VerticalJustify.TOP),
              0,
            );
          }

          if (showFingers && note.fingerings[0]) {
            const f = note.fingerings[0];
            const fingerLabel = f.finger === 0 ? '0' : `${f.finger}`;
            sn.addModifier(
              new Annotation(fingerLabel)
                .setFont('sans-serif', 11, 'bold')
                .setVerticalJustification(Annotation.VerticalJustify.BOTTOM),
              0,
            );
          } else if (showAnchorMarks && note.isAnchor) {
            sn.addModifier(
              new Annotation('◆')
                .setFont('sans-serif', 10, 'normal')
                .setVerticalJustification(Annotation.VerticalJustify.BOTTOM),
              0,
            );
          }
        }

        const outcome = outcomes[currentGlobal];
        const isActive = currentGlobal === activeGlobalIndex;
        if (isActive) {
          sn.setStyle({ fillStyle: '#0d7a55', strokeStyle: '#0d7a55' });
        } else if (outcome === 'correct') {
          sn.setStyle({ fillStyle: '#2d7a46', strokeStyle: '#2d7a46' });
        } else if (outcome === 'wrong') {
          sn.setStyle({ fillStyle: '#c44234', strokeStyle: '#c44234' });
        } else {
          sn.setStyle({ fillStyle: '#1e2824', strokeStyle: '#1e2824' });
        }

        if (ev.duration === '8' && note) {
          eighthRun.push(sn);
        } else {
          flushEighths();
        }

        staveNotes.push(sn);
        clickableIndices.push(currentGlobal);
      }
      flushEighths();

      const voice = new Voice({ numBeats, beatValue });
      voice.setStrict(false);
      voice.addTickables(staveNotes);

      const formatWidth = Math.max(120, stave.getNoteEndX() - stave.getNoteStartX() - 18);
      new Formatter().joinVoices([voice]).format([voice], formatWidth);
      voice.draw(context, stave);

      for (const beam of beams) {
        beam.setContext(context).draw();
      }

      if (onSelectNoteIndex) {
        staveNotes.forEach((sn, idx) => {
          const el = sn.getSVGElement();
          if (el) {
            el.style.cursor = 'pointer';
            const gIdx = clickableIndices[idx];
            el.addEventListener('click', () => onSelectNoteIndex(gIdx));
          }
        });
      }
    });

    const svgEl = container.querySelector('svg');
    if (svgEl) {
      svgEl.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svgEl.removeAttribute('width');
      svgEl.removeAttribute('height');
      svgEl.style.width = '100%';
      svgEl.style.height = 'auto';
      svgEl.style.display = 'block';
    }
  }, [lesson, activeGlobalIndex, outcomes, showFingers, showAnchorMarks, onSelectNoteIndex]);

  return (
    <div
      ref={containerRef}
      className="vex-score"
      aria-label={`Partitura da lição ${lesson.title}`}
    />
  );
};
