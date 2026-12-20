import { targetReps } from '../utils';

// Where a live workout stands, for the timer band's progress strip and its label.
// Counts work sets only (warm-up ticks aren't part of the workout). `moved` is the
// weight actually lifted so far (each logged set's weight times the reps it got) and
// `planned` the session's whole target load. `stage` names the moment the band's
// encouragement speaks to, in priority order: 'done', 'lastSet', 'start', 'lastLift',
// 'liftDone' (a lift just finished; `finishedId` names it), 'halfway', else 'going'.
export function workoutProgress(exercises = []) {
  const total = exercises.reduce((n, ex) => n + ex.setsCompleted.length, 0);
  const done = exercises.reduce((n, ex) => n + ex.setsCompleted.filter(r => r !== null).length, 0);
  const left = total - done;
  const nextEx = exercises.findIndex(ex => ex.setsCompleted.some(r => r === null));
  const nextSet = nextEx === -1 ? -1 : exercises[nextEx].setsCompleted.findIndex(r => r === null);
  const segments = exercises.map((ex, ei) => ex.setsCompleted.map((r, si) => (
    r === null
      ? (ei === nextEx && si === nextSet ? 'next' : 'open')
      : r >= targetReps(ex, si) ? 'hit' : 'missed'
  )));

  const setWeight = (ex, i) => (Array.isArray(ex.setWeights) ? ex.setWeights[i] : ex.weight);
  const moved = exercises.reduce((kg, ex) => kg + ex.setsCompleted.reduce((sum, r, i) => (
    r === null ? sum : sum + r * setWeight(ex, i)
  ), 0), 0);
  const planned = exercises.reduce((kg, ex) => kg + ex.setsCompleted.reduce((sum, _, i) => (
    sum + targetReps(ex, i) * setWeight(ex, i)
  ), 0), 0);
  // The lift before the next one is finished and the next hasn't started yet.
  const between = nextEx > 0 && exercises[nextEx].setsCompleted.every(r => r === null);
  const finishedId = between ? exercises[nextEx - 1].id : null;

  let stage;
  if (left === 0) stage = 'done';
  else if (left === 1) stage = 'lastSet';
  else if (done === 0) stage = 'start';
  else if (nextEx === exercises.length - 1) stage = 'lastLift';
  else if (between) stage = 'liftDone';
  else if (done * 2 >= total) stage = 'halfway';
  else stage = 'going';

  return { total, done, left, segments, stage, moved, planned, finishedId };
}
