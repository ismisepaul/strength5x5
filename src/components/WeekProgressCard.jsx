import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown, Minus } from '@phosphor-icons/react';
import { getWeekDayStates, getWeekTonnageComparison, getWeekLiftProjection, getWorkoutStats } from '../utils/chartData';
import WeekPips from './WeekPips';
import WeightFigure from './WeightFigure';

const DAY_BOX = 'flex-1 h-[30px] rounded-lg flex items-center justify-center text-tab font-medium';
// One miss/deload chip, the same size as the Log row's (design-system.md §3).
const CHIP = 'text-meta px-2 py-0.5 rounded-md border border-dashed border-ink/40 text-ink/62 whitespace-nowrap';
const DAY_STATE_CLASS = {
  trained: 'border border-accent bg-accent-900 text-accent-300',
  todayTrain: 'border border-dashed border-accent text-accent-300',
  todayRest: 'border border-dashed border-ink/40 text-ink/62',
  todayComplete: 'border border-dashed border-ink/40 text-ink/62',
  rest: 'border border-ink/10 text-ink/30',
  available: 'border border-dotted border-accent/55 text-ink/62',
};

// The retrospective week surface Log owns per design 6a: a full seven-day strip, each
// Big-5 lift's forward projection for the week, and tonnage banked vs last week. Train
// keeps only the verdict line + <WeekPips> -- this card is where "which days, which
// lifts, how much" actually lives.
const WeekProgressCard = ({ history, liftIds, weights, remainingSessionLiftIds, ramped, increments }) => {
  const { t } = useTranslation();

  const days = getWeekDayStates(history);
  const done = getWorkoutStats(history).thisWeek;
  const weekDone = done >= 3;
  const { thisWeek, delta } = getWeekTonnageComparison(history);
  const lifts = getWeekLiftProjection(history, { liftIds, weights, remainingSessionLiftIds, ramped, increments });

  const dayStateKey = (d) => {
    if (d.trained) return 'trained';
    if (d.isToday) return weekDone ? 'todayComplete' : d.state === 'rest' ? 'todayRest' : 'todayTrain';
    return d.state;
  };
  const dayLabelKey = (d, key) => {
    if (key === 'trained') return 'log.weekCard.day.trained';
    if (key === 'todayTrain') return 'log.weekCard.day.todayTrain';
    if (key === 'todayRest') return 'log.weekCard.day.todayRest';
    if (key === 'todayComplete') return 'log.weekCard.day.todayComplete';
    if (key === 'rest') return 'log.weekCard.day.rest';
    return 'log.weekCard.day.available';
  };

  const TrendIcon = delta > 0 ? ArrowUp : delta < 0 ? ArrowDown : Minus;
  const trendLabel = delta > 0
    ? t('log.weekCard.moreVsLastWeek', { amount: delta.toLocaleString() })
    : delta < 0
      ? t('log.weekCard.lessVsLastWeek', { amount: Math.abs(delta).toLocaleString() })
      : t('log.weekCard.sameAsLastWeek');
  const trendClass = delta > 0 ? 'text-accent-300' : 'text-ink/62';

  return (
    <div className={`p-3.5 rounded-[10px] border bg-surface flex flex-col gap-3.5 ${weekDone ? 'border-accent' : 'border-ink/14'}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-kicker font-bold uppercase tracking-[0.14em] text-accent-300">{t('log.weekCard.thisWeek')}</span>
        <span className="flex items-center gap-1.5">
          <span className="font-display font-semibold text-body">{weekDone ? t('log.weekCard.weekComplete') : t('log.weekCard.toGo', { count: 3 - done })}</span>
          <WeekPips done={done} />
        </span>
      </div>

      <div className="flex gap-[5px]">
        {days.map((d, i) => {
          const key = dayStateKey(d);
          const stateLabel = t(dayLabelKey(d, key));
          return (
            <span
              key={i}
              role="img"
              title={stateLabel}
              aria-label={t('log.weekCard.day.aria', { day: d.fullLabel, state: stateLabel })}
              className={`${DAY_BOX} ${DAY_STATE_CLASS[key]}`}
            >
              {d.label}
            </span>
          );
        })}
      </div>

      <div className="flex flex-col gap-2.5">
        {lifts.map(({ id, progress }) => (
          <div key={id} className="flex items-center justify-between gap-2.5">
            <span className="text-body">{t('exercises.' + id)}</span>
            {progress.status === 'up' && (
              <WeightFigure value={`${progress.from} → ${progress.to}`} className="text-accent-300" />
            )}
            {progress.status === 'deload' && (
              <span className="flex items-center gap-2 shrink-0">
                <span className={CHIP}>{t('log.weekCard.deloadChip')}</span>
                <WeightFigure value={`${progress.from} → ${progress.to}`} className="text-ink/62" />
              </span>
            )}
            {progress.status === 'held' && (
              <span className="flex items-center gap-2 shrink-0">
                <span className={CHIP}>{t('log.miss', { count: 1 })}</span>
                <span className="text-body text-ink/62">{t('log.weekCard.holds', { weight: progress.weight })}</span>
              </span>
            )}
            {(progress.status === 'flat' || progress.status === 'first') && (
              <WeightFigure value={progress.weight} className="text-ink/62" />
            )}
          </div>
        ))}
      </div>

      <div className="flex items-baseline justify-between pt-3 rule-fade-top">
        <span className="font-mono text-kicker font-bold uppercase tracking-[0.14em] text-ink/62">{t('log.weekCard.liftedThisWeek')}</span>
        <span className="flex items-baseline gap-2">
          <WeightFigure value={thisWeek.toLocaleString()} mono />
          <span className={`inline-flex items-center gap-[3px] text-tab ${trendClass}`}>
            <TrendIcon size={11} weight="bold" className="shrink-0" />
            {trendLabel}
          </span>
        </span>
      </div>
    </div>
  );
};

export default WeekProgressCard;
