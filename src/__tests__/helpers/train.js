import { screen, within } from '@testing-library/react';

// The Train screen's start button reads "Start workout" on a train day and "Start
// anyway" on a rest day or an already-complete week (it's disabled and reads "Trained
// today" once the day is logged -- tests about that state match it exactly instead).
// Tests that only need to *begin* a session, or to assert the idle Train screen is
// showing, match either label so a fixture's dates shifting between those states doesn't
// break them.
export const START_BUTTON = /^Start (workout|anyway)$/;

// Starts a workout from the idle Train screen, clearing the "Train anyway?" confirmation
// when the fixture's dates make this an extra session. Most fixtures log their last
// session yesterday, which is exactly the rest-day case that gate covers, so tests that
// are really about what happens *after* the workout starts go through this rather than
// each re-deriving whether a confirmation is due.
// Skips the Standard warm-up card unless `keepWarmup` is set, since most tests are about
// the work sets.
export async function startWorkout(user, { keepWarmup = false } = {}) {
  await user.click(screen.getByText(START_BUTTON));
  const confirm = screen.queryByRole('dialog', { name: 'Train anyway?' });
  if (confirm) await user.click(within(confirm).getByText('Start anyway'));
  if (!keepWarmup) await skipWarmup(user);
}

// Under Standard the live workout opens on a warm-up card; the opening lift's row below
// it reads "Tap to skip warm-up". Tests about the work sets skip it the way a lifter
// would. A no-op when there's no warm-up (Madcow, or already skipped).
export async function skipWarmup(user) {
  const skip = screen.queryByRole('button', { name: /Tap to skip warm-up/ });
  if (skip) await user.click(skip);
}

// Starts a workout and lands on the first lift's set targets, warm-up skipped.
export async function startWorkoutAtFirstLift(user) {
  await startWorkout(user);
}

// Work-set targets currently on screen (only the open lift's), unlogged and logged.
export const setButtons = () => screen.queryAllByRole('button')
  .filter(b => /^Set \d+/.test(b.getAttribute('aria-label') ?? ''));

// The next set to log on the open lift, or null once that lift is done.
export const nextSetButton = () => setButtons()
  .find(b => /^Set \d+$/.test(b.getAttribute('aria-label')) && !b.disabled) ?? null;

// Only one lift is open at a time, and a finished lift stays open through its rest.
// Opens a lift by its row (by its translated name), skipping the hold.
export async function openLift(user, name) {
  const row = screen.getAllByRole('button').find(b => (b.getAttribute('aria-label') ?? '').startsWith(`${name},`));
  if (row) await user.click(row);
}

// Logs every remaining set of the workout at its target, lift by lift, moving on via
// the "Up next" row the way a lifter skipping the rest would.
export async function logAllSets(user) {
  for (let guard = 0; guard < 60; guard++) {
    const next = nextSetButton();
    if (next) { await user.click(next); continue; }
    const upNext = screen.queryByRole('button', { name: /Up next · tap to start/ });
    if (!upNext) return;
    await user.click(upNext);
  }
}
