import React from 'react';

// How a weight is drawn on its own, outside a sentence -- one of the numeral scale's
// read-only sizes (design-system.md §2, "Numeral scale"):
//   weight  40px, the weight in hand on the live card, or a read-only screen's one
//           headline figure (Stats' Big-3 total)
//   row     17px, a weight read in a row or a summary line
// The editable size (26px) belongs to WeightInput. Colour is the caller's: accent only
// for a weight you are lifting or editing (or a trend going up), ink otherwise. The
// unit is always the same muted 13px Inter "kg", joined by a no-break space.
const SIZES = {
  weight: 'text-weight leading-none',
  row: 'text-row',
};

export const KgUnit = () => (
  <span className="font-sans text-meta font-normal text-ink/62">kg</span>
);

const WeightFigure = ({ value, size = 'row', mono = false, className = '' }) => (
  <span data-weight-figure className={`whitespace-nowrap ${className}`}>
    <span className={`${mono ? 'font-mono font-bold' : 'font-display font-semibold'} tabular-nums ${SIZES[size]}`}>{value}</span>
    {'\u00a0'}<KgUnit />
  </span>
);

export default WeightFigure;
