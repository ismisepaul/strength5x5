import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WarmupCard from '../../components/WarmupCard';
import { warmupSets } from '../../utils';

describe('WarmupCard', () => {
  const sets = warmupSets(60);
  const props = { liftId: 'squat', sets, done: [false, false], onToggle: vi.fn(), onOpenGuide: vi.fn() };

  it('warms up from the empty bar to a prep set 60% of the way to the working weight', () => {
    expect(warmupSets(60)).toEqual([{ weight: 20, reps: 5 }, { weight: 45, reps: 3 }]);
    expect(warmupSets(25)).toEqual([{ weight: 20, reps: 5 }, { weight: 22.5, reps: 3 }]);
  });

  it('titles the card for the opening lift and loads the bar for the set in hand', () => {
    render(<WarmupCard {...props} />);
    expect(screen.getByText('Back Squat warm-up')).toBeInTheDocument();
    expect(screen.getByText('Warm-up · set 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Empty bar' })).toBeInTheDocument();
  });

  it('moves to the prep set once the empty bar is ticked', () => {
    render(<WarmupCard {...props} done={[true, false]} />);
    expect(screen.getByText('Warm-up · set 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Bar loaded with 10 + 2.5 kg per side' })).toBeInTheDocument();
  });

  it('ticks sets in order: the prep set is locked until the empty bar is done', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(<WarmupCard {...props} onToggle={onToggle} />);
    expect(screen.getByLabelText('Warm-up set 2, 3 reps at 45 kg')).toBeDisabled();
    await user.click(screen.getByLabelText('Warm-up set 1, 5 reps at 20 kg'));
    expect(onToggle).toHaveBeenCalledWith(0);
  });

  it('keeps its how-to behind the help toggle', async () => {
    const user = userEvent.setup();
    const onOpenGuide = vi.fn();
    render(<WarmupCard {...props} onOpenGuide={onOpenGuide} />);
    expect(screen.queryByText(/Warm-up sets aren't saved/)).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Help: Warm-up'));
    expect(screen.getByText(/Warm-up sets aren't saved/)).toBeInTheDocument();
    await user.click(screen.getByText('How to perform Back Squat'));
    expect(onOpenGuide).toHaveBeenCalled();
  });
});
