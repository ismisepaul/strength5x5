import { targetReps } from '../utils';

// Where a live workout stands, for the timer band's progress strip and its label.
// Counts work sets only (warm-up ticks aren't part of the workout). `moved` is the
// weight actually lifted so far (each logged set's weight times the reps it got) and
// `planned` the session's whole target load. `stage` names the moment the band's
// encouragement speaks to, in priority order: 'done', 'lastSet', 'start', 'lastLift',
// 'liftDone' (a lift just finished; `finishedId` names it), 'halfway', else 'going'.
// End-of-workout phrases, gym-floor praise. A clean session (every set at its target)
// gets the big ones; a session with a miss still gets credit for the work, just not a
// claim that every rep landed.
export const FINISH_ALL_HIT = [1, 2, 3, 4, 5].map(n => `workout.cheerAllHit${n}`);
export const FINISH_DONE = [1, 2, 3].map(n => `workout.cheerDone${n}`);

// One phrase per workout, not per render: the pick is keyed to the session's start
// time, so it holds steady through the session (and a reload) and changes next time.
export function pickForSession(pool, startedAt) {
  const seed = Math.abs(Math.floor(Number(startedAt) || 0));
  return pool[seed % pool.length];
}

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

  // Every set hit its target: the only finish that gets the big praise.
  const allHit = left === 0 && segments.every(lift => lift.every(s => s === 'hit'));

  return { total, done, left, segments, stage, moved, planned, finishedId, allHit };
}
