import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TrainScreen from '../../screens/TrainScreen';
import { getMonStart } from '../../utils/chartData';

// A date within the current Mon-Sun week (regardless of which weekday the suite
// actually runs on), so getWeekVerdict/getWorkoutStats bucket it alongside `now`.
const dayInThisWeek = (offset) => {
  const d = getMonStart(new Date());
  d.setDate(d.getDate() + offset);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
};

const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
};

const baseProps = {
  isWorkoutActive: false, preset: 'standard', getCurrentDay: () => 'A',
  program: {}, weights: { squat: 50, bench: 40, row: 45, press: 30, deadlift: 60 },
  mcTop: {}, mcInterval: 12.5, mcPress: 'press', mcWeek: 1, moodLabel: () => null,
  expandedBarSetup: {}, setExpandedBarSetup: vi.fn(), setWorkoutPicker: vi.fn(),
  updateMcTop: vi.fn(), handleUpdateIdleWeight: vi.fn(), setGuideLift: vi.fn(),
  startWorkout: vi.fn(), trainedToday: false, history: [], onGoToLog: vi.fn(),
  currentWorkout: null, handleToggleSet: vi.fn(), handleOpenRepPicker: vi.fn(),
  handleUpdateActiveWeight: vi.fn(), handleUpdateActiveSetWeight: vi.fn(),
  finishWorkout: vi.fn(), setShowCancelModal: vi.fn(),
};

describe('TrainScreen week verdict line', () => {
  it('shows a plain invitation with no history, and routes to Log on tap', async () => {
    const user = userEvent.setup();
    const onGoToLog = vi.fn();
    render(<TrainScreen {...baseProps} onGoToLog={onGoToLog} />);

    const verdict = screen.getByText('Train day');
    expect(verdict).toBeInTheDocument();
    await user.click(verdict.closest('button'));
    expect(onGoToLog).toHaveBeenCalled();
  });

  it('shows "Start workout" (not "Start anyway") when the week is untouched', () => {
    render(<TrainScreen {...baseProps} />);
    expect(screen.getByText('Start workout')).toBeInTheDocument();
    expect(screen.queryByText('Start anyway')).not.toBeInTheDocument();
  });

  it('disables the button entirely once today is already logged -- one session a day', () => {
    const history = [{ date: new Date().toISOString() }];
    render(<TrainScreen {...baseProps} trainedToday history={history} />);
    const btn = screen.getByText('Trained today').closest('button');
    expect(btn).toBeDisabled();
    expect(screen.getByText('Already trained today. Rest until next session.')).toBeInTheDocument();
    expect(screen.queryByText('Start anyway')).not.toBeInTheDocument();
  });

  it('keeps the button disabled on a complete week when today is also already logged', () => {
    const history = [dayInThisWeek(0), dayInThisWeek(1), new Date().toISOString()].map(date => ({ date }));
    render(<TrainScreen {...baseProps} trainedToday history={history} />);
    expect(screen.getByText('Trained today').closest('button')).toBeDisabled();
  });

  it('offers "Start anyway" on a rest day -- trained yesterday, nothing logged today', () => {
    render(<TrainScreen {...baseProps} history={[{ date: yesterday() }]} />);
    expect(screen.getByText('Rest day · you trained yesterday')).toBeInTheDocument();
    const btn = screen.getByText('Start anyway').closest('button');
    expect(btn).not.toBeDisabled();
    expect(screen.queryByText('Start workout')).not.toBeInTheDocument();
  });

  it('offers "Start anyway" once the week\'s 3-session goal is met, even without training today', () => {
    const history = [dayInThisWeek(0), dayInThisWeek(1), dayInThisWeek(2)].map(date => ({ date }));
    render(<TrainScreen {...baseProps} history={history} />);
    expect(screen.getByText('Week complete')).toBeInTheDocument();
    const btn = screen.getByText('Start anyway').closest('button');
    expect(btn).not.toBeDisabled();
  });
});

describe('TrainScreen extra-session confirmation', () => {
  const confirmDialog = () => screen.getByRole('dialog', { name: 'Train anyway?' });

  it('starts immediately on a train day, with no confirmation in the way', async () => {
    const user = userEvent.setup();
    const startWorkout = vi.fn();
    render(<TrainScreen {...baseProps} startWorkout={startWorkout} />);

    await user.click(screen.getByText('Start workout'));
    expect(startWorkout).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks first on a rest day, and gives the rest-day reason', async () => {
    const user = userEvent.setup();
    const startWorkout = vi.fn();
    render(<TrainScreen {...baseProps} history={[{ date: yesterday() }]} startWorkout={startWorkout} />);

    await user.click(screen.getByText('Start anyway'));
    expect(startWorkout).not.toHaveBeenCalled();
    expect(within(confirmDialog()).getByText(/You trained yesterday/)).toBeInTheDocument();
  });

  it('gives the week-complete reason instead when the week is already banked', async () => {
    const user = userEvent.setup();
    const history = [dayInThisWeek(0), dayInThisWeek(1), dayInThisWeek(2)].map(date => ({ date }));
    render(<TrainScreen {...baseProps} history={history} />);

    await user.click(screen.getByText('Start anyway'));
    expect(within(confirmDialog()).getByText(/already banked three sessions/)).toBeInTheDocument();
  });

  it('backs out without starting when the lifter takes the rest', async () => {
    const user = userEvent.setup();
    const startWorkout = vi.fn();
    render(<TrainScreen {...baseProps} history={[{ date: yesterday() }]} startWorkout={startWorkout} />);

    await user.click(screen.getByText('Start anyway'));
    await user.click(within(confirmDialog()).getByText('Rest instead'));

    expect(startWorkout).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('starts the session once confirmed', async () => {
    const user = userEvent.setup();
    const startWorkout = vi.fn();
    render(<TrainScreen {...baseProps} history={[{ date: yesterday() }]} startWorkout={startWorkout} />);

    await user.click(screen.getByText('Start anyway'));
    await user.click(within(confirmDialog()).getByText('Start anyway'));

    expect(startWorkout).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('TrainScreen live workout, one lift at a time', () => {
  const lift = (id, weight, setsCompleted, setTimes) => ({
    id, weight, increment: 2.5, sets: setsCompleted.length, reps: 5,
    setsCompleted, setTimes: setTimes ?? setsCompleted.map(() => null),
  });
  const workout = (exercises, startedAt = 1000) => ({ type: 'A', startedAt, exercises });
  const fresh = () => workout([
    lift('squat', 60, [null, null, null, null, null]),
    lift('bench', 45, [null, null, null, null, null]),
    lift('row', 50, [null, null, null, null, null]),
  ]);
  const activeProps = (over = {}) => ({
    ...baseProps, isWorkoutActive: true, currentWorkout: fresh(), holdSeconds: 90,
    warmup: { key: null, done: [], skipped: false }, setWarmup: vi.fn(), ...over,
  });
  const openHeading = () => screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);

  it('opens on the warm-up for the first lift, with that lift\'s row offering to skip it', () => {
    render(<TrainScreen {...activeProps()} />);
    expect(openHeading()).toEqual(['Back Squat warm-up']);
    expect(screen.getByRole('button', { name: /Back Squat.*Tap to skip warm-up/ })).toBeInTheDocument();
  });

  it('skipping the warm-up records it for this session only', async () => {
    const user = userEvent.setup();
    const setWarmup = vi.fn();
    render(<TrainScreen {...activeProps({ setWarmup })} />);
    await user.click(screen.getByRole('button', { name: /Tap to skip warm-up/ }));
    expect(setWarmup).toHaveBeenCalledWith(expect.objectContaining({ key: 1000, skipped: true }));
  });

  it('opens the first lift once the warm-up is skipped, with the others folded to rows', () => {
    render(<TrainScreen {...activeProps({ warmup: { key: 1000, done: [false, false], skipped: true } })} />);
    expect(openHeading()).toEqual(['Back Squat']);
    expect(screen.getByRole('button', { name: /^Bench Press, 45 kg/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Barbell Row, 50 kg/ })).toBeInTheDocument();
  });

  it('ignores warm-up ticks left over from an earlier session', () => {
    render(<TrainScreen {...activeProps({ warmup: { key: 999, done: [true, true], skipped: true } })} />);
    expect(openHeading()).toEqual(['Back Squat warm-up']);
  });

  it('has no warm-up card under Madcow, whose ramp already climbs from light', () => {
    const ramped = { ...lift('squat', 80, [null, null, null]), setWeights: [50, 65, 80], setReps: [5, 5, 5] };
    render(<TrainScreen {...activeProps({ currentWorkout: workout([ramped]) })} />);
    expect(openHeading()).toEqual(['Back Squat']);
    expect(screen.queryByText(/warm-up/i)).not.toBeInTheDocument();
  });

  it('opens a different lift when its row is tapped', async () => {
    const user = userEvent.setup();
    render(<TrainScreen {...activeProps({ warmup: { key: 1000, done: [false, false], skipped: true } })} />);
    await user.click(screen.getByRole('button', { name: /^Barbell Row, 50 kg/ }));
    expect(openHeading()).toEqual(['Barbell Row']);
  });

  it('tells a later lift to warm up first until its first set is in', () => {
    const cw = workout([
      lift('squat', 60, [5, 5, 5, 5, 5], [1, 2, 3, 4, 5]),
      lift('bench', 45, [null, null, null, null, null]),
    ]);
    render(<TrainScreen {...activeProps({ currentWorkout: cw })} />);
    expect(openHeading()).toEqual(['Bench Press']);
    expect(screen.getByText('Warm up first: 20 kg × 5, 35 kg × 3')).toBeInTheDocument();
  });

  describe('after a lift\'s last set', () => {
    const justFinished = (at) => workout([
      lift('squat', 60, [5, 5, 5, 5, 5], [at - 4, at - 3, at - 2, at - 1, at]),
      lift('bench', 45, [null, null, null, null, null]),
    ]);

    it('keeps the finished lift open through its rest so the last set can still be corrected', () => {
      render(<TrainScreen {...activeProps({ currentWorkout: justFinished(Date.now()) })} />);
      expect(openHeading()).toEqual(['Back Squat']);
      expect(screen.getByText('All 5 sets logged')).toBeInTheDocument();
      expect(screen.getByLabelText('Set 5, 5 reps')).not.toBeDisabled();
      expect(screen.getByRole('button', { name: /^Bench Press.*Up next · tap to start/ })).toBeInTheDocument();
    });

    it('moves on early when the up-next row is tapped', async () => {
      const user = userEvent.setup();
      render(<TrainScreen {...activeProps({ currentWorkout: justFinished(Date.now()) })} />);
      await user.click(screen.getByRole('button', { name: /Up next · tap to start/ }));
      expect(openHeading()).toEqual(['Bench Press']);
    });

    it('brings the next lift up by itself once the rest is over', () => {
      vi.useFakeTimers();
      try {
        render(<TrainScreen {...activeProps({ currentWorkout: justFinished(Date.now()), holdSeconds: 60 })} />);
        expect(openHeading()).toEqual(['Back Squat']);
        act(() => { vi.advanceTimersByTime(61_000); });
        expect(openHeading()).toEqual(['Bench Press']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the lift you are correcting open when a set is cleared, not the one before it', () => {
      // Tapping through quickly: squat and bench both finish inside one rest, so squat is
      // still in its hold when bench's last set is tapped down past 0 to unlogged.
      const now = Date.now();
      const both = (benchLast, benchStamp) => workout([
        lift('squat', 60, [5, 5, 5, 5, 5], [now - 9, now - 8, now - 7, now - 6, now - 5]),
        lift('bench', 45, [5, 5, 5, 5, benchLast], [now - 4, now - 3, now - 2, now - 1, benchStamp]),
        lift('row', 50, [null, null, null, null, null]),
      ]);
      const { rerender } = render(<TrainScreen {...activeProps({ currentWorkout: both(5, now) })} />);
      expect(openHeading()).toEqual(['Bench Press']);

      rerender(<TrainScreen {...activeProps({ currentWorkout: both(0, now) })} />);
      expect(openHeading()).toEqual(['Bench Press']);

      rerender(<TrainScreen {...activeProps({ currentWorkout: both(null, null) })} />);
      expect(openHeading()).toEqual(['Bench Press']);
      expect(screen.getByText('Now · set 5 of 5')).toBeInTheDocument();

      // Logging it again finishes bench afresh: it holds for its own rest, as any lift does.
      rerender(<TrainScreen {...activeProps({ currentWorkout: both(5, Date.now()) })} />);
      expect(openHeading()).toEqual(['Bench Press']);
      expect(screen.getByRole('button', { name: /^Barbell Row.*Up next · tap to start/ })).toBeInTheDocument();
    });

    it('goes straight to the next lift when the last set went in longer ago than the rest', () => {
      render(<TrainScreen {...activeProps({ currentWorkout: justFinished(Date.now() - 120_000) })} />);
      expect(openHeading()).toEqual(['Bench Press']);
    });
  });
});
