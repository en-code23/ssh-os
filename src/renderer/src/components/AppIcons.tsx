/**
 * App icons. One family: a flat-colour tile and a glyph drawn like a sticker, white shapes with
 * the same thick ink outline everywhere, no gradients, glows or badges. Drawn on a 100×100 grid.
 */
import { useId, type ReactNode } from 'react'

const SQ = 'M50 0C77.6 0 84.6 1.2 90.6 9.4C98.8 15.4 100 22.4 100 50C100 77.6 98.8 84.6 90.6 90.6C84.6 98.8 77.6 100 50 100C22.4 100 15.4 98.8 9.4 90.6C1.2 84.6 0 77.6 0 50C0 22.4 1.2 15.4 9.4 9.4C15.4 1.2 22.4 0 50 0Z'

const INK = '#1d1b2f'
const PAPER = '#ffffff'
const GOLD = '#ffc53d'
const MINT = '#5ee089'
const TOMATO = '#ff5b3a'

/** stroke props for the ink outline */
const ink = (w = 5) => ({ stroke: INK, strokeWidth: w, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const })

const ICONS: Record<string, { tile: string; art: ReactNode }> = {
  // SSH OS itself: a server drive with a prompt on its label (same drawing as the app icon)
  sshos: {
    tile: '#2f55e4',
    art: (
      <>
        <rect x="16" y="26" width="68" height="47" rx="6.5" fill={PAPER} {...ink(4.8)} />
        <rect x="20.4" y="30.4" width="59.2" height="18" rx="2.8" fill={GOLD} />
        <path d="M16 50.5h68" {...ink(4.2)} />
        <path d="M28 33.5l7.5 6-7.5 6M41.6 45.3h13.6" fill="none" {...ink(4.6)} />
        <path d="M26.6 62h30.4" {...ink(4.2)} />
        <circle cx="72" cy="62" r="3.6" fill={MINT} stroke={INK} strokeWidth="2.2" />
      </>
    ),
  },
  // a folder with a prompt on it: files on a server
  finder: {
    tile: '#3a6df0',
    art: (
      <>
        <path d="M20 37a5 5 0 0 1 5-5h14l6 6h30a5 5 0 0 1 5 5v8H20z" fill={GOLD} {...ink()} />
        <rect x="20" y="45" width="60" height="33" rx="5" fill={PAPER} {...ink()} />
        <path d="M33 55l7 6-7 6M46 68h12" fill="none" {...ink(5)} />
      </>
    ),
  },
  terminal: {
    tile: INK,
    art: (
      <>
        <path d="M28 36l15 13-15 13" fill="none" stroke={GOLD} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M51 66h22" stroke={GOLD} strokeWidth="8" strokeLinecap="round" />
      </>
    ),
  },
  servers: {
    tile: '#12a594',
    art: (
      <>
        {[22, 42, 62].map((y, i) => (
          <g key={y}>
            <rect x="22" y={y} width="56" height="16" rx="4.5" fill={PAPER} {...ink()} />
            <path d={`M31 ${y + 8}h15`} {...ink(4.5)} />
            <circle cx="67" cy={y + 8} r="3.6" fill={[MINT, GOLD, TOMATO][i]} stroke={INK} strokeWidth="3" />
          </g>
        ))}
      </>
    ),
  },
  monitor: {
    tile: '#2a2d36',
    art: (
      <>
        <rect x="25" y="52" width="11" height="24" rx="3" fill={GOLD} />
        <rect x="40" y="34" width="11" height="42" rx="3" fill={MINT} />
        <rect x="55" y="45" width="11" height="31" rx="3" fill={TOMATO} />
        <rect x="70" y="24" width="7" height="52" rx="3" fill={PAPER} />
        <path d="M21 80h58" stroke="#8d93a3" strokeWidth="4" strokeLinecap="round" />
      </>
    ),
  },
  editor: {
    tile: '#7a4ff0',
    art: (
      <>
        <rect x="26" y="19" width="48" height="62" rx="6" fill={PAPER} {...ink()} />
        <path d="M45 37c-5 0-5 3-5 6v3c0 3-2 4-4 4 2 0 4 1 4 4v3c0 3 0 6 5 6M55 37c5 0 5 3 5 6v3c0 3 2 4 4 4-2 0-4 1-4 4v3c0 3 0 6-5 6" fill="none" {...ink(4.5)} />
      </>
    ),
  },
  console: {
    tile: '#566072',
    art: (
      <>
        <rect x="20" y="22" width="60" height="56" rx="6" fill={INK} />
        <path d="M30 35h28M30 45h36M30 65h20" stroke={PAPER} strokeWidth="4.5" strokeLinecap="round" opacity=".9" />
        <path d="M30 55h32" stroke={GOLD} strokeWidth="4.5" strokeLinecap="round" />
      </>
    ),
  },
  // an ethernet plug
  network: {
    tile: '#2aa7e8',
    art: (
      <>
        <path d="M50 70v40" stroke={INK} strokeWidth="11" strokeLinecap="round" />
        <path d="M37 58h26l-3 14H40z" fill="#d9dde6" {...ink(4.5)} />
        <rect x="27" y="20" width="46" height="40" rx="5" fill={PAPER} {...ink()} />
        {[35, 41, 47, 53, 59, 65].map((x) => <rect key={x} x={x - 1.5} y="25" width="3" height="11" rx="1" fill={GOLD} stroke={INK} strokeWidth="1.2" />)}
        <path d="M41 47h18v7H41z" fill="#d9dde6" {...ink(3.5)} />
      </>
    ),
  },
  shortcuts: {
    tile: TOMATO,
    art: <path d="M56 16L29 56h18l-6 28 31-42H54z" fill={PAPER} {...ink()} />,
  },
  settings: {
    tile: '#7d8596',
    art: (
      <>
        {Array.from({ length: 8 }, (_, i) => (
          <rect key={i} x="43" y="17" width="14" height="18" rx="3" fill={PAPER} {...ink(4.5)} transform={`rotate(${i * 45} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="22" fill={PAPER} {...ink()} />
        <circle cx="50" cy="50" r="8" fill="#7d8596" {...ink(4.5)} />
      </>
    ),
  },
  // a voxel block of grass and dirt
  minecraft: {
    tile: '#3f9b47',
    art: (
      <>
        <path d="M24 37L50 51v30L24 67z" fill="#a0703f" />
        <path d="M50 51l26-14v30L50 81z" fill="#80562d" />
        <path d="M24 37l26 14v8l-5-2.7v5l-7-3.8v-5l-7-3.8v5L24 50z" fill="#7fd36a" />
        <path d="M50 51l26-14v13l-7 3.8v-5l-7 3.8v5l-6 3.2V59l-6 3.2z" fill="#6ec05a" />
        <path d="M50 23l26 14-26 14-26-14z" fill="#9be37f" />
        <path d="M50 23l26 14v30L50 81 24 67V37zM24 37l26 14 26-14M50 51v30" fill="none" {...ink(4.5)} />
      </>
    ),
  },
  terraria: {
    tile: '#58bff0',
    art: (
      <>
        <circle cx="75" cy="25" r="8" fill={GOLD} {...ink(4)} />
        <path d="M-2 74c26-9 78-9 104 0v30H-2z" fill="#4c9f48" {...ink(5)} />
        <rect x="45" y="48" width="10" height="24" rx="2" fill="#9b6a3c" {...ink(4.5)} />
        <circle cx="50" cy="39" r="16" fill="#3e8f43" {...ink()} />
      </>
    ),
  },
  codex: {
    tile: '#15171c',
    art: (
      <>
        <path d="M23 31a7 7 0 0 1 7-7h40a7 7 0 0 1 7 7v27a7 7 0 0 1-7 7H45L32 76V65h-2a7 7 0 0 1-7-7z" fill="none" stroke={PAPER} strokeWidth="5" strokeLinejoin="round" />
        <path d="M36 38l8 6.5-8 6.5M50 52h13" fill="none" stroke={MINT} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  claude: {
    tile: '#d9774f',
    art: (
      <g stroke={PAPER} strokeWidth="7.5" strokeLinecap="round">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => (
          <line key={a} x1="50" y1="40" x2="50" y2={i % 2 ? 22 : 18} transform={`rotate(${a + 8} 50 50)`} />
        ))}
      </g>
    ),
  },
  // a browser window with a page in it
  websites: {
    tile: '#ffb627',
    art: (
      <>
        <rect x="17" y="23" width="66" height="54" rx="6" fill={PAPER} {...ink()} />
        <path d="M17 36h66" {...ink()} />
        <circle cx="26" cy="29.5" r="2.4" fill={INK} />
        <circle cx="33" cy="29.5" r="2.4" fill={INK} />
        <path d="M28 48h24" {...ink(6)} />
        <path d="M28 58h40M28 66h28" stroke={INK} strokeWidth="4" strokeLinecap="round" opacity=".45" />
      </>
    ),
  },
}

/** Drawn icon for an app id, or null when there is none (callers fall back). */
export function RichAppIcon({ id, size }: { id: string; size: number }) {
  const clip = 'ic' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const icon = ICONS[id]
  if (!icon) return null
  return (
    <svg className="app-icon-svg" width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', borderRadius: '23%', boxShadow: size >= 32 ? '0 1.5px 3px rgba(0,0,0,.3)' : undefined }}>
      <defs><clipPath id={clip}><path d={SQ} /></clipPath></defs>
      <path d={SQ} fill={icon.tile} />
      <g clipPath={`url(#${clip})`}>{icon.art}</g>
      <path d={SQ} fill="none" stroke="#000" strokeOpacity=".16" strokeWidth="1.6" />
    </svg>
  )
}

export const hasRichIcon = (id?: string) => !!id && id in ICONS
