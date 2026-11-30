import { Component, createContext, memo, ReactNode, Suspense, useContext, useEffect, useRef, useState } from 'react'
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

/** Phone: apps with a sidebar show it as its own screen (list), and the content as another (detail). */
const LIST_SEL = '.window-body > .split > .sidebar, .window-body > .row > .web-side, .codex-chat > .codex-side'
/** taps on these inside the list open the detail screen */
const ITEM_SEL = '.sb-item, .server-row, .web-item, .codex-thread, .web-side .btn, .codex-side .btn, .sidebar .btn'
/** apps that open on their content instead of the list */
const DETAIL_FIRST = new Set(['finder', 'console'])
const LIST_NAMES: Record<string, string> = { finder: 'Places', servers: 'Servers', settings: 'Settings', minecraft: 'Servers', terraria: 'Servers', websites: 'Websites', codex: 'Chats', console: 'Logs' }

export const Window = memo(function Window({ win }: { win: Win }) {
  const focused = useStore((s) => s.focusedId === win.id)
  const dockSize = useStore((s) => s.settings.dockSize)
  const serverName = useStore((s) => (win.serverId ? s.servers.find((x) => x.id === win.serverId)?.name : undefined))
  const meta = APPS[win.app]
  const Comp = COMPONENTS[win.app]
  const [titleEl, setTitleEl] = useState<HTMLElement | null>(null)
  // while dragging or resizing, the window is moved directly (no React render per mouse move)
  const winRef = useRef<HTMLDivElement>(null)
  const [animating, setAnimating] = useState(false)
  const prevMax = useRef(win.maximized)
  const phone = usePhone()
  const phoneHome = usePhoneNav((s) => s.home)
  const bodyRef = useRef<HTMLDivElement>(null)
  const startsOnDetail = DETAIL_FIRST.has(win.app) || ['create', 'addNew', 'folder', 'path', 'hostId'].some((k) => !!(win.props as Record<string, unknown>)?.[k])
  const [pane, setPane] = useState<'list' | 'detail'>(startsOnDetail ? 'detail' : 'list')
  const [hasList, setHasList] = useState(false)
  useEffect(() => {
    if (!phone || !bodyRef.current) return
    let frame = 0
    const check = () => setHasList(!!bodyRef.current?.querySelector(LIST_SEL))
    check()
    // at most once per frame, however busy the app's DOM is
    const mo = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; check() }) })
    mo.observe(bodyRef.current, { childList: true, subtree: true })
    return () => { mo.disconnect(); if (frame) cancelAnimationFrame(frame) }
  }, [phone])
  const onBodyClick = (e: React.MouseEvent) => {
    if (!phone || pane !== 'list') return
    const t = e.target as HTMLElement
    const list = t.closest(LIST_SEL)
    if (list && t.closest(ITEM_SEL) && !t.closest('.eject, .codex-thread-x, input, select')) setTimeout(() => setPane('detail'), 0)
  }
  const back = () => {
    if (hasList && pane === 'detail') setPane('list')
    else usePhoneNav.getState().setHome(true)
  }

  useEffect(() => {
    if (prevMax.current !== win.maximized) {
      prevMax.current = win.maximized
      setAnimating(true)
      const t = setTimeout(() => setAnimating(false), 260)
      return () => clearTimeout(t)
    }
  }, [win.maximized])

  const g = win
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
    const el = winRef.current
    if (el) el.style.willChange = 'transform'
    let frame = 0
    const move = (ev: PointerEvent) => {
      cur = { ...start, x: start.x + ev.clientX - sx, y: Math.max(28, start.y + ev.clientY - sy) }
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (el) el.style.transform = `translate3d(${cur.x - start.x}px, ${cur.y - start.y}px, 0)`
      })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (frame) cancelAnimationFrame(frame)
      if (el) { el.style.transform = ''; el.style.willChange = ''; el.style.left = `${cur.x}px`; el.style.top = `${cur.y}px` }
      updateWindow(win.id, { x: cur.x, y: cur.y })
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
    const el = winRef.current
    let frame = 0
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
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (el) Object.assign(el.style, { left: `${cur.x}px`, top: `${cur.y}px`, width: `${cur.w}px`, height: `${cur.h}px` })
      })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (frame) cancelAnimationFrame(frame)
      if (el) Object.assign(el.style, { left: `${cur.x}px`, top: `${cur.y}px`, width: `${cur.w}px`, height: `${cur.h}px` })
      updateWindow(win.id, cur)
      window.dispatchEvent(new Event('resize'))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const title = win.title || meta.name + (serverName && !meta.unified ? ` — ${serverName}` : '')

  return (
    <div
      className={`window ${focused ? 'focused' : ''} ${win.minimized ? 'minimized' : ''} ${meta.unified ? 'unified' : ''} ${animating ? 'animating' : ''} ${phone && hasList ? `pane-${pane}` : ''}`}
      ref={winRef}
      style={style}
      onPointerDownCapture={() => focusWindow(win.id)}
      data-win={win.id}
    >
      <div className="titlebar" onPointerDown={startDrag} onDoubleClick={(e) => {
        if (phone || (e.target as HTMLElement).closest('button, input, .no-drag')) return
        toggleMaximize(win.id)
      }}>
        {phone && (
          <button className="phone-back" onClick={back} aria-label={hasList && pane === 'detail' ? 'Back' : 'Home'}>
            <ChevronLeft size={20} strokeWidth={2.5} /> {hasList && pane === 'detail' ? LIST_NAMES[win.app] ?? 'Back' : 'Home'}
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
      <div className="window-body" ref={bodyRef} onClickCapture={onBodyClick}>
        <TitlebarCtx.Provider value={titleEl}>
          <AppErrorBoundary name={meta.name}>
            <Suspense fallback={<div className="empty"><div className="spinner" /></div>}>
              <Comp win={win} />
            </Suspense>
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
