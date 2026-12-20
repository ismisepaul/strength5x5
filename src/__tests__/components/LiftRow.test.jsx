import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LiftRow from '../../components/LiftRow';

describe('LiftRow', () => {
  const props = {
    name: 'Bench Press', status: '2 of 5 sets', weight: 45,
    pips: ['hit', 'missed', 'open', 'open', 'open'], ariaLabel: 'Bench Press row',
  };

  it('shows the lift, its status, its weight and one pip per set', () => {
    const { container } = render(<LiftRow {...props} onClick={vi.fn()} />);
    expect(screen.getByText('Bench Press')).toBeInTheDocument();
    expect(screen.getByText('2 of 5 sets')).toBeInTheDocument();
    expect(screen.getByText('45')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-pip]')).toHaveLength(5);
  });

  it('marks a missed set by shape (dashed), not by colour alone', () => {
    const { container } = render(<LiftRow {...props} onClick={vi.fn()} />);
    const missed = container.querySelector('[data-pip="missed"]');
    expect(missed.className).toContain('border-dashed');
    expect(container.querySelector('[data-pip="hit"]').className).not.toContain('border-dashed');
  });

  it('outlines the up-next row in the accent', () => {
    render(<LiftRow {...props} upNext onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Bench Press row' }).className).toContain('border-accent');
  });

  it('opens the lift on tap', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<LiftRow {...props} onClick={onClick} />);
    await user.click(screen.getByRole('button', { name: 'Bench Press row' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
