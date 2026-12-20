import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, Question } from '@phosphor-icons/react';
import { MAX_SETS } from '../constants';
import BarLoad from './BarLoad';

// The first card of a Standard workout: warm-up sets for the opening lift, ticked like
// work sets but never saved or counted toward progression. The opening lift's row
// below it reads "Tap to skip warm-up" (see TrainScreen), which is the only way to skip,
// so the card itself stays as bare as the lift cards.
const WarmupCard = ({ liftId, sets, done, onToggle, onOpenGuide }) => {
  const { t } = useTranslation();
  const exName = t('exercises.' + liftId);
  const nextIdx = done.findIndex(d => !d);
  const currentIdx = nextIdx === -1 ? sets.length - 1 : nextIdx;
  const helpKey = String(nextIdx);
  const [helpFor, setHelpFor] = useState(null);
  const helpOpen = helpFor === helpKey;

  return (
    <section aria-label={t('workout.warmupTitle', { exercise: exName })} className="p-4 rounded-[10px] border bg-surface border-ink/14">
      <div className="flex items-center justify-between h-5">
        <p className="font-mono text-kicker font-bold uppercase tracking-[0.14em] text-accent-300">
          {t('workout.warmupKicker', { current: currentIdx + 1, total: sets.length })}
        </p>
        <button
          onClick={() => setHelpFor(helpOpen ? null : helpKey)}
          aria-label={t('workout.helpAria', { exercise: t('warmup.warmup') })}
          aria-expanded={helpOpen}
          className={`w-9 h-9 -my-2 -mr-2.5 flex items-center justify-center ${helpOpen ? 'text-accent-300' : 'text-ink/50'}`}
        ><Question size={17} /></button>
      </div>
      <h3 className="font-display font-semibold tracking-[-0.025em] text-[20px] mt-1.5 truncate">{t('workout.warmupTitle', { exercise: exName })}</h3>
      <p className="mt-2 flex items-baseline justify-center gap-1">
        <span className="font-display text-[40px] leading-none font-semibold tabular-nums text-accent-300">{sets[currentIdx].weight}</span>
        <span className="text-[13px] text-ink/62">kg</span>
      </p>

      <div className="mt-3">
        <BarLoad weight={sets[currentIdx].weight} />
      </div>

      <div className="flex justify-start gap-2 items-start mt-4">
        {sets.map((s, i) => {
          const locked = !done[i] && i !== nextIdx;
          const stateClass = done[i]
            ? 'border-2 border-accent bg-accent text-ground shadow-[0_0_0_3px_var(--color-accent-900)]'
            : 'border-2 border-ink/42 bg-ink/7 text-ink/85';
          return (
            <div key={i} className="flex flex-col items-center gap-1" style={{ width: `calc((100% - ${8 * (MAX_SETS - 1)}px) / ${MAX_SETS})` }}>
              <button
                onClick={() => { if (!locked) onToggle(i); }}
                disabled={locked}
                aria-label={t(done[i] ? 'workout.warmupSetDoneAria' : 'workout.warmupSetAria', { n: i + 1, reps: s.reps, weight: s.weight })}
                className={`w-full aspect-[1.35] rounded-[10px] flex items-center justify-center transition-all touch-manipulation ${locked ? 'opacity-35' : 'active:scale-90'} ${stateClass}`}
              >
                <span className="font-display text-[20px] font-semibold tabular-nums">{s.reps}</span>
              </button>
              <span className="font-display text-kicker tabular-nums text-ink/62">{s.weight}</span>
            </div>
          );
        })}
      </div>
      {helpOpen && (
        <div className="mt-3">
          <p className="text-[12.5px] leading-snug text-ink/62">{t('workout.warmupHint')}</p>
          <p className="text-[12.5px] leading-snug mt-1 text-ink/62">{t('workout.rowHint')}</p>
          <button
            onClick={onOpenGuide}
            className="flex items-center gap-1 min-h-9 mt-1 text-[12.5px] font-medium text-accent-300"
          ><Info size={13} /> {t('technique.openAria', { exercise: exName })}</button>
        </div>
      )}
    </section>
  );
};

export default WarmupCard;
