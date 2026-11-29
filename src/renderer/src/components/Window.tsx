import { Component, createContext, memo, ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, Minus, Plus, X } from 'lucide-react'
import { usePhone, usePhoneNav } from '../lib/platform'
import { closeWindow, focusWindow, minimizeWindow, toggleMaximize, updateWindow, useStore, Win } from '../lib/store'
import { APPS } from '../apps/meta'
import { COMPONENTS } from '../apps/registry'

const TitlebarCtx = createContext<HTMLElement | null>(null)

/** Keeps a crash inside one app window from blanking the whole desktop. */
class AppErrorBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    console.error(`[${this.props.name}]`, error)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="empty">
        <h3>{this.props.name} ran into a problem</h3>
        <div className="small mono" style={{ maxWidth: 480, wordBreak: 'break-word' }}>{this.state.error.message}</div>
        <button className="btn" onClick={() => this.setState({ error: null })}>Try Again</button>
      </div>
    )
  }
}

/** Renders children into the window's titlebar (Finder-style unified toolbar). */
export function Toolbar({ children }: { children: ReactNode }) {
  const el = useContext(TitlebarCtx)
  return el ? createPortal(children, el) : null
}

/** Subscribe to menu / keyboard actions targeted at this window. */
export function useWinAction(winId: string, fn: (action: string) => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail
      if (d.winId === winId) ref.current(d.action)
    }
    window.addEventListener('win-action', h)
    return () => window.removeEventListener('win-action', h)
  }, [winId])
}

export function sendWinAction(winId: string, action: string) {
  window.dispatchEvent(new CustomEvent('win-action', { detail: { winId, action } }))
}

type Dir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

export const Window = memo(function Window({ win }: { win: Win }) {
  const focused = useStore((s) => s.focusedId === win.id)
  const dockSize = useStore((s) => s.settings.dockSize)
  const serverName = useStore((s) => (win.serverId ? s.servers.find((x) => x.id === win.serverId)?.name : undefined))
  const meta = APPS[win.app]
  const Comp = COMPONENTS[win.app]
  const [titleEl, setTitleEl] = useState<HTMLElement | null>(null)
  const [geom, setGeom] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [animating, setAnimating] = useState(false)
  const prevMax = useRef(win.maximized)
  const phone = usePhone()
  const phoneHome = usePhoneNav((s) => s.home)

  useEffect(() => {
    if (prevMax.current !== win.maximized) {
      prevMax.current = win.maximized
      setAnimating(true)
      const t = setTimeout(() => setAnimating(false), 260)
      return () => clearTimeout(t)
    }
  }, [win.maximized])

  const g = geom ?? win
  const style = phone
    ? { left: 0, right: 0, top: 0, bottom: 0, width: 'auto', height: 'auto', zIndex: win.z, borderRadius: 0, display: focused && !phoneHome ? undefined : 'none' }
    : win.maximized
    ? { left: 0, top: 28, width: '100%', height: `calc(100% - 28px - ${dockSize + 24}px)`, zIndex: win.z, borderRadius: 0 }
    : { left: g.x, top: g.y, width: g.w, height: g.h, zIndex: win.z }

  const startDrag = (e: React.PointerEvent) => {
    if (phone || e.button !== 0) return
    const t = e.target as HTMLElement
    if (t.closest('button, input, select, textarea, .no-drag, [role=button]')) return
    e.preventDefault()
    const sx = e.clientX
    const sy = e.clientY
    let start = { x: win.x, y: win.y, w: win.w, h: win.h }
    if (win.maximized) {
      // un-maximize under the cursor
      const ratio = e.clientX / window.innerWidth
      start = { ...start, x: e.clientX - win.w * ratio, y: 28 }
      updateWindow(win.id, { maximized: false, x: start.x, y: start.y })
    }
    let cur = start
    const move = (ev: PointerEvent) => {
      cur = { ...start, x: start.x + ev.clientX - sx, y: Math.max(28, start.y + ev.clientY - sy) }
      setGeom(cur)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      updateWindow(win.id, { x: cur.x, y: cur.y })
      setGeom(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const startResize = (dir: Dir) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const sx = e.clientX
    const sy = e.clientY
    const start = { x: win.x, y: win.y, w: win.w, h: win.h }
    let cur = start
    const MIN_W = 320
    const MIN_H = 200
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx
      const dy = ev.clientY - sy
      const n = { ...start }
      if (dir.includes('e')) n.w = Math.max(MIN_W, start.w + dx)
      if (dir.includes('s')) n.h = Math.max(MIN_H, start.h + dy)
      if (dir.includes('w')) {
        n.w = Math.max(MIN_W, start.w - dx)
        n.x = start.x + start.w - n.w
      }
      if (dir.includes('n')) {
        n.h = Math.max(MIN_H, start.h - dy)
        n.y = Math.max(28, start.y + start.h - n.h)
        n.h = start.y + start.h - n.y
      }
      cur = n
      setGeom(n)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      updateWindow(win.id, cur)
      setGeom(null)
      window.dispatchEvent(new Event('resize'))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const title = win.title || meta.name + (serverName && !meta.unified ? ` — ${serverName}` : '')

  return (
    <div
      className={`window ${focused ? 'focused' : ''} ${win.minimized ? 'minimized' : ''} ${meta.unified ? 'unified' : ''} ${animating ? 'animating' : ''}`}
      style={style}
      onPointerDownCapture={() => focusWindow(win.id)}
      data-win={win.id}
    >
      <div className="titlebar" onPointerDown={startDrag} onDoubleClick={(e) => {
        if (phone || (e.target as HTMLElement).closest('button, input, .no-drag')) return
        toggleMaximize(win.id)
      }}>
        {phone && (
          <button className="phone-back" onClick={() => usePhoneNav.getState().setHome(true)} aria-label="Home">
            <ChevronLeft size={20} strokeWidth={2.5} /> Home
          </button>
        )}
        <div className="traffic" style={phone ? { display: 'none' } : undefined}>
          <button className="close" onClick={() => requestClose(win.id)} title="Close">
            {win.dirty ? <span className="dirty-dot" /> : null}
            <X strokeWidth={3} />
          </button>
          <button className="min" onClick={() => minimizeWindow(win.id)} title="Minimize">
            <Minus strokeWidth={3} />
          </button>
          <button className="max" onClick={() => toggleMaximize(win.id)} title="Zoom">
            <Plus strokeWidth={3} />
          </button>
        </div>
        {meta.unified ? (
          <div ref={setTitleEl} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, marginLeft: 10 }} />
        ) : (
          <div className="title">{title}</div>
        )}
      </div>
      <div className="window-body">
        <TitlebarCtx.Provider value={titleEl}>
          <AppErrorBoundary name={meta.name}>
            <Comp win={win} />
          </AppErrorBoundary>
        </TitlebarCtx.Provider>
      </div>
      {!win.maximized && !phone &&
        (['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as Dir[]).map((d) => (
          <div key={d} className={`resize ${d}`} onPointerDown={startResize(d)} />
        ))}
    </div>
  )
})

const closeGuards = new Map<string, () => Promise<boolean> | boolean>()

/** Register a guard that can veto closing (e.g. unsaved changes). */
export function useCloseGuard(winId: string, fn: () => Promise<boolean> | boolean) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    closeGuards.set(winId, () => ref.current())
    return () => {
      closeGuards.delete(winId)
    }
  }, [winId])
}

export async function requestClose(winId: string) {
  const g = closeGuards.get(winId)
  if (g && !(await g())) return
  closeWindow(winId)
}
