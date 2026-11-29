/**
 * Illustrated app icons (macOS Big Sur style): a squircle with a lit gradient, a soft top sheen,
 * an inner rim light and a detailed glyph with its own depth. Drawn on a 100×100 grid.
 */
import { useId, type ReactNode } from 'react'

const SQ = 'M50 0C77.6 0 84.6 1.2 90.6 9.4C98.8 15.4 100 22.4 100 50C100 77.6 98.8 84.6 90.6 90.6C84.6 98.8 77.6 100 50 100C22.4 100 15.4 98.8 9.4 90.6C1.2 84.6 0 77.6 0 50C0 22.4 1.2 15.4 9.4 9.4C15.4 1.2 22.4 0 50 0Z'

type Art = (u: (n: string) => string) => ReactNode

function Frame({ u, from, to, children, angle = 'v' }: { u: (n: string) => string; from: string; to: string; children: ReactNode; angle?: 'v' | 'd' }) {
  return (
    <>
      <defs>
        <linearGradient id={u('bg')} x1="0" y1="0" x2={angle === 'd' ? '1' : '0'} y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <linearGradient id={u('sheen')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".26" />
          <stop offset=".35" stopColor="#fff" stopOpacity=".08" />
          <stop offset=".7" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={u('clip')}><path d={SQ} /></clipPath>
        <filter id={u('drop')} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1.6" stdDeviation="1.6" floodColor="#000" floodOpacity=".32" />
        </filter>
      </defs>
      <path d={SQ} fill={`url(#${u('bg')})`} />
      <g clipPath={`url(#${u('clip')})`}>
        {children}
        <path d={SQ} fill={`url(#${u('sheen')})`} style={{ mixBlendMode: 'screen' }} />
      </g>
      <path d={SQ} fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth=".9" />
    </>
  )
}

const ICONS: Record<string, Art> = {
  finder: (u) => (
    <Frame u={u} from="#7cd3ff" to="#1f8bf0">
      <defs>
        <linearGradient id={u('r')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2c7be5" /><stop offset="1" stopColor="#0d47b7" /></linearGradient>
      </defs>
      <path d="M54 0 C50 18 47 30 49 40 C51 46 45 50 44 55 C43 60 50 62 50 66 C50 80 46 90 47 100 L100 100 L100 0 Z" fill={`url(#${u('r')})`} />
      <rect x="27" y="28" width="7" height="17" rx="3.5" fill="#123a73" />
      <rect x="67" y="28" width="7" height="17" rx="3.5" fill="#eaf4ff" />
      <path d="M22 66 C35 80 65 80 78 66" fill="none" stroke="#123a73" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M50 72 C62 75 71 72 78 66" fill="none" stroke="#eaf4ff" strokeWidth="4.5" strokeLinecap="round" />
    </Frame>
  ),
  terminal: (u) => (
    <Frame u={u} from="#e8ebef" to="#9aa1ab">
      <defs>
        <linearGradient id={u('scr')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#262a31" /><stop offset="1" stopColor="#0a0b0d" /></linearGradient>
        <filter id={u('glow')} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <rect x="11" y="14" width="78" height="72" rx="10" fill="#4a4f57" />
      <rect x="13" y="16" width="74" height="68" rx="8.5" fill={`url(#${u('scr')})`} />
      <circle cx="21" cy="23" r="2.1" fill="#ff5f57" /><circle cx="28" cy="23" r="2.1" fill="#febc2e" /><circle cx="35" cy="23" r="2.1" fill="#28c840" />
      <g filter={`url(#${u('glow')})`}>
        <path d="M24 41 L37 50 L24 59" fill="none" stroke="#4ade80" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="42" y="56" width="20" height="5" rx="2.2" fill="#4ade80" />
      </g>
      <rect x="22" y="69" width="44" height="2.4" rx="1.2" fill="#4ade80" opacity=".28" />
      <rect x="22" y="75" width="30" height="2.4" rx="1.2" fill="#4ade80" opacity=".18" />
    </Frame>
  ),
  servers: (u) => (
    <Frame u={u} from="#5eead4" to="#0f766e">
      <defs>
        <linearGradient id={u('u')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3d4450" /><stop offset="1" stopColor="#1b1f26" /></linearGradient>
      </defs>
      {[18, 41, 64].map((y, i) => (
        <g key={y} filter={`url(#${u('drop')})`}>
          <rect x="17" y={y} width="66" height="19" rx="5" fill={`url(#${u('u')})`} />
          <rect x="17" y={y} width="66" height="5" rx="2.5" fill="#fff" opacity=".1" />
          {[0, 1, 2, 3, 4].map((k) => <rect key={k} x={44 + k * 6} y={y + 6} width="2.4" height="8" rx="1.2" fill="#0b0d10" opacity=".85" />)}
          <circle cx="26" cy={y + 9.5} r="2.6" fill={i === 1 ? '#fbbf24' : '#34d399'} />
          <circle cx="26" cy={y + 9.5} r="4.6" fill={i === 1 ? '#fbbf24' : '#34d399'} opacity=".25" />
          <circle cx="34" cy={y + 9.5} r="2" fill="#60a5fa" opacity=".9" />
        </g>
      ))}
    </Frame>
  ),
  monitor: (u) => (
    <Frame u={u} from="#3a3f47" to="#0e1013">
      <defs>
        <linearGradient id={u('l')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#22d3ee" /><stop offset="1" stopColor="#4ade80" /></linearGradient>
        <linearGradient id={u('a')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4ade80" stopOpacity=".35" /><stop offset="1" stopColor="#4ade80" stopOpacity="0" /></linearGradient>
        <filter id={u('glow')} x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="1.6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {[25, 40, 55, 70].map((y) => <line key={y} x1="12" x2="88" y1={y} y2={y} stroke="#fff" strokeOpacity=".07" />)}
      {[27, 44, 61, 78].map((x) => <line key={x} y1="14" y2="86" x1={x} x2={x} stroke="#fff" strokeOpacity=".05" />)}
      <path d="M10 62 L28 62 L34 50 L41 74 L50 28 L58 66 L64 56 L72 56 L77 46 L90 46 L90 86 L10 86 Z" fill={`url(#${u('a')})`} />
      <path d="M10 62 L28 62 L34 50 L41 74 L50 28 L58 66 L64 56 L72 56 L77 46 L90 46" fill="none" stroke={`url(#${u('l')})`} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" filter={`url(#${u('glow')})`} />
    </Frame>
  ),
  editor: (u) => (
    <Frame u={u} from="#818cf8" to="#3730a3">
      <g filter={`url(#${u('drop')})`}>
        <rect x="22" y="14" width="56" height="72" rx="7" fill="#fbfbfe" />
        <rect x="22" y="14" width="56" height="11" rx="7" fill="#e7e8f6" />
        <rect x="22" y="20" width="56" height="5" fill="#e7e8f6" />
      </g>
      {[
        [30, 34, 18, '#7c3aed'], [51, 34, 16, '#0ea5e9'],
        [34, 43, 22, '#f43f5e'], [59, 43, 10, '#94a3b8'],
        [34, 52, 14, '#10b981'], [51, 52, 18, '#f59e0b'],
        [30, 61, 12, '#7c3aed'], [45, 61, 22, '#0ea5e9'],
        [34, 70, 26, '#94a3b8'],
      ].map(([x, y, w, c], i) => <rect key={i} x={x as number} y={y as number} width={w as number} height="4" rx="2" fill={c as string} />)}
      <g filter={`url(#${u('drop')})`}>
        <circle cx="72" cy="72" r="15" fill="#1e1b4b" />
        <path d="M66 66 L60 72 L66 78 M78 66 L84 72 L78 78" fill="none" stroke="#a5b4fc" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </Frame>
  ),
  console: (u) => (
    <Frame u={u} from="#64748b" to="#1e293b">
      <g filter={`url(#${u('drop')})`}>
        <rect x="16" y="16" width="68" height="68" rx="9" fill="#0f172a" />
      </g>
      {[
        ['#94a3b8', 26, 30], ['#94a3b8', 26, 22], ['#fbbf24', 26, 34], ['#94a3b8', 26, 26],
        ['#f87171', 26, 38], ['#94a3b8', 26, 18], ['#94a3b8', 26, 30],
      ].map(([c, x, w], i) => (
        <g key={i}>
          <rect x="22" y={25 + i * 8} width="3" height="3" rx="1" fill={c as string} />
          <rect x={(x as number) + 2} y={25 + i * 8} width={w as number} height="3" rx="1.5" fill={c as string} opacity={c === '#94a3b8' ? 0.55 : 0.95} />
        </g>
      ))}
      <g filter={`url(#${u('drop')})`}>
        <circle cx="68" cy="66" r="11" fill="none" stroke="#e2e8f0" strokeWidth="4" />
        <path d="M76 74 L84 82" stroke="#e2e8f0" strokeWidth="5" strokeLinecap="round" />
      </g>
    </Frame>
  ),
  network: (u) => (
    <Frame u={u} from="#38bdf8" to="#1e3a8a" angle="d">
      <defs>
        <radialGradient id={u('g')} cx=".38" cy=".32" r=".75"><stop offset="0" stopColor="#7dd3fc" /><stop offset=".6" stopColor="#2563eb" /><stop offset="1" stopColor="#1e3a8a" /></radialGradient>
      </defs>
      <g filter={`url(#${u('drop')})`}>
        <circle cx="50" cy="50" r="31" fill={`url(#${u('g')})`} />
      </g>
      <g fill="none" stroke="#e0f2fe" strokeOpacity=".55" strokeWidth="1.4">
        <ellipse cx="50" cy="50" rx="31" ry="11" />
        <ellipse cx="50" cy="50" rx="12" ry="31" />
        <path d="M19 50 H81 M50 19 V81" />
      </g>
      <path d="M26 35 Q50 10 76 38" fill="none" stroke="#fde68a" strokeWidth="2.4" strokeDasharray="3 3" />
      <path d="M24 66 Q52 88 77 62" fill="none" stroke="#a7f3d0" strokeWidth="2.4" strokeDasharray="3 3" />
      {[[26, 35, '#fde68a'], [76, 38, '#fde68a'], [24, 66, '#a7f3d0'], [77, 62, '#a7f3d0'], [50, 50, '#fff']].map(([x, y, c], i) => (
        <g key={i}><circle cx={x as number} cy={y as number} r="5.5" fill={c as string} opacity=".25" /><circle cx={x as number} cy={y as number} r="3" fill={c as string} /></g>
      ))}
    </Frame>
  ),
  shortcuts: (u) => (
    <Frame u={u} from="#1f1147" to="#0b0420">
      <defs>
        <linearGradient id={u('a')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff6aa2" /><stop offset="1" stopColor="#ff375f" /></linearGradient>
        <linearGradient id={u('b')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5ec8ff" /><stop offset="1" stopColor="#3b82f6" /></linearGradient>
        <linearGradient id={u('c')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c084fc" /><stop offset="1" stopColor="#7c3aed" /></linearGradient>
      </defs>
      <g filter={`url(#${u('drop')})`}>
        <rect x="30" y="16" width="44" height="44" rx="12" transform="rotate(45 52 38)" fill={`url(#${u('b')})`} opacity=".95" />
        <rect x="26" y="40" width="44" height="44" rx="12" transform="rotate(45 48 62)" fill={`url(#${u('a')})`} opacity=".92" />
        <path d="M37 47 L48 36 L59 47 L48 58 Z" fill={`url(#${u('c')})`} opacity=".9" />
      </g>
    </Frame>
  ),
  settings: (u) => {
    const teeth = Array.from({ length: 12 }, (_, i) => i * 30)
    return (
      <Frame u={u} from="#b8bec7" to="#5b616b">
        <defs>
          <linearGradient id={u('g')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f1f3f5" /><stop offset="1" stopColor="#9aa0a8" /></linearGradient>
          <radialGradient id={u('h')} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#5b616b" /><stop offset="1" stopColor="#2b2f35" /></radialGradient>
        </defs>
        <g filter={`url(#${u('drop')})`}>
          {teeth.map((a) => <rect key={a} x="45" y="13" width="10" height="16" rx="3" fill={`url(#${u('g')})`} transform={`rotate(${a} 50 50)`} />)}
          <circle cx="50" cy="50" r="29" fill={`url(#${u('g')})`} />
        </g>
        <circle cx="50" cy="50" r="21" fill="#7b818a" />
        <circle cx="50" cy="50" r="19" fill={`url(#${u('g')})`} />
        {Array.from({ length: 24 }, (_, i) => <line key={i} x1="50" y1="34" x2="50" y2="37" stroke="#6b7179" strokeWidth="1.2" transform={`rotate(${i * 15} 50 50)`} />)}
        <circle cx="50" cy="50" r="9" fill={`url(#${u('h')})`} />
        <circle cx="47" cy="47" r="2.5" fill="#fff" opacity=".35" />
      </Frame>
    )
  },
  minecraft: (u) => {
    const px = (x0: number, y0: number, cols: string[][], s = 5.4) => cols.flatMap((row, r) => row.map((c, k) => (c ? <rect key={`${x0}-${r}-${k}`} x={x0 + k * s} y={y0 + r * s} width={s + 0.2} height={s + 0.2} fill={c} /> : null)))
    return (
      <Frame u={u} from="#9bd8ff" to="#4a9be0">
        <g filter={`url(#${u('drop')})`}>
          {/* top */}
          <path d="M50 18 L80 33 L50 48 L20 33 Z" fill="#6cc04a" />
          <path d="M50 18 L80 33 L50 48 L20 33 Z" fill="none" stroke="#4e9a32" strokeWidth=".6" />
          {[[38, 27], [56, 26], [48, 34], [64, 34], [33, 35], [52, 41]].map(([x, y], i) => <path key={i} d={`M${x} ${y} l4 -2 l4 2 l-4 2 Z`} fill={i % 2 ? '#5aa83c' : '#80d35a'} />)}
          {/* left side (dirt + grass lip) */}
          <path d="M20 33 L50 48 L50 84 L20 69 Z" fill="#8b5a2b" />
          <path d="M20 33 L50 48 L50 54 L20 39 Z" fill="#5fae40" />
          {/* right side */}
          <path d="M80 33 L50 48 L50 84 L80 69 Z" fill="#6f4520" />
          <path d="M80 33 L50 48 L50 54 L80 39 Z" fill="#4f9433" />
        </g>
        <g opacity=".55">
          {px(24, 44, [['#a06a36', '', '#5e3a18', ''], ['', '#5e3a18', '', '#a06a36'], ['#a06a36', '', '', '#5e3a18']], 5)}
          {px(56, 50, [['#4f3016', '', '#8b5a2b'], ['', '#8b5a2b', ''], ['#4f3016', '', '#4f3016']], 5)}
        </g>
      </Frame>
    )
  },
  terraria: (u) => (
    <Frame u={u} from="#7dd3fc" to="#3b82f6">
      <circle cx="74" cy="24" r="9" fill="#fde047" />
      <circle cx="74" cy="24" r="14" fill="#fde047" opacity=".25" />
      <path d="M0 74 Q30 58 56 66 T100 62 L100 100 L0 100 Z" fill="#65a30d" />
      <path d="M0 80 Q30 66 56 73 T100 70 L100 100 L0 100 Z" fill="#7c4a1e" />
      <g filter={`url(#${u('drop')})`}>
        <rect x="35" y="44" width="8" height="24" rx="1.5" fill="#8b5a2b" />
        <circle cx="39" cy="38" r="15" fill="#22a447" />
        <circle cx="30" cy="44" r="9" fill="#1c8a3b" />
        <circle cx="48" cy="43" r="10" fill="#2bbd55" />
        <circle cx="36" cy="31" r="4" fill="#4ade80" opacity=".7" />
      </g>
      <g filter={`url(#${u('drop')})`}>
        <path d="M62 66 L70 48 L74 49 L68 67 Z" fill="#cbd5e1" />
        <path d="M60 64 L72 70" stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
      </g>
    </Frame>
  ),
  codex: (u) => (
    <Frame u={u} from="#2b2d33" to="#050506">
      <defs>
        <linearGradient id={u('s')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#a5b4fc" /><stop offset=".5" stopColor="#f0abfc" /><stop offset="1" stopColor="#67e8f9" /></linearGradient>
      </defs>
      <g filter={`url(#${u('drop')})`}>
        <path d="M24 26 H76 Q82 26 82 32 V62 Q82 68 76 68 H46 L34 78 V68 H24 Q18 68 18 62 V32 Q18 26 24 26 Z" fill="none" stroke={`url(#${u('s')})`} strokeWidth="4" strokeLinejoin="round" />
      </g>
      <path d="M33 40 L42 47 L33 54" fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="47" y="51" width="17" height="4.2" rx="2.1" fill="#fff" />
    </Frame>
  ),
  claude: (u) => (
    <Frame u={u} from="#e9926c" to="#b4532f">
      <defs>
        <radialGradient id={u('c')} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff8f1" /><stop offset="1" stopColor="#ffe4d1" /></radialGradient>
      </defs>
      <g filter={`url(#${u('drop')})`}>
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x="47" y="15" width="6" height="30" rx="3" fill={`url(#${u('c')})`} transform={`rotate(${i * 30 + (i % 2 ? 6 : 0)} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="7" fill="#fff8f1" />
      </g>
    </Frame>
  ),
  websites: (u) => (
    <Frame u={u} from="#67e8f9" to="#4338ca" angle="d">
      <defs>
        <radialGradient id={u('g')} cx=".4" cy=".35" r=".7"><stop offset="0" stopColor="#a5f3fc" /><stop offset="1" stopColor="#1d4ed8" /></radialGradient>
      </defs>
      <g opacity=".55">
        <circle cx="66" cy="66" r="24" fill={`url(#${u('g')})`} />
        <g fill="none" stroke="#e0f2fe" strokeOpacity=".6" strokeWidth="1.2"><ellipse cx="66" cy="66" rx="24" ry="9" /><ellipse cx="66" cy="66" rx="9" ry="24" /></g>
      </g>
      <g filter={`url(#${u('drop')})`}>
        <rect x="14" y="20" width="60" height="48" rx="7" fill="#fff" />
        <rect x="14" y="20" width="60" height="11" rx="7" fill="#e2e8f0" />
        <rect x="14" y="26" width="60" height="5" fill="#e2e8f0" />
        <circle cx="21" cy="25.5" r="1.8" fill="#ff5f57" /><circle cx="27" cy="25.5" r="1.8" fill="#febc2e" /><circle cx="33" cy="25.5" r="1.8" fill="#28c840" />
        <rect x="39" y="23.5" width="29" height="4" rx="2" fill="#fff" />
        <rect x="20" y="36" width="48" height="12" rx="3" fill="#6366f1" />
        <rect x="20" y="52" width="22" height="10" rx="2.5" fill="#22d3ee" />
        <rect x="46" y="52" width="22" height="4" rx="2" fill="#cbd5e1" />
        <rect x="46" y="58" width="15" height="4" rx="2" fill="#cbd5e1" />
      </g>
      <g filter={`url(#${u('drop')})`}>
        <circle cx="74" cy="74" r="12" fill="#16a34a" />
        <path d="M68 74 L72 78 L80 70" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </Frame>
  ),
}

/** Illustrated icon for an app id, or null when there is none (callers fall back). */
export function RichAppIcon({ id, size }: { id: string; size: number }) {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, '')
  const art = ICONS[id]
  if (!art) return null
  const u = (n: string) => `${raw}-${n}`
  return (
    <svg className="app-icon-svg" width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', filter: size >= 32 ? 'drop-shadow(0 2px 4px rgba(0,0,0,.28))' : undefined }}>
      {art(u)}
    </svg>
  )
}

export const hasRichIcon = (id?: string) => !!id && id in ICONS
