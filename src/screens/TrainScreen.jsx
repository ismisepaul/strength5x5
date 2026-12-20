import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CaretDown, CaretRight, Play, Info, Barbell, Moon, CheckCircle } from '@phosphor-icons/react';
import { INITIAL_WEIGHTS } from '../constants';
import { getProgram, topWeightOf } from '../programs';
import { plannedVolume, targetReps, warmupSets } from '../utils';
import { getWeekVerdict } from '../utils/chartData';
import WeightInput from '../components/WeightInput';
import BarSetupDiagram from '../components/BarSetupDiagram';
import PlateStrip from '../components/PlateStrip';
import ExerciseCard from '../components/ExerciseCard';
import WarmupCard from '../components/WarmupCard';
import LiftRow from '../components/LiftRow';
import WeekPips from '../components/WeekPips';
import ExtraSessionModal from '../components/modals/ExtraSessionModal';

const isLogged = (ex) => ex.setsCompleted.every(s => s !== null);
const loggedCount = (ex) => ex.setsCompleted.filter(s => s !== null).length;
// When a lift's last set went in: the latest stamp in setTimes (stamped by App's
// applySetValue). A rep correction keeps the original stamp, so it doesn't restart this.
const finishedAt = (ex) => Math.max(0, ...(ex.setTimes ?? []).filter(Boolean));

// The live workout, one lift at a time: the lift in hand is a full ExerciseCard, every
// other lift (and the warm-up) folds to a LiftRow around it. Which lift is open is pure
// presentation -- logging, timing and progression all still go through App's handlers.
//
//   - Opening order: the warm-up (Standard only, until done or skipped), then the first
//     lift with a set still to log.
//   - After a lift's last set it stays open for one rest interval (`holdSeconds`), so a
//     missed last rep can still be tapped down before the next lift takes over. The
//     next lift's row is outlined "Up next" meanwhile; tapping it moves on early.
//   - Tapping any row opens that lift; finishing the lift you opened hands back to the
//     opening order.
const ActiveWorkout = ({
  currentWorkout, handleToggleSet, handleOpenRepPicker, handleUpdateActiveWeight, handleUpdateActiveSetWeight,
  setGuideLift, finishWorkout, setShowCancelModal, holdSeconds = 90, warmup, setWarmup,
}) => {
  const { t } = useTranslation();
  const [focusId, setFocusId] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const exercises = currentWorkout?.exercises ?? [];

  const firstPending = exercises.find(ex => !isLogged(ex)) ?? null;
  const allDone = exercises.length > 0 && !firstPending;

  // Warm-up: Standard program only (a Madcow ramp is its own warm-up), for the opening
  // lift. Its ticks live in App, keyed to this session's start so a new workout starts
  // clean; they are never written into the workout or its history.
  const first = exercises[0];
  const warmApplies = !!first && !Array.isArray(first.setWeights) && first.weight > 20;
  const warmSets = warmApplies ? warmupSets(first.weight) : [];
  const sessionKey = currentWorkout?.startedAt ?? null;
  const ws = warmup?.key === sessionKey ? warmup : { key: sessionKey, done: warmSets.map(() => false), skipped: false };
  const warmComplete = warmApplies && ws.done.length > 0 && ws.done.every(Boolean);
  const firstStarted = !!first && loggedCount(first) > 0;
  const warmOpen = warmApplies && !ws.skipped && !warmComplete && !firstStarted;

  // The lift most recently finished, and whether it is still inside its hold.
  const recent = exercises
    .filter(ex => isLogged(ex) && finishedAt(ex) > 0)
    .reduce((best, ex) => (!best || finishedAt(ex) > finishedAt(best) ? ex : best), null);
  const holdEnds = recent ? finishedAt(recent) + holdSeconds * 1000 : 0;
  const holding = !focusId && !!recent && Math.max(now, Date.now()) < holdEnds;

  // One re-render when the hold runs out, so the next lift comes up on its own.
  useEffect(() => {
    if (!holdEnds) return undefined;
    const remaining = holdEnds - Date.now();
    if (remaining <= 0) return undefined;
    const id = setTimeout(() => setNow(Date.now()), remaining + 50);
    return () => clearTimeout(id);
  }, [holdEnds]);

  // A lift you opened by hand hands back to the opening order the moment you finish it,
  // which then holds it for its rest like any other.
  //
  // The reverse: clearing a set on the open lift (correcting it, by tapping down past 0
  // or "Clear set") makes that lift unfinished, and the opening order would then hand
  // the screen to whichever lift is still inside its rest hold -- the card you were
  // correcting would jump away mid-edit. So the open lift turning unfinished pins it
  // open. Layout effect so the jump is never painted.
  const prevLoggedRef = useRef({});
  const lastOpenRef = useRef(null);
  useLayoutEffect(() => {
    const next = {};
    exercises.forEach(ex => {
      next[ex.id] = isLogged(ex);
      const was = prevLoggedRef.current[ex.id];
      if (next[ex.id] && was === false && focusId === ex.id) setFocusId(null);
      if (!next[ex.id] && was === true && lastOpenRef.current === ex.id && focusId !== ex.id) setFocusId(ex.id);
    });
    prevLoggedRef.current = next;
  }, [exercises, focusId]);

  const validFocus = focusId === 'warmup' ? (warmApplies ? 'warmup' : null)
    : exercises.some(ex => ex.id === focusId) ? focusId : null;
  const openId = validFocus
    ?? (holding ? recent.id : warmOpen ? 'warmup' : firstPending ? firstPending.id : exercises.at(-1)?.id);
  useLayoutEffect(() => { lastOpenRef.current = openId; });
  const onWarmup = openId === 'warmup';
  const upNextId = (holding || onWarmup) && firstPending ? firstPending.id : null;

  const setWarm = (patch) => setWarmup({ ...ws, ...patch, key: sessionKey });
  const toggleWarmSet = (i) => {
    const done = ws.done.map((d, j) => (j === i ? !d : d));
    setWarm({ done });
    if (done.every(Boolean) && focusId === 'warmup') setFocusId(null);
  };

  const warmRow = () => {
    const n = ws.done.filter(Boolean).length;
    const status = warmComplete ? t('workout.liftDone')
      : ws.skipped || firstStarted ? t('workout.warmupSkipped')
        : n ? t('workout.setsProgress', { done: n, total: warmSets.length })
          : t('workout.setsPlanned', { count: warmSets.length });
    return (
      <LiftRow
        key="warmup"
        name={t('warmup.warmup')}
        status={status}
        weight={warmSets[warmSets.length - 1].weight}
        pips={ws.done.map(d => (d ? 'hit' : 'open'))}
        muted={!warmOpen}
        ariaLabel={`${t('warmup.warmup')}, ${status}`}
        onClick={() => { if (ws.skipped) setWarm({ skipped: false }); setFocusId('warmup'); }}
      />
    );
  };

  const liftRow = (ex, exIdx) => {
    const n = loggedCount(ex), total = ex.setsCompleted.length, complete = n === total;
    const upNext = ex.id === upNextId;
    const skipsWarmup = upNext && onWarmup && !warmComplete;
    const exName = t('exercises.' + ex.id);
    const weight = Array.isArray(ex.setWeights) ? Math.max(...ex.setWeights) : ex.weight;
    const status = skipsWarmup ? t('workout.tapToSkipWarmup')
      : upNext ? t('workout.upNextTapToStart')
        : complete ? t('workout.liftDone')
          : n ? t('workout.setsProgress', { done: n, total })
            : Array.isArray(ex.setWeights) ? t('workout.setsPlanned', { count: total }) : `${total} × ${targetReps(ex, 0)}`;
    return (
      <LiftRow
        key={ex.id}
        name={exName}
        status={status}
        weight={weight}
        upNext={upNext}
        muted={complete && !upNext}
        pips={ex.setsCompleted.map((r, i) => (r === null ? 'open' : r >= targetReps(ex, i) ? 'hit' : 'missed'))}
        ariaLabel={t('workout.liftRowAria', { exercise: exName, weight, done: n, total, status })}
        onClick={() => {
          if (skipsWarmup) { setWarm({ skipped: true }); setFocusId(null); return; }
          setFocusId(ex.id);
        }}
      />
    );
  };

  const openCard = () => {
    if (onWarmup) {
      return (
        <WarmupCard
          key="warmup"
          liftId={first.id}
          sets={warmSets}
          done={ws.done}
          onToggle={toggleWarmSet}
          onOpenGuide={() => setGuideLift(first.id)}
        />
      );
    }
    const exIdx = exercises.findIndex(ex => ex.id === openId);
    const ex = exercises[exIdx];
    if (!ex) return null;
    // Later Standard lifts still need their own few lighter sets -- squats warm you up
    // in general, not for the bench or row -- so their card says what to warm up with
    // until the first work set goes in.
    const warmHint = exIdx > 0 && !Array.isArray(ex.setWeights) && ex.weight > 20 && loggedCount(ex) === 0
      ? t('workout.warmFirst', { prep: warmupSets(ex.weight)[1].weight })
      : null;
    return (
      <ExerciseCard
        key={ex.id}
        ex={ex}
        exIdx={exIdx}
        onToggleSet={handleToggleSet}
        onOpenRepPicker={handleOpenRepPicker}
        onWeightChange={(next) => handleUpdateActiveWeight(exIdx, next)}
        setWeightMin={INITIAL_WEIGHTS[ex.id] ?? 20}
        onSetWeightChange={(setIdx, next) => handleUpdateActiveSetWeight(exIdx, setIdx, next)}
        onOpenGuide={() => setGuideLift(ex.id)}
        warmHint={warmHint}
      />
    );
  };

  const items = [...(warmApplies ? ['warmup'] : []), ...exercises.map(ex => ex.id)];
  const openIdx = items.indexOf(openId);
  const renderItem = (id) => (id === 'warmup' ? warmRow() : liftRow(exercises.find(ex => ex.id === id), exercises.findIndex(ex => ex.id === id)));

  return (
    <div className="space-y-6">
      <div className="flex justify-center mb-2"><h2 className="font-mono text-kicker font-bold uppercase tracking-[0.14em] text-ink/62">{currentWorkout ? t(`workout.type${currentWorkout.type}`) : ''}</h2></div>
      <div className="flex flex-col gap-2">
        {items.slice(0, openIdx).map(renderItem)}
        {openCard()}
        {items.slice(openIdx + 1).map(renderItem)}
      </div>
      <div className="pt-4 flex flex-col items-center">
        <button onClick={finishWorkout} disabled={!allDone} className={`w-full h-[52px] rounded-lg border font-medium text-[15.5px] ${allDone ? 'border-accent text-accent-300 active:scale-[0.98]' : 'border-ink/12 text-ink/30'}`}>{t('workout.finishWorkout')}</button>
        {!allDone && <p className="text-meta text-center mt-3 text-ink/62">{t('workout.completeAllSets')}</p>}
        <button onClick={() => setShowCancelModal(true)} className="mt-8 w-full min-h-[44px] flex items-center justify-center text-card text-ink/62">{t('workout.discardWorkout')}</button>
      </div>
    </div>
  );
};

const TrainScreen = ({
  isWorkoutActive, preset, getCurrentDay, program, weights, mcTop, mcInterval, mcPress, mcWeek, moodLabel,
  expandedBarSetup, setExpandedBarSetup, setWorkoutPicker, updateMcTop, handleUpdateIdleWeight, setGuideLift,
  startWorkout, trainedToday, history, onGoToLog,
  currentWorkout, handleToggleSet, handleOpenRepPicker, handleUpdateActiveWeight, handleUpdateActiveSetWeight,
  finishWorkout, setShowCancelModal, holdSeconds, warmup, setWarmup,
}) => {
  const { t } = useTranslation();
  const [confirmExtra, setConfirmExtra] = useState(false);
  const verdict = getWeekVerdict(history);
  const verdictText = verdict.key === 'complete' ? t('workout.weekVerdict.complete')
    : verdict.key === 'trainedToday' ? t('workout.weekVerdict.trainedToday')
      : verdict.key === 'rest' ? t('workout.weekVerdict.rest')
        : verdict.key === 'train' ? t('workout.weekVerdict.train', { weekday: verdict.weekday })
          : t('workout.weekVerdict.first');
  // "Train" and "week complete" are the two states worth calling out in accent -- one
  // invites action, the other celebrates hitting the goal. "Rest" and "trained today"
  // both mean nothing is due right now, so they share the same muted, moon-lit treatment.
  const VerdictIcon = verdict.key === 'complete' ? CheckCircle : verdict.key === 'rest' ? Moon : verdict.key === 'trainedToday' ? CheckCircle : Barbell;
  const verdictAccent = verdict.key === 'complete' || verdict.key === 'train' || verdict.key === 'first';
  // Three button states, not two. Having already trained today is a hard stop -- one
  // session per calendar day, so the button stays disabled. A rest day or an
  // already-complete week are soft stops: nothing is due, but a fourth session (or one
  // on a rest day) is yours to take, so the button still works and just drops out of
  // accent into "Start anyway".
  const startAnyway = !trainedToday && (verdict.key === 'complete' || verdict.key === 'rest');

  return (
    <div className="space-y-4">
      {!isWorkoutActive ? (
        <div>
          {(() => {
            const prog = getProgram(preset);
            const isMadcow = prog.ramped;
            const day = getCurrentDay(prog.id);
            const programState = { program, weights, mcTop, mcInterval, mcPress };
            const liftIds = prog.liftIds(day, programState);
            const dayExercises = prog.dayExercises(day, programState);
            return (
              <>
                <div className="mb-4">
                  <p className="font-mono text-kicker font-bold uppercase tracking-[0.14em] text-accent-300 mb-1">{isMadcow ? t('workout.madcowKicker', { week: mcWeek }) : t('workout.standardKicker')}</p>
                  <div className="flex items-center gap-[10px]">
                    <h2 className="font-display text-hero font-semibold tracking-[-0.025em] leading-tight">{t(`workout.type${day}`)}</h2>
                    <button
                      onClick={() => setWorkoutPicker(true)}
                      aria-label={t('workout.chooseWorkoutAria')}
                      className="w-[38px] h-[38px] rounded-lg border flex items-center justify-center shrink-0 border-ink/26 text-ink"
                    ><CaretDown size={16} /></button>
                  </div>
                  <p className="text-body mt-1 text-ink/62">
                    {isMadcow
                      ? t('workout.madcowSubtitle', { mood: moodLabel(day), lifts: liftIds.map(id => t('exercises.' + id)).join(' · ') })
                      : liftIds.map(id => t('exercises.' + id)).join(' · ')}
                  </p>
                </div>
                <div className="mb-8">{dayExercises.map((ex, i) => {
                  const liftId = liftIds[i];
                  const exName = t('exercises.' + liftId);
                  const isBarSetupOpen = !!expandedBarSetup[liftId];
                  const topWeight = topWeightOf(ex);
                  return (
                  <div key={liftId} className="py-[15px] rule-fade">
                    <div className={`flex justify-between ${isMadcow ? 'items-start' : 'items-center'}`}>
                      <button
                        onClick={() => setExpandedBarSetup(prev => ({ ...prev, [liftId]: !prev[liftId] }))}
                        aria-expanded={isBarSetupOpen}
                        className="flex flex-col items-start min-h-[44px] text-left flex-1 min-w-0 pr-3"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-[16px] font-medium truncate">{exName}</p>
                          <CaretDown size={12} weight="bold" className={`shrink-0 opacity-35 transition-transform ${isBarSetupOpen ? 'rotate-180' : ''}`} />
                        </div>
                        <p className="text-[12.5px] text-ink/62">
                          {isMadcow ? (day === 'C' ? t('workout.dayCMeta') : t('workout.rampSetsMeta', { sets: ex.sets, from: Math.min(...ex.setWeights), to: topWeight })) : `${ex.sets} × ${ex.reps}`}
                        </p>
                        <PlateStrip weight={topWeight} />
                      </button>
                      <WeightInput
                        value={isMadcow ? mcTop[liftId] : weights[liftId]}
                        increment={ex.increment}
                        min={isMadcow ? (INITIAL_WEIGHTS[liftId] ?? 20) : 20}
                        onChange={(next) => isMadcow ? updateMcTop(liftId, next) : handleUpdateIdleWeight(liftId, next)}
                        label={exName}
                        variant="prominent"
                        topSet={isMadcow}
                        caption={isMadcow ? t('workout.topSetFieldLabel') : undefined}
                      />
                    </div>
                    {isBarSetupOpen && (
                      <div className="mt-3 rounded-[9px] p-3.5 bg-surface/70">
                        <BarSetupDiagram weight={topWeight} />
                        <button
                          onClick={() => setGuideLift(liftId)}
                          aria-label={t('technique.openAria', { exercise: exName })}
                          className="flex items-center gap-1 min-h-9 mt-3 text-[12.5px] font-medium text-accent-300"
                        ><Info size={13} /> {t('technique.open')}</button>
                      </div>
                    )}
                  </div>
                  );
                })}</div>
                <div className="flex justify-between items-baseline px-0.5 pb-3.5">
                  <span className="font-mono text-kicker font-bold uppercase tracking-[0.14em] text-ink/62">{t('workout.plannedLoad')}</span>
                  <span className="font-display font-semibold text-[20px] tabular-nums text-accent-300">{plannedVolume(dayExercises).toLocaleString()} <span className="text-meta text-ink/62">kg</span></span>
                </div>
              </>
            );
          })()}
          <button
            onClick={onGoToLog}
            title={verdictText}
            aria-label={t('workout.weekVerdict.aria', { verdict: verdictText, done: verdict.done })}
            className={`w-full min-h-11 py-2.5 mb-3 flex items-center gap-2 border-y border-ink/9 ${verdictAccent ? 'text-accent-300' : 'text-ink/50'}`}
          >
            <VerdictIcon size={13} weight={verdictAccent ? 'fill' : 'regular'} className="shrink-0" />
            <span className="font-mono text-kicker font-bold uppercase tracking-[0.14em] truncate">{verdictText}</span>
            <WeekPips done={verdict.done} className="ml-auto shrink-0" />
            <CaretRight size={13} className="text-ink/40 shrink-0" />
          </button>
          <button
            onClick={() => startAnyway ? setConfirmExtra(true) : startWorkout()}
            disabled={trainedToday}
            className={`w-full h-[54px] rounded-lg border font-medium text-[16px] flex items-center justify-center gap-2 transition-opacity ${trainedToday ? 'border-accent text-accent opacity-35' : `active:scale-[0.98] ${startAnyway ? 'border-ink/26 text-ink/62' : 'border-accent text-accent'}`}`}
          ><Play size={18} weight="fill" /> {trainedToday ? t('workout.trainedToday') : startAnyway ? t('workout.startAnyway') : t('workout.startWorkout')}</button>
          {trainedToday && <p className="text-meta text-center mt-3 text-ink/50">{t('workout.alreadyTrained')}</p>}
          {confirmExtra && (
            <ExtraSessionModal
              reason={verdict.key}
              onCancel={() => setConfirmExtra(false)}
              onStartAnyway={() => { setConfirmExtra(false); startWorkout(); }}
            />
          )}
        </div>
      ) : (
        <ActiveWorkout
          currentWorkout={currentWorkout} handleToggleSet={handleToggleSet} handleOpenRepPicker={handleOpenRepPicker}
          handleUpdateActiveWeight={handleUpdateActiveWeight} handleUpdateActiveSetWeight={handleUpdateActiveSetWeight}
          setGuideLift={setGuideLift} finishWorkout={finishWorkout} setShowCancelModal={setShowCancelModal}
          holdSeconds={holdSeconds} warmup={warmup} setWarmup={setWarmup}
        />
      )}
    </div>
  );
};

export default TrainScreen;
