import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import BarLoad from '../../components/BarLoad';

const plates = (container) => [...container.querySelectorAll('[data-plate]')];

describe('BarLoad', () => {
  it('draws one side of the bar, heaviest plate first, each plate numbered', () => {
    const { container } = render(<BarLoad weight={85} />);
    expect(plates(container).map(p => p.textContent)).toEqual(['25', '5', '2.5']);
    expect(screen.getByText('Per side')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Bar loaded with 25 + 5 + 2.5 kg per side' })).toBeInTheDocument();
  });

  it('shows the empty bar with no plates and no per-side caption', () => {
    const { container } = render(<BarLoad weight={20} />);
    expect(plates(container)).toHaveLength(0);
    expect(screen.getByRole('img', { name: 'Empty bar' })).toBeInTheDocument();
    expect(screen.queryByText('Per side')).not.toBeInTheDocument();
  });

  it('keeps plates full width up to eight, then narrows them so a heavy bar still fits', () => {
    const { container, rerender } = render(<BarLoad weight={20 + 2 * 25 * 8} />);
    expect(plates(container)).toHaveLength(8);
    expect(plates(container)[0].style.width).toBe('26px');

    rerender(<BarLoad weight={497.5} />);
    const many = plates(container);
    expect(many.length).toBeGreaterThan(8);
    const width = parseInt(many[0].style.width, 10);
    expect(width).toBeLessThan(26);
    expect(width * many.length).toBeLessThanOrEqual(232);
  });
});
