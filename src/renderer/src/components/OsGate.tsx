import type { ReactNode } from 'react'
import { MonitorX } from 'lucide-react'
import { OS_LABEL, useServerOs, type ServerOs } from '../lib/os'
import { useStore } from '../lib/store'

/**
 * Shows its children only when the server runs one of the given systems. Unknown (still
 * connecting, or not detected) is let through so nothing is hidden by mistake.
 */
export function OsGate({ hostId, allow, app, why, children }: { hostId?: string; allow: ServerOs[]; app: string; why: string; children: ReactNode }) {
  const os = useServerOs(hostId)
  const name = useStore((s) => s.servers.find((x) => x.id === hostId)?.name)
  if (!hostId || os === 'unknown' || allow.includes(os)) return <>{children}</>
  const need = allow.filter((o) => o !== 'unix').map((o) => OS_LABEL[o])
  return (
    <div className="empty" style={{ maxWidth: 460, margin: '0 auto', textAlign: 'center' }}>
      <MonitorX size={34} style={{ opacity: 0.45 }} />
      <h3>{app} needs {need.join(' or ')}</h3>
      <div className="small muted" style={{ lineHeight: 1.6 }}>
        {name ?? 'This computer'} runs {OS_LABEL[os]}. {why} Finder, Terminal, Activity Monitor and the Code Editor work on it.
      </div>
    </div>
  )
}
