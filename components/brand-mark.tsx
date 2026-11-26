import {cn} from '@/lib/utils';
import {SYMBOL_GEOMETRY} from './brand-geometry';

/** AETIVA Symbol M as inline SVG, for places that animate it (the launch sequence).
 *  Geometry is generated from scripts/brand-geometry.mjs (the single brand source) by scripts/build-brand-assets.mjs.
 *  `launch`: the orbit draws once, the small node appears, the large node lands last (560 ms brand motion). */
export function BrandMark({className, launch = false}: {className?: string; launch?: boolean}) {
  const g = SYMBOL_GEOMETRY;
  return (
    <svg
      className={cn('brand-mark', launch && 'brand-mark-launch', className)}
      viewBox={g.viewBox}
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" strokeWidth={g.stroke}>
        {g.orbit.map(d => (
          <path key={d} className="brand-orbit" d={d} pathLength={1} />
        ))}
      </g>
      <g fill="currentColor">
        <circle className="brand-core" {...g.core} />
        <circle className="brand-node-small" {...g.nodeSmall} />
        <circle className="brand-node-large" {...g.nodeLarge} />
      </g>
    </svg>
  );
}
