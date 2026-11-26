import {cn} from '@/lib/utils';

/**
 * AETIVA symbol as inline SVG, for places that animate it (the launch sequence).
 * Geometry is the single source for motion; it mirrors public/branding/aetiva-symbol.svg.
 * Solid core, open orbit in two arcs, two nodes of different size.
 */
export const SYMBOL_GEOMETRY = {
  viewBox: '0 0 320 320',
  stroke: 7.5,
  orbit: ['M39 126 A126 126 0 0 1 214 46', 'M261 89 A126 126 0 1 1 39 199'],
  core: {cx: 160, cy: 160, r: 58},
  nodeLarge: {cx: 244, cy: 61, r: 18.5},
  nodeSmall: {cx: 34, cy: 165, r: 11.5}
} as const;

/** `launch`: the orbit draws once, the small node appears, the large node lands last (560 ms brand motion). */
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
