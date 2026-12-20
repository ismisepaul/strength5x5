import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import BarLoad from '../../components/BarLoad';

const plates = (container) => [...container.querySelectorAll('[data-plate]')];

describe('BarLoad', () => {
  it('draws one side of the bar, heaviest plate first, each plate numbered', () => {
    const { container } = render(<BarLoad weight={85} />);
    expect(plates(container).map(p => p.textContent)).toEqual(['25', '5', '2.5']);
    expect(screen.getByText('Per side · 20 kg bar')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Bar loaded with 25 + 5 + 2.5 kg per side' })).toBeInTheDocument();
  });

  it('shows the empty bar with no plates and no per-side caption', () => {
    const { container } = render(<BarLoad weight={20} />);
    expect(plates(container)).toHaveLength(0);
    expect(screen.getByRole('img', { name: 'Empty bar' })).toBeInTheDocument();
    expect(screen.getByText('Empty bar · 20 kg')).toBeInTheDocument();
    expect(screen.queryByText('Per side · 20 kg bar')).not.toBeInTheDocument();
  });

  it('draws each plate at half its standard height, with its scoped colour', () => {
    const { container } = render(<BarLoad weight={70} />);
    expect(plates(container)[0]).toHaveStyle({ height: '59px', backgroundColor: '#a8403e', color: '#e9e9ed' });
  });

  describe('mini', () => {
    it('draws the same plates at a sixth, unlabelled, heaviest first', () => {
      const { container } = render(<BarLoad weight={100} size="mini" />);
      const minis = plates(container);
      expect(minis.map(p => p.dataset.plate)).toEqual(['25', '15']);
      expect(minis.map(p => p.textContent)).toEqual(['', '']);
      expect(minis[0]).toHaveStyle({ height: '20px', backgroundColor: '#a8403e' });
    });

    it('is decorative, with no caption, and keeps its height on an empty bar', () => {
      const { container } = render(<BarLoad weight={20} size="mini" />);
      expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
      expect(container.firstChild.className).toContain('h-5');
      expect(plates(container)).toHaveLength(0);
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(screen.queryByText('Empty bar · 20 kg')).not.toBeInTheDocument();
    });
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
