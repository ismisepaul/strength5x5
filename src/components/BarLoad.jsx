import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { calculatePlates } from '../utils';
import { PLATE_STYLES } from '../plateStyles';

// The always-visible bar on the live workout card: one side of the bar, plates heaviest
// first with their weight printed on them, and a "Per side" caption so nobody halves
// the load. One side (not both) so a heavy deadlift still fits the card: eight plates
// sit at full width, and past that (over 287.5 kg) the plates narrow rather than
// overflow. BarSetupDiagram is the larger version used on the idle Train screen.
const FULL_PLATE_WIDTH = 26;
const FULL_WIDTH_PLATES = 8;

const BarLoad = ({ weight }) => {
  const { t } = useTranslation();
  const plates = useMemo(() => calculatePlates(weight), [weight]);
  const plateWidth = plates.length <= FULL_WIDTH_PLATES
    ? FULL_PLATE_WIDTH
    : Math.max(18, Math.floor(232 / plates.length));
  const label = plates.length
    ? t('warmup.barLoadAria', { plates: plates.join(' + ') })
    : t('warmup.emptyBar');

  return (
    <div>
      <div role="img" aria-label={label} className="flex items-center justify-center h-[60px]">
        <div aria-hidden="true" className="basis-12 shrink min-w-4 h-[5px] bg-ink/30" />
        <div aria-hidden="true" className="w-1.5 h-[22px] mx-[3px] rounded-[2px] bg-ink/30 shrink-0" />
        <div className="flex items-center gap-0.5 shrink-0">
          {plates.map((p, i) => {
            const style = PLATE_STYLES[p] ?? PLATE_STYLES[1.25];
            return (
              <div
                key={i}
                aria-hidden="true"
                data-plate={p}
                style={{ width: plateWidth, height: Math.round(style.height / 2), backgroundColor: style.bg, color: style.text }}
                className={`rounded flex items-center justify-center font-semibold tabular-nums tracking-[-0.02em] ${plateWidth < 24 ? 'text-[9px]' : 'text-[10.5px]'}`}
              >{p}</div>
            );
          })}
        </div>
        <div aria-hidden="true" className="basis-9 shrink min-w-4 h-2 rounded-r-[3px] bg-ink/30" />
      </div>
      <p aria-hidden="true" className="text-center text-tab mt-0.5 text-ink/62">
        {plates.length ? t('warmup.perSide') : t('warmup.emptyBar')}
      </p>
    </div>
  );
};

export default BarLoad;
