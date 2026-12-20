import React from 'react';
import { CaretDown } from '@phosphor-icons/react';
import WeightFigure from './WeightFigure';

// A lift (or the warm-up) that isn't the one in hand, folded to one line on the live
// workout: name, a status line, a pip per set and the weight. Tapping it brings that
// lift up as the main card. It is drawn as the open card closed -- same surface, border
// and radius, with a down caret -- so it reads as something that opens, not as info. `upNext` outlines the row in the accent -- it marks the
// lift that comes next while a finished lift rests (or while warming up), and tapping
// it is how you move on early.
//
// Pips are small rounded rectangles, not dots (adherence dots are the app's only
// circles). Status is carried by shape as well as colour: hit is solid accent, missed
// is a dashed outline on the neutral tint, unlogged is a hollow outline.
const PIP_CLASS = {
  hit: 'bg-accent border-accent border-solid',
  missed: 'bg-neutral-tint border-ink/60 border-dashed',
  open: 'bg-transparent border-ink/32 border-solid',
};

const LiftRow = ({ name, status, weight, pips, upNext = false, onClick, ariaLabel, muted = false }) => (
  <button
    onClick={onClick}
    aria-label={ariaLabel}
    className={`w-full min-h-[56px] px-3 flex items-center gap-3 text-left rounded-[10px] border bg-surface transition-transform active:scale-[0.99] active:bg-ink/5 ${upNext ? 'border-accent' : 'border-ink/14'}`}
  >
    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
      <span className={`font-display text-card font-semibold tracking-[-0.025em] truncate ${muted ? 'text-ink/62' : ''}`}>{name}</span>
      <span className={`text-meta truncate ${upNext ? 'text-accent-300' : 'text-ink/62'}`}>{status}</span>
    </span>
    {pips.length > 0 && (
      <span aria-hidden="true" className="flex gap-1 shrink-0">
        {pips.map((state, i) => (
          <span key={i} data-pip={state} className={`w-3 h-2 box-border rounded-[2px] border-[1.5px] ${PIP_CLASS[state]}`} />
        ))}
      </span>
    )}
    <WeightFigure value={weight} className="min-w-16 text-right shrink-0" />
    <CaretDown size={16} aria-hidden="true" className={`shrink-0 ${upNext ? 'text-accent-300' : 'text-ink/62'}`} />
  </button>
);

export default LiftRow;
