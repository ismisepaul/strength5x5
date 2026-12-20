// A <WeightFigure> splits its number and its unit into separate elements (the unit is
// styled apart), so getByText('60 kg') can't see it as one string. This matcher finds a
// figure by its whole visible text, with the no-break space read as a plain one.
export const weightText = (text) => (_, el) =>
  el?.hasAttribute?.('data-weight-figure') && el.textContent.replace(/\s+/g, ' ') === text;
