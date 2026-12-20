import React from 'react';

const VARIANT_TEXT = {
  plain: 'text-meta',
  medium: 'text-meta font-medium',
};

// Settings, Stats and the Log's date-range control use a plain meta label; the Program
// tab's day picker uses medium weight. Both are sentence case: uppercase is for kickers
// only (docs/design-system.md, Type scale).
const Segmented = ({ options, value, onChange, variant = 'plain' }) => {
  const mutedClass = 'text-ink/62';
  return (
    <div className="flex rounded-lg border overflow-hidden border-ink/10">
      {options.map((opt, i) => (
        <button
          key={opt.val}
          onClick={() => onChange(opt.val)}
          className={`flex-1 py-3 ${VARIANT_TEXT[variant]} transition-all ${i > 0 ? 'border-l border-ink/10' : ''} ${value === opt.val ? 'bg-accent-900 text-accent-300 shadow-[inset_0_0_0_1px_var(--color-accent)]' : mutedClass}`}
        >{opt.label}</button>
      ))}
    </div>
  );
};

export default Segmented;
