/**
 * ASTRA's star glyph in SVG, matching the 3D stars: a soft halo, a bright
 * core and alternating long/short tapering rays. Decorative.
 * (No gradients or ids, so any number can share a page.)
 */
export default function RayStarGlyph({ rays = 8, className, style }: { rays?: 4 | 6 | 8; className?: string; style?: React.CSSProperties }) {
  const spikes = Array.from({ length: rays }, (_, i) => {
    const long = i % 2 === 0;
    const len = long ? 48 : 27;
    const w = long ? 2.4 : 1.8;
    const a = (i / rays) * 360;
    return <path key={i} d={`M ${-w} 0 L 0 ${-len} L ${w} 0 Z`} transform={`rotate(${a})`} />;
  });
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={className} style={style}>
      <g fill="currentColor">
        <circle r="20" opacity="0.08" />
        <circle r="11" opacity="0.16" />
        {spikes}
      </g>
      <circle r="4.5" fill="#fff6dc" />
    </svg>
  );
}
