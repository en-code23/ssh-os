import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { closeWindow, focusWindow, useStore } from '../lib/store'
import { APPS, DOCK_ORDER } from '../apps/meta'
import { launch } from '../apps/launch'
import { usePhoneNav } from '../lib/platform'
import { useMc, anyMinecraft } from '../lib/mc/store'
import { useTr, anyTerraria } from '../lib/tr/store'
import { AppIcon } from './ui'
import { DriveIcon } from './Desktop'
import type { AppId } from '../lib/store'

const DOCK: AppId[] = ['finder', 'terminal', 'claude', 'servers']
/** less-used apps live in a folder so the home screen stays calm */
const TOOLS: AppId[] = ['editor', 'console', 'network', 'shortcuts', 'monitor']

/** iPhone home screen: servers widget, app grid, dock and the open apps. */
export function PhoneHome() {
  const servers = useStore((s) => s.servers)
  const conns = useStore((s) => s.conns)
  const windows = useStore((s) => s.windows)
  const settings = useStore((s) => s.settings)
  const mcFound = useMc((s) => anyMinecraft(s))
  const trFound = useTr((s) => anyTerraria(s))
  const setHome = usePhoneNav((s) => s.setHome)
  const [now, setNow] = useState(new Date())
  const [folder, setFolder] = useState(false)
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t) }, [])

  const apps: AppId[] = [...DOCK_ORDER]
  if (settings.showMinecraft === 'always' || (settings.showMinecraft !== 'never' && mcFound)) apps.splice(apps.indexOf('shortcuts'), 0, 'minecraft')
  if (settings.showTerraria === 'always' || (settings.showTerraria !== 'never' && trFound)) apps.splice(apps.indexOf('shortcuts'), 0, 'terraria')
  const grid = apps.filter((a) => !DOCK.includes(a) && !TOOLS.includes(a))
  const tools = apps.filter((a) => TOOLS.includes(a))
  const label = (id: AppId) => APPS[id].name.replace(' Servers', '').replace('System ', '').replace(' Utility', '').replace('Activity Monitor', 'Activity')
  const open = (id: AppId, opts?: any) => { launch(id, opts); setHome(false) }

  return (
    <div className="phone-home">
      <div className="phone-greeting">
        <div className="phone-date">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      </div>

      <div className="phone-widget">
        <div className="phone-widget-title">Servers</div>
        {servers.length === 0 && <div className="phone-widget-empty" onClick={() => open('servers', { props: { addNew: true } })}>Add your first server →</div>}
        {servers.slice(0, 4).map((s) => {
          const st = conns[s.id]?.status
          return (
            <div key={s.id} className="phone-server" onClick={() => open(st === 'connected' ? 'finder' : 'servers', { serverId: s.id, forceNew: st === 'connected' })}>
              <DriveIcon color={s.color} ftp={s.protocol !== 'ssh'} size={30} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="phone-server-name">{s.name}</div>
                <div className="phone-server-sub">{s.username}@{s.host}</div>
              </div>
              <span className={`phone-dot ${st === 'connected' ? 'on' : st === 'connecting' ? 'wait' : ''}`} />
            </div>
          )
        })}
      </div>

      {windows.length > 0 && (
        <div className="phone-open">
          <div className="phone-widget-title" style={{ padding: '0 4px 6px' }}>Open</div>
          <div className="phone-open-row">
            {windows.slice().sort((a, b) => b.z - a.z).map((w) => (
              <div key={w.id} className="phone-open-chip" onClick={() => { focusWindow(w.id); setHome(false) }}>
                <AppIcon id={w.app} icon={APPS[w.app].icon} bg={APPS[w.app].bg} size={26} />
                <span>{w.title || APPS[w.app].name}</span>
                <button className="phone-open-x" onClick={(e) => { e.stopPropagation(); closeWindow(w.id) }} aria-label="Close"><X size={11} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="phone-grid">
        {grid.map((id) => (
          <button key={id} className="phone-app" onClick={() => open(id)}>
            <AppIcon id={id} icon={APPS[id].icon} bg={APPS[id].bg} size={60} />
            <span>{label(id)}</span>
          </button>
        ))}
        {tools.length > 0 && (
          <button className="phone-app" onClick={() => setFolder(true)} aria-label="Tools">
            <div className="phone-folder">
              {tools.slice(0, 4).map((id) => <AppIcon key={id} id={id} icon={APPS[id].icon} bg={APPS[id].bg} size={22} />)}
            </div>
            <span>Tools</span>
          </button>
        )}
      </div>

      {folder && (
        <div className="phone-folder-open" onClick={() => setFolder(false)}>
          <div className="phone-folder-title">Tools</div>
          <div className="phone-folder-panel" onClick={(e) => e.stopPropagation()}>
            {tools.map((id) => (
              <button key={id} className="phone-app" onClick={() => { setFolder(false); open(id) }}>
                <AppIcon id={id} icon={APPS[id].icon} bg={APPS[id].bg} size={60} />
                <span>{label(id)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="phone-dock">
        {DOCK.map((id) => (
          <button key={id} className="phone-app" onClick={() => open(id)} aria-label={APPS[id].name}>
            <AppIcon id={id} icon={APPS[id].icon} bg={APPS[id].bg} size={60} />
          </button>
        ))}
      </div>
    </div>
  )
}
