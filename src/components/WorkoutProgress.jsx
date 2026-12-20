import React from 'react';
import { useTranslation } from 'react-i18next';
import { FlagCheckered } from '@phosphor-icons/react';
import { workoutProgress } from '../utils/workoutProgress';

// The whole workout at a glance, along the bottom of the rest-timer band: one segment
// per work set, grouped by lift (a group's width follows its set count), ending at a
// finish flag. Segments use LiftRow's pip language -- hit solid accent, missed dashed,
// open hollow -- and the next set to log is outlined in the accent, so where you are
// reads without colour alone. Separate segments (not one continuous fill) keep it
// from reading as a second rest bar under the band's own rest track.
const SEGMENT_CLASS = {
  hit: 'bg-accent border-accent',
  missed: 'bg-neutral-tint border-ink/60 border-dashed',
  open: 'bg-transparent border-ink/32',
  next: 'bg-transparent border-accent',
};

const WorkoutProgress = ({ exercises }) => {
  const { t } = useTranslation();
  const { total, done, left, segments } = workoutProgress(exercises);

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-label={t('workout.progressAria', { done, total })}
      className="flex items-center gap-2"
    >
      {exercises.map((ex, ei) => (
        <div key={ex.id} className="flex gap-[3px] min-w-0" style={{ flex: `${ex.setsCompleted.length} 1 0` }}>
          {segments[ei].map((state, si) => (
            <span key={si} data-segment={state} className={`flex-1 h-2 rounded-[2px] border-[1.5px] ${SEGMENT_CLASS[state]}`} />
          ))}
        </div>
      ))}
      <FlagCheckered aria-hidden="true" size={14} weight={left === 0 ? 'fill' : 'regular'} className={`shrink-0 ${left === 0 ? 'text-accent' : 'text-ink/50'}`} />
    </div>
  );
};

export default WorkoutProgress;
