import { useId, useMemo } from 'react';

/*
 * 封面和图标由原型自己的编号和 slug 算出来，不存图片。
 * 6 组配色和 5 种构图互质，编号相邻的原型配色和构图都不同，30 个以内不重样。
 */
const PALETTES = [
  { light: '#f7e7d8', ground: '#e8c4a8', soft: '#d98f66', main: '#a3492f', deep: '#642a1d' },
  { light: '#eff2e4', ground: '#cbd5bb', soft: '#8fa57c', main: '#4d6a4b', deep: '#2b3f2e' },
  { light: '#fbf0d4', ground: '#ecd59c', soft: '#d9ab4e', main: '#ad7724', deep: '#634212' },
  { light: '#edf1f0', ground: '#c5d1d5', soft: '#82a0ab', main: '#3c5c6c', deep: '#233944' },
  { light: '#f8eae5', ground: '#e2c3bf', soft: '#bf8485', main: '#84434f', deep: '#4a242e' },
  { light: '#f4ebdd', ground: '#d8c7b0', soft: '#a98f71', main: '#6c5641', deep: '#392d23' },
];

const W = 640;
const H = 400;

function hashOf(text) {
  let hash = 2166136261;
  for (const char of String(text)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function artOf(app) {
  const id = Math.abs(Number(app?.id) || 0);
  return {
    palette: PALETTES[id % PALETTES.length],
    motif: id % MOTIFS.length,
    seed: hashOf(`${id}:${app?.slug || ''}`),
  };
}

function between(random, low, high) {
  return low + (high - low) * random();
}

function Dunes({ random, p, id }) {
  const sunX = between(random, 170, 470);
  const sunR = between(random, 62, 84);
  const layers = [
    { y: 232, fill: p.soft, opacity: 0.75 },
    { y: 282, fill: p.main, opacity: 0.92 },
    { y: 332, fill: p.deep, opacity: 1 },
  ];
  return (
    <>
      <circle cx={sunX} cy={168} r={sunR + 34} fill={p.light} opacity="0.4" />
      <circle cx={sunX} cy={168} r={sunR} fill={`url(#${id}-glow)`} />
      {layers.map((layer) => {
        const lift = between(random, 26, 62);
        const dip = between(random, 18, 48);
        const y = layer.y;
        return (
          <path
            key={layer.y}
            d={`M0 ${y + dip} C 130 ${y - lift}, 250 ${y - lift}, 350 ${y + dip * 0.4} S 560 ${y + dip}, ${W} ${y - lift * 0.5} V ${H} H 0 Z`}
            fill={layer.fill}
            opacity={layer.opacity}
          />
        );
      })}
    </>
  );
}

function Rings({ random, p, id }) {
  const cx = between(random, 220, 420);
  const cy = between(random, 190, 240);
  const orbit = between(random, 0, Math.PI * 2);
  const radii = [300, 238, 180, 126];
  return (
    <>
      {radii.map((r, index) => (
        <circle
          key={r}
          cx={cx}
          cy={cy}
          r={r}
          fill={index % 2 === 0 ? p.soft : p.light}
          opacity={index % 2 === 0 ? 0.3 : 0.5}
        />
      ))}
      <circle cx={cx} cy={cy} r="78" fill={`url(#${id}-glow)`} />
      <circle cx={cx + Math.cos(orbit) * 180} cy={cy + Math.sin(orbit) * 128} r="20" fill={p.deep} />
      <circle cx={cx - Math.cos(orbit) * 238} cy={cy - Math.sin(orbit) * 120} r="11" fill={p.main} />
    </>
  );
}

const QUARTERS = [
  (x, y, s) => `M${x} ${y} h${s} a${s} ${s} 0 0 1 ${-s} ${s} Z`,
  (x, y, s) => `M${x + s} ${y} v${s} a${s} ${s} 0 0 1 ${-s} ${-s} Z`,
  (x, y, s) => `M${x + s} ${y + s} h${-s} a${s} ${s} 0 0 1 ${s} ${-s} Z`,
  (x, y, s) => `M${x} ${y + s} v${-s} a${s} ${s} 0 0 1 ${s} ${s} Z`,
];

function Tiles({ random, p }) {
  const size = 80;
  const fills = [p.main, p.soft, p.light, p.deep, p.soft, p.light];
  const cells = [];
  for (let row = 0; row < H / size; row += 1) {
    for (let col = 0; col < W / size; col += 1) {
      const pick = random();
      const turn = Math.floor(random() * 4);
      const fill = fills[Math.floor(random() * fills.length)];
      const x = col * size;
      const y = row * size;
      if (pick < 0.16) continue;
      if (pick < 0.27) {
        cells.push(<circle key={`${row}-${col}`} cx={x + size / 2} cy={y + size / 2} r={size * 0.24} fill={fill} />);
      } else {
        cells.push(<path key={`${row}-${col}`} d={QUARTERS[turn](x, y, size)} fill={fill} />);
      }
    }
  }
  return <>{cells}</>;
}

function Arches({ random, p, id }) {
  const fills = [p.soft, p.main, p.light, p.deep, p.soft, p.main];
  const width = 124;
  const shift = Math.floor(random() * fills.length);
  return (
    <>
      <circle cx={between(random, 90, 550)} cy="104" r="44" fill={p.light} opacity="0.85" />
      {Array.from({ length: 6 }, (_, index) => {
        const height = between(random, 130, 296);
        const x = index * 106 - 8;
        const y = H - height;
        const r = width / 2;
        return (
          <path
            key={index}
            d={`M${x} ${H} V${y + r} a${r} ${r} 0 0 1 ${width} 0 V${H} Z`}
            fill={index === 3 ? `url(#${id}-glow)` : fills[(index + shift) % fills.length]}
            opacity="0.9"
          />
        );
      })}
    </>
  );
}

function Ribbons({ random, p }) {
  const fills = [p.light, p.soft, p.main, p.deep, p.soft, p.light];
  const bend = between(random, 80, 150);
  const start = between(random, 20, 70);
  const flip = random() > 0.5 ? 1 : -1;
  return (
    <g fill="none" strokeWidth="40" strokeLinecap="butt">
      {fills.map((stroke, index) => {
        const y = start + index * 52;
        return (
          <path
            key={index}
            d={`M-40 ${y} C 160 ${y - bend * flip}, 300 ${y + bend * 1.4 * flip}, 420 ${y + bend * 0.3 * flip} S 620 ${y - bend * flip}, 700 ${y}`}
            stroke={stroke}
          />
        );
      })}
    </g>
  );
}

const MOTIFS = [Dunes, Rings, Tiles, Arches, Ribbons];

/* 图标和封面用同一种构图，缩到 64 格里重新画，不是把封面缩小。 */
const GLYPHS = [
  (p) => (
    <>
      <circle cx="38" cy="25" r="10" fill={p.light} />
      <path d="M0 45 C 14 30, 26 32, 36 42 S 56 46, 64 38 V64 H0 Z" fill={p.soft} />
      <path d="M0 54 C 16 44, 32 48, 42 53 S 58 54, 64 50 V64 H0 Z" fill={p.ground} />
    </>
  ),
  (p) => (
    <>
      <circle cx="32" cy="32" r="20" fill="none" stroke={p.soft} strokeWidth="3" />
      <circle cx="32" cy="32" r="10" fill={p.light} />
      <circle cx="46.2" cy="17.8" r="5" fill={p.ground} />
    </>
  ),
  (p) => (
    <>
      <path d={QUARTERS[0](14, 14, 17)} fill={p.light} />
      <path d={QUARTERS[1](33, 14, 17)} fill={p.soft} />
      <path d={QUARTERS[3](14, 33, 17)} fill={p.ground} />
      <circle cx="41.5" cy="41.5" r="8.5" fill={p.light} />
    </>
  ),
  (p) => (
    <>
      <path d="M12 50 V34 a8 8 0 0 1 16 0 V50 Z" fill={p.soft} />
      <path d="M24 50 V24 a8 8 0 0 1 16 0 V50 Z" fill={p.light} />
      <path d="M36 50 V38 a8 8 0 0 1 16 0 V50 Z" fill={p.ground} />
    </>
  ),
  (p) => (
    <g fill="none" strokeWidth="6" strokeLinecap="round">
      <path d="M14 23 C 24 13, 34 33, 50 21" stroke={p.light} />
      <path d="M14 34 C 24 24, 34 44, 50 32" stroke={p.soft} />
      <path d="M14 45 C 24 35, 34 55, 50 43" stroke={p.ground} />
    </g>
  ),
];

export function AppCover({ app, className = '' }) {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const { palette: p, motif, seed } = useMemo(() => artOf(app), [app?.id, app?.slug]);
  const Motif = MOTIFS[motif];
  return (
    <svg
      className={`art-cover ${className}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor={p.light} />
          <stop offset="1" stopColor={p.ground} />
        </linearGradient>
        <linearGradient id={`${id}-glow`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={p.soft} />
          <stop offset="1" stopColor={p.main} />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}-sky)`} />
      <Motif random={randomFrom(seed)} p={p} id={id} />
    </svg>
  );
}

export function AppIcon({ app, size = 48 }) {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const { palette: p, motif } = artOf(app);
  return (
    <svg
      className="art-icon"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      style={{ borderRadius: Math.round(size * 0.26) }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor={p.main} />
          <stop offset="1" stopColor={p.deep} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#${id}-tile)`} />
      {GLYPHS[motif](p)}
    </svg>
  );
}
