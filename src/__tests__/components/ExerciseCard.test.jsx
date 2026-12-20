import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExerciseCard from '../../components/ExerciseCard';

describe('ExerciseCard', () => {
  const baseEx = {
    id: 'squat',
    name: 'Back Squat',
    weight: 60,
    sets: 5,
    reps: 5,
    increment: 2.5,
    setsCompleted: [null, null, null, null, null],
  };

  const defaultProps = {
    ex: baseEx,
    exIdx: 0,
    onToggleSet: vi.fn(),
    onWeightChange: vi.fn(),
  };

  it('renders exercise name and weight, always typeable', () => {
    render(<ExerciseCard {...defaultProps} />);
    expect(screen.getByText('Back Squat')).toBeInTheDocument();
    expect(screen.getByDisplayValue('60')).toBeInTheDocument();
    expect(screen.getByLabelText('Increase Back Squat weight')).toBeInTheDocument();
    expect(screen.getByLabelText('Decrease Back Squat weight')).toBeInTheDocument();
  });

  it('commits a typed weight on blur, snapped to the increment', async () => {
    const onWeightChange = vi.fn();
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} onWeightChange={onWeightChange} />);
    const input = screen.getByDisplayValue('60');
    await user.clear(input);
    await user.type(input, '63');
    await user.tab();
    expect(onWeightChange).toHaveBeenCalledWith(62.5);
  });

  it('commits a typed weight on Enter', async () => {
    const onWeightChange = vi.fn();
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} onWeightChange={onWeightChange} />);
    const input = screen.getByDisplayValue('60');
    await user.clear(input);
    await user.type(input, '65{Enter}');
    expect(onWeightChange).toHaveBeenCalledWith(65);
  });

  it('reverts a typed weight on Escape without committing', async () => {
    const onWeightChange = vi.fn();
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} onWeightChange={onWeightChange} />);
    const input = screen.getByDisplayValue('60');
    await user.clear(input);
    await user.type(input, '65{Escape}');
    expect(onWeightChange).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('60')).toBeInTheDocument();
  });

  it('renders 5 set buttons, each showing the goal rep count while unlogged', () => {
    render(<ExerciseCard {...defaultProps} />);
    for (let i = 1; i <= 5; i++) {
      expect(screen.getByLabelText(`Set ${i}`)).toBeInTheDocument();
    }
    expect(screen.getAllByText('5')).toHaveLength(5);
  });

  it('calls onToggleSet when a set button is clicked', async () => {
    const onToggleSet = vi.fn();
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} onToggleSet={onToggleSet} />);
    await user.click(screen.getByLabelText('Set 1'));
    expect(onToggleSet).toHaveBeenCalledWith(0, 0);
  });

  it('calls onWeightChange with the weight plus increment when + is tapped', async () => {
    const onWeightChange = vi.fn();
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} onWeightChange={onWeightChange} />);
    await user.click(screen.getByLabelText('Increase Back Squat weight'));
    expect(onWeightChange).toHaveBeenCalledWith(62.5);
  });

  it('calls onWeightChange with the weight minus increment when - is tapped', async () => {
    const onWeightChange = vi.fn();
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} onWeightChange={onWeightChange} />);
    await user.click(screen.getByLabelText('Decrease Back Squat weight'));
    expect(onWeightChange).toHaveBeenCalledWith(57.5);
  });

  it('always shows the loaded bar: one side, plates numbered, labelled per side', () => {
    render(<ExerciseCard {...defaultProps} />);
    expect(screen.getByRole('img', { name: 'Bar loaded with 20 kg per side' })).toBeInTheDocument();
    expect(screen.getByText('Per side · 20 kg bar')).toBeInTheDocument();
  });

  it('labels an unloaded bar as the empty bar', () => {
    render(<ExerciseCard {...defaultProps} ex={{ ...baseEx, weight: 20 }} />);
    expect(screen.getByRole('img', { name: 'Empty bar' })).toBeInTheDocument();
    expect(screen.queryByText('Per side')).not.toBeInTheDocument();
  });

  it('has no warm-up, ramp or bar-setup disclosures any more', () => {
    render(<ExerciseCard {...defaultProps} />);
    expect(screen.queryByText('Warm-up')).not.toBeInTheDocument();
    expect(screen.queryByText('Bar setup')).not.toBeInTheDocument();
  });

  it('heads the card with the set in progress, then with every set logged', () => {
    const { rerender } = render(<ExerciseCard {...defaultProps} ex={{ ...baseEx, setsCompleted: [5, null, null, null, null] }} />);
    expect(screen.getByText('Now · set 2 of 5')).toBeInTheDocument();
    rerender(<ExerciseCard {...defaultProps} ex={{ ...baseEx, setsCompleted: [5, 5, 5, 5, 5] }} />);
    expect(screen.getByText('All 5 sets logged')).toBeInTheDocument();
  });

  it('shows a later lift\'s warm-up note when given one', () => {
    render(<ExerciseCard {...defaultProps} warmHint="Warm up first: 20 kg × 5, 32.5 kg × 3" />);
    expect(screen.getByText('Warm up first: 20 kg × 5, 32.5 kg × 3')).toBeInTheDocument();
  });

  describe('ramped (Madcow) exercise', () => {
    const rampedEx = {
      id: 'squat',
      name: 'Back Squat',
      sets: 3,
      setWeights: [35, 45, 55],
      setReps: [5, 5, 5],
      increment: 2.5,
      weight: 55,
      setsCompleted: [null, null, null],
    };
    const rampedProps = { ...defaultProps, ex: rampedEx, setWeightMin: 20, onSetWeightChange: vi.fn() };

    it('loads the bar for the set in progress, not the top set', () => {
      render(<ExerciseCard {...rampedProps} />);
      expect(screen.getByRole('img', { name: 'Bar loaded with 5 + 2.5 kg per side' })).toBeInTheDocument();
    });

    it('moves the bar to the next set once the current one is logged', () => {
      const { rerender } = render(<ExerciseCard {...rampedProps} />);
      const afterSet1 = { ...rampedEx, setsCompleted: [5, null, null] };
      rerender(<ExerciseCard {...rampedProps} ex={afterSet1} />);
      expect(screen.getByRole('img', { name: 'Bar loaded with 10 + 2.5 kg per side' })).toBeInTheDocument();
    });
  });

  it('renders exactly 1 set target for a single-set exercise and no placeholder slots', () => {
    const deadliftEx = { ...baseEx, id: 'deadlift', name: 'Deadlift', sets: 1, setsCompleted: [null] };
    render(<ExerciseCard {...defaultProps} ex={deadliftEx} />);
    const setButtons = screen.getAllByRole('button').filter(btn => (btn.getAttribute('aria-label') || '').startsWith('Set '));
    expect(setButtons).toHaveLength(1);
    expect(setButtons[0].querySelector('svg')).not.toBeInTheDocument();
  });

  it('sizes a single set target to the same fixed column as a 5-set exercise, not full width', () => {
    const deadliftEx = { ...baseEx, id: 'deadlift', name: 'Deadlift', sets: 1, setsCompleted: [null] };
    const fiveSetEx = { ...baseEx };
    const { unmount } = render(<ExerciseCard {...defaultProps} ex={deadliftEx} />);
    const deadliftWidth = screen.getByLabelText('Set 1').parentElement.style.width;
    unmount();
    render(<ExerciseCard {...defaultProps} ex={fiveSetEx} />);
    const squatWidth = screen.getAllByLabelText(/^Set 1/)[0].parentElement.style.width;
    // A set target is a fixed-size unit across the app -- a 1-set exercise's block
    // must not stretch to fill the row, it should match every other exercise's column.
    expect(deadliftWidth).toBe(squatWidth);
  });

  it('sizes set-target columns from the fixed 5-slot max, not the exercise\'s actual set count', () => {
    const threeSetEx = { ...baseEx, setsCompleted: [null, null, null] };
    render(<ExerciseCard {...defaultProps} ex={threeSetEx} />);
    const setButton = screen.getByLabelText('Set 1');
    // jsdom normalizes `(100% - 32px) / 5` to `0.2 * (100% - 32px)` -- same value, different serialization.
    expect(setButton.parentElement.style.width).toBe('calc(0.2 * (100% - 32px))');
  });

  it('shows a missed-set badge and "holds next session" note when a set is under target', () => {
    const missedEx = { ...baseEx, setsCompleted: [5, 3, null, null, null] };
    render(<ExerciseCard {...defaultProps} ex={missedEx} />);
    const missedSet = screen.getByLabelText('Set 2, 3 reps');
    expect(missedSet.querySelector('svg')).toBeTruthy();
    expect(screen.getByText(/keep weight at .* next session/)).toBeInTheDocument();
  });

  it('gives a missed set a dashed border, regardless of how many reps short', () => {
    const missedEx = { ...baseEx, setsCompleted: [5, 3, null, null, null] };
    render(<ExerciseCard {...defaultProps} ex={missedEx} />);
    const missedSet = screen.getByLabelText('Set 2, 3 reps');
    expect(missedSet.className).toContain('border-2');
    expect(missedSet.className).toContain('border-dashed');
    expect(missedSet.className).toContain('bg-neutral-tint');
  });

  it('gives a fully missed (0-rep) set the same dashed treatment', () => {
    const missedEx = { ...baseEx, setsCompleted: [0, null, null, null, null] };
    render(<ExerciseCard {...defaultProps} ex={missedEx} />);
    const missedSet = screen.getByLabelText('Set 1, 0 reps');
    expect(missedSet.className).toContain('border-dashed');
  });

  it('renders set targets as wide rounded rectangles, not circles', () => {
    render(<ExerciseCard {...defaultProps} />);
    const setButton = screen.getByLabelText('Set 1');
    expect(setButton.className).toContain('aspect-[1.35]');
    expect(setButton.className).toContain('rounded-[10px]');
    expect(setButton.className).not.toContain('rounded-full');
  });

  it('keeps the how-to behind the help toggle, closed until asked for', async () => {
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} />);
    expect(screen.queryByText(/Long-press to set exact count/)).not.toBeInTheDocument();
    const help = screen.getByLabelText('Help: Back Squat');
    expect(help).toHaveAttribute('aria-expanded', 'false');
    await user.click(help);
    expect(help).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Tap to log 5 reps. Long-press to set exact count.')).toBeInTheDocument();
    await user.click(help);
    expect(screen.queryByText(/Long-press to set exact count/)).not.toBeInTheDocument();
  });

  it('closes the help once the set it was opened on is logged', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ExerciseCard {...defaultProps} />);
    await user.click(screen.getByLabelText('Help: Back Squat'));
    expect(screen.getByText(/Long-press to set exact count/)).toBeInTheDocument();
    rerender(<ExerciseCard {...defaultProps} ex={{ ...baseEx, setsCompleted: [5, null, null, null, null] }} />);
    expect(screen.queryByText(/Long-press to set exact count/)).not.toBeInTheDocument();
  });

  it('long-pressing a set opens the rep picker via onOpenRepPicker', async () => {
    vi.useFakeTimers();
    const onOpenRepPicker = vi.fn();
    render(<ExerciseCard {...defaultProps} onOpenRepPicker={onOpenRepPicker} />);
    const firstSet = screen.getByLabelText('Set 1');
    firstSet.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(onOpenRepPicker).toHaveBeenCalledWith(0, 0);
    vi.useRealTimers();
  });

  it('long-pressing a set with a mouse also opens the rep picker', async () => {
    vi.useFakeTimers();
    const onOpenRepPicker = vi.fn();
    render(<ExerciseCard {...defaultProps} onOpenRepPicker={onOpenRepPicker} />);
    const firstSet = screen.getByLabelText('Set 1');
    firstSet.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
    vi.advanceTimersByTime(500);
    expect(onOpenRepPicker).toHaveBeenCalledWith(0, 0);
    vi.useRealTimers();
  });

  it('locks unlogged sets after the next one, so set 3 cannot be logged before set 2', async () => {
    const onToggleSet = vi.fn();
    const user = userEvent.setup();
    const ex = { ...baseEx, setsCompleted: [5, null, null, null, null] };
    render(<ExerciseCard {...defaultProps} ex={ex} onToggleSet={onToggleSet} />);
    expect(screen.getByLabelText('Set 2')).toBeEnabled();
    for (const n of [3, 4, 5]) expect(screen.getByLabelText(`Set ${n}`)).toBeDisabled();
    await user.click(screen.getByLabelText('Set 3'));
    expect(onToggleSet).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText('Set 2'));
    expect(onToggleSet).toHaveBeenCalledWith(0, 1);
  });

  it('keeps already-logged sets editable while later sets are locked', async () => {
    const onToggleSet = vi.fn();
    const user = userEvent.setup();
    const ex = { ...baseEx, setsCompleted: [5, 4, null, null, null] };
    render(<ExerciseCard {...defaultProps} ex={ex} onToggleSet={onToggleSet} />);
    await user.click(screen.getByLabelText('Set 1, 5 reps'));
    expect(onToggleSet).toHaveBeenCalledWith(0, 0);
  });

  it('does not open the rep picker on a long-press of a locked set', () => {
    vi.useFakeTimers();
    const onOpenRepPicker = vi.fn();
    render(<ExerciseCard {...defaultProps} onOpenRepPicker={onOpenRepPicker} />);
    screen.getByLabelText('Set 3').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(onOpenRepPicker).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('suppresses the context menu on set buttons', () => {
    render(<ExerciseCard {...defaultProps} />);
    const firstSet = screen.getByLabelText('Set 1');
    const event = new Event('contextmenu', { bubbles: true, cancelable: true });
    firstSet.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('shows the customized rep target, not the set number, on unlogged sets', () => {
    const customEx = { ...baseEx, reps: 8, setsCompleted: [null, null, null, null, null] };
    render(<ExerciseCard {...defaultProps} ex={customEx} />);
    expect(screen.getAllByText('8')).toHaveLength(5);
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('displays completed reps count for done sets', () => {
    const completedEx = { ...baseEx, setsCompleted: [5, 5, 3, null, null] };
    render(<ExerciseCard {...defaultProps} ex={completedEx} />);
    const fives = screen.getAllByText('5');
    expect(fives.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('calls onOpenGuide from the technique link inside the help', async () => {
    const onOpenGuide = vi.fn();
    const user = userEvent.setup();
    render(<ExerciseCard {...defaultProps} onOpenGuide={onOpenGuide} />);
    await user.click(screen.getByLabelText('Help: Back Squat'));
    await user.click(screen.getByText('How to perform Back Squat'));
    expect(onOpenGuide).toHaveBeenCalledTimes(1);
  });
});
