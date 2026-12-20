import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowBendDownRight, Info, Question, X } from '@phosphor-icons/react';
import { targetReps } from '../utils';
import { MAX_SETS } from '../constants';
import WeightInput from './WeightInput';
import BarLoad from './BarLoad';

const LONG_PRESS_MS = 450;

// The lift in hand on the live workout. Only one lift is open at a time; the others
// fold to LiftRows around it (see TrainScreen). The card is the weight, the loaded bar
// and the set targets -- the how-to text sits behind the ? toggle so the targets, the
// thing you actually touch between sets, stay the biggest thing on screen.
const ExerciseCard = React.memo(({ ex, exIdx, onToggleSet, onOpenRepPicker, onWeightChange, setWeightMin, onSetWeightChange, onOpenGuide, warmHint }) => {
  const { t } = useTranslation();
  const isRamped = Array.isArray(ex.setWeights);
  // A ramp's "top set" is its heaviest -- the last rung, except on a back-off day
  // (identified by an 8-rep set) where the triple just before it is the real top.
  const hasBackoff = isRamped && ex.setReps.includes(8);
  const topIndex = isRamped ? (hasBackoff ? ex.setWeights.length - 2 : ex.setWeights.length - 1) : -1;
  const topWeight = isRamped ? ex.setWeights[topIndex] : ex.weight;
  const bottomWeight = isRamped ? Math.min(...ex.setWeights) : ex.weight;
  // The weight control and the bar track whichever set hasn't been logged yet -- once
  // every set is done there's nothing left "in progress", so both settle on the last one.
  const firstPendingIndex = ex.setsCompleted.findIndex(r => r === null);
  const currentSetIndex = firstPendingIndex === -1 ? ex.setsCompleted.length - 1 : firstPendingIndex;
  const currentSetWeight = isRamped ? ex.setWeights[currentSetIndex] : ex.weight;
  const exName = t('exercises.' + ex.id);

  const pressTimerRef = useRef(null);
  const longPressFiredRef = useRef(false);
  const hasMissed = ex.setsCompleted.some((r, i) => r !== null && r < targetReps(ex, i));
  // Help belongs to the set it was opened on: logging that set (or this card giving way
  // to another lift) changes the key, so the panel closes instead of following you.
  const helpKey = `${ex.id}:${firstPendingIndex}`;
  const [helpFor, setHelpFor] = useState(null);
  const helpOpen = helpFor === helpKey;

  const clearPressTimer = () => {
    if (pressTimerRef.current) { clearTimeout(pressTimerRef.current); pressTimerRef.current = null; }
  };

  // Sets are logged in order: only the next pending set (or one already logged, to
  // correct it) takes a tap or long-press. Later unlogged sets stay visible as the plan
  // but locked until the ones before them are done.
  const isSetLocked = (setIdx) => ex.setsCompleted[setIdx] === null && setIdx !== firstPendingIndex;

  const handlePointerDown = (setIdx) => {
    if (isSetLocked(setIdx)) return;
    longPressFiredRef.current = false;
    clearPressTimer();
    pressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      onOpenRepPicker?.(exIdx, setIdx);
    }, LONG_PRESS_MS);
  };

  const handlePointerUp = () => clearPressTimer();

  const handleClick = (setIdx) => {
    if (longPressFiredRef.current) { longPressFiredRef.current = false; return; }
    if (isSetLocked(setIdx)) return;
    onToggleSet(exIdx, setIdx);
  };

  const mutedClass = 'text-ink/62';

  return (
    <section aria-label={exName} className="p-4 rounded-[10px] border bg-surface border-ink/14">
      <div className="flex items-center justify-between h-5">
        <p className="font-mono text-kicker font-bold uppercase tracking-[0.14em] text-accent-300">
          {firstPendingIndex === -1
            ? t('workout.allSetsLogged', { total: ex.setsCompleted.length })
            : t('workout.nowSet', { current: currentSetIndex + 1, total: ex.setsCompleted.length })}
        </p>
        <button
          onClick={() => setHelpFor(helpOpen ? null : helpKey)}
          aria-label={t('workout.helpAria', { exercise: exName })}
          aria-expanded={helpOpen}
          className={`w-9 h-9 -my-2 -mr-2.5 flex items-center justify-center ${helpOpen ? 'text-accent-300' : 'text-ink/50'}`}
        ><Question size={17} /></button>
      </div>
      <h3 className="font-display font-semibold tracking-[-0.025em] text-[20px] mt-1.5 truncate">{exName}</h3>
      {isRamped && (
        <p className={`text-[12.5px] tabular-nums ${mutedClass}`}>{t('workout.rampSetsMeta', { sets: ex.sets, from: bottomWeight, to: topWeight })}</p>
      )}
      {warmHint && <p className={`text-[12.5px] ${mutedClass}`}>{warmHint}</p>}
      <div className="mt-2 flex justify-center">
        {isRamped ? (
          <WeightInput
            value={ex.setWeights[currentSetIndex]}
            increment={ex.increment}
            min={setWeightMin}
            onChange={(next) => onSetWeightChange(currentSetIndex, next)}
            label={exName}
            variant="hero"
          />
        ) : (
          <WeightInput
            value={ex.weight}
            increment={ex.increment}
            min={20}
            onChange={onWeightChange}
            label={exName}
            variant="hero"
          />
        )}
      </div>

      <div className="mt-3">
        <BarLoad weight={currentSetWeight} />
      </div>

      <div className="flex justify-start gap-2 items-start mt-4">
        {ex.setsCompleted.map((r, ri) => {
          const target = targetReps(ex, ri);
          const passed = r !== null && r === target;
          const missed = r !== null && r < target;
          const locked = isSetLocked(ri);
          let stateClass;
          if (passed) stateClass = 'border-2 border-accent bg-accent text-ground shadow-[0_0_0_3px_var(--color-accent-900)]';
          else if (missed) stateClass = 'border-2 border-dashed border-ink/50 bg-neutral-tint text-ink';
          else stateClass = 'border-2 border-ink/42 bg-ink/7 text-ink/85';
          return (
            <div key={ri} className="flex flex-col items-center gap-1" style={{ width: `calc((100% - ${8 * (MAX_SETS - 1)}px) / ${MAX_SETS})` }}>
              <button
                onClick={() => handleClick(ri)}
                onPointerDown={() => handlePointerDown(ri)}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onContextMenu={(e) => e.preventDefault()}
                disabled={locked}
                aria-label={`Set ${ri + 1}${r !== null ? `, ${r} reps` : ''}`}
                className={`relative w-full aspect-[1.35] rounded-[10px] flex items-center justify-center transition-all touch-manipulation ${locked ? 'opacity-35' : 'active:scale-90'} ${stateClass}`}
              >
                <span className="font-display text-[20px] font-semibold tabular-nums">{r !== null ? r : target}</span>
                {missed && (
                  <span className="absolute -top-1 -right-1 w-[19px] h-[19px] rounded-full bg-neutral-tint flex items-center justify-center">
                    <X size={9} weight="bold" />
                  </span>
                )}
              </button>
              {isRamped && <span className={`font-display text-kicker tabular-nums ${ri === topIndex ? 'font-semibold text-accent-300' : mutedClass}`}>{ex.setWeights[ri]}</span>}
            </div>
          );
        })}
      </div>
      {hasMissed && (
        <p className="flex items-center gap-1 text-[12.5px] mt-3">
          <ArrowBendDownRight size={13} className="text-accent shrink-0" />
          <span className="text-ink/78">
            {isRamped ? t('workout.missedNoteTopSet') : t('workout.missedNote', { weight: ex.weight })}
          </span>
        </p>
      )}
      {helpOpen && (
        <div className="mt-3">
          <p className={`text-[12.5px] leading-snug ${mutedClass}`}>{t('workout.setHint', { count: targetReps(ex, currentSetIndex) })}</p>
          <p className={`text-[12.5px] leading-snug mt-1 ${mutedClass}`}>{t('workout.rowHint')}</p>
          <button
            onClick={onOpenGuide}
            className="flex items-center gap-1 min-h-9 mt-1 text-[12.5px] font-medium text-accent-300"
          ><Info size={13} /> {t('technique.openAria', { exercise: exName })}</button>
        </div>
      )}
    </section>
  );
});

export default ExerciseCard;
