import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { calculatePlates } from '../utils';
import { PLATE_STYLES } from '../plateStyles';

// The app's one plate drawing: one side of the bar read left to right -- shaft stub,
// collar, plates heaviest first, sleeve -- in two sizes (design-system.md §3, "BarLoad").
//
//   full  Plates at half their PLATE_STYLES height, each with its weight printed on it so
//         colour is never the only cue, and a "Per side · 20 kg bar" caption so nobody
//         halves the load. The live workout card and Train's expanded idle row.
//   mini  The same drawing at a sixth, unlabelled and decorative (aria-hidden): the
//         weight it shows is already read out by the WeightInput beside it. Under each
//         lift on Train's idle list. Always reserves its height, so the row doesn't jump
//         as the weight crosses the first-plate threshold.
//
// One side (not both) so a heavy deadlift still fits the card: eight plates sit at full
// width, and past that (over 287.5 kg) the plates narrow rather than overflow.
const FULL_PLATE_WIDTH = 26;
const FULL_WIDTH_PLATES = 8;
// The one size below the type scale: a "1.25" has to fit on a plate narrowed to 18px,
// which only happens past eight plates a side (over 287.5 kg).
const NARROW_PLATE_TEXT = 'text-[9px]';

const MiniBarLoad = ({ plates }) => (
  <div aria-hidden="true" data-size="mini" className="flex items-center h-5 mt-1.5">
    <div className="w-3 h-[2px] bg-ink/30 shrink-0" />
    <div className="w-[2px] h-2 mx-px bg-ink/30 shrink-0" />
    <div className="flex items-center gap-0.5 shrink-0">
      {plates.map((p, i) => {
        const style = PLATE_STYLES[p] ?? PLATE_STYLES[1.25];
        return (
          <div
            key={i}
            data-plate={p}
            style={{ height: `${Math.round(style.height / 6)}px`, backgroundColor: style.bg }}
            className="w-1.5 rounded-[2px]"
          />
        );
      })}
    </div>
    <div className="w-2.5 h-[3px] bg-ink/30 shrink-0" />
  </div>
);

const BarLoad = ({ weight, size = 'full' }) => {
  const { t } = useTranslation();
  const plates = useMemo(() => calculatePlates(weight), [weight]);
  if (size === 'mini') return <MiniBarLoad plates={plates} />;

  const plateWidth = plates.length <= FULL_WIDTH_PLATES
    ? FULL_PLATE_WIDTH
    : Math.max(18, Math.floor(232 / plates.length));
  const label = plates.length
    ? t('warmup.barLoadAria', { plates: plates.join(' + ') })
    : t('warmup.emptyBar');

  return (
    <div data-size="full">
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
                className={`rounded flex items-center justify-center font-semibold tabular-nums tracking-[-0.02em] ${plateWidth < 24 ? NARROW_PLATE_TEXT : 'text-kicker'}`}
              >{p}</div>
            );
          })}
        </div>
        <div aria-hidden="true" className="basis-9 shrink min-w-4 h-2 rounded-r-[3px] bg-ink/30" />
      </div>
      <p aria-hidden="true" className="text-center text-tab mt-0.5 text-ink/62">
        {plates.length ? t('warmup.perSideCaption') : t('warmup.emptyBarCaption')}
      </p>
    </div>
  );
};

export default BarLoad;
