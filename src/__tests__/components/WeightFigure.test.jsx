import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import WeightFigure from '../../components/WeightFigure';
import { weightText } from '../helpers/weight';

const number = (container) => container.querySelector('[data-weight-figure] > span:first-child');
const unit = () => screen.getByText('kg');

describe('WeightFigure', () => {
  it('reads as one "60 kg", number and unit joined by a no-break space', () => {
    const { container } = render(<WeightFigure value={60} />);
    expect(screen.getByText(weightText('60 kg'))).toBeInTheDocument();
    expect(container.firstChild.textContent).toBe('60\u00a0kg');
  });

  it('draws a row weight at the row size and the weight in hand at the weight size', () => {
    const { container, rerender } = render(<WeightFigure value={60} />);
    expect(number(container)).toHaveClass('text-row', 'font-display');
    rerender(<WeightFigure value={60} size="weight" />);
    expect(number(container)).toHaveClass('text-weight');
  });

  it('sets tonnage in mono', () => {
    const { container } = render(<WeightFigure value="5,875" mono />);
    expect(number(container)).toHaveClass('font-mono', 'text-row');
  });

  it('always styles the unit the same way, never in the figure\'s colour', () => {
    render(<WeightFigure value={60} size="weight" className="text-accent-300" />);
    expect(unit()).toHaveClass('text-meta', 'font-normal', 'text-ink/62');
  });
});
