import { useEffect, useRef, useState } from 'react'
import { Terminal as XTerm, ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { Fingerprint, Plus, ScanFace, X } from 'lucide-react'
import { api, isMac, uid } from '../lib/api'
import { closeWindow, confirm, ensureConnected, updateWindow, useStore, Win } from '../lib/store'
import { useWinAction } from '../components/Window'
import { useMenu } from '../components/ui'
import { isTouch } from '../lib/platform'

const THEMES: Record<string, ITheme> = {
  dark: { background: '#1e1e1e', foreground: '#e6e6e6', cursor: '#e6e6e6', selectionBackground: 'rgba(120,150,255,.35)', black: '#000000', red: '#ff5f57', green: '#5af78e', yellow: '#f3f99d', blue: '#57c7ff', magenta: '#ff6ac1', cyan: '#9aedfe', white: '#f1f1f0', brightBlack: '#686868', brightRed: '#ff5c57', brightGreen: '#5af78e', brightYellow: '#f3f99d', brightBlue: '#57c7ff', brightMagenta: '#ff6ac1', brightCyan: '#9aedfe', brightWhite: '#ffffff' },
  light: { background: '#ffffff', foreground: '#1d1d1f', cursor: '#1d1d1f', selectionBackground: 'rgba(0,122,255,.25)', black: '#000000', red: '#c91b00', green: '#00a600', yellow: '#a68b00', blue: '#0225c7', magenta: '#c930c7', cyan: '#00a6b2', white: '#bfbfbf', brightBlack: '#686868', brightRed: '#ff6e67', brightGreen: '#3fc43f', brightYellow: '#b3a100', brightBlue: '#3456ff', brightMagenta: '#f75ff5', brightCyan: '#00c5c7', brightWhite: '#ffffff' },
  ocean: { background: '#0f1b2d', foreground: '#c8d3f5', cursor: '#82aaff', selectionBackground: 'rgba(130,170,255,.3)', black: '#1b1d2b', red: '#ff757f', green: '#c3e88d', yellow: '#ffc777', blue: '#82aaff', magenta: '#c099ff', cyan: '#86e1fc', white: '#828bb8', brightBlack: '#444a73', brightRed: '#ff757f', brightGreen: '#c3e88d', brightYellow: '#ffc777', brightBlue: '#82aaff', brightMagenta: '#c099ff', brightCyan: '#86e1fc', brightWhite: '#c8d3f5' },
  solarized: { background: '#002b36', foreground: '#93a1a1', cursor: '#93a1a1', selectionBackground: 'rgba(147,161,161,.3)', black: '#073642', red: '#dc322f', green: '#859900', yellow: '#b58900', blue: '#268bd2', magenta: '#d33682', cyan: '#2aa198', white: '#eee8d5', brightBlack: '#586e75', brightRed: '#cb4b16', brightGreen: '#93a1a1', brightYellow: '#839496', brightBlue: '#839496', brightMagenta: '#6c71c4', brightCyan: '#93a1a1', brightWhite: '#fdf6e3' },
}

function useTermTheme(): ITheme {
  const t = useStore((s) => s.settings.terminalTheme)
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const o = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')))
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => o.disconnect()
  }, [])
  if (t === 'auto') return dark ? THEMES.dark : THEMES.light
  return THEMES[t]
}

interface Tab {
  id: string
  serverId: string
  title: string
  cwd?: string
  command?: string
}

function TermView({ tab, active, onTitle, onExit }: { tab: Tab; active: boolean; onTitle: (t: string) => void; onExit: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const term = useRef<XTerm | null>(null)
  const fit = useRef<FitAddon | null>(null)
  const theme = useTermTheme()
  const fontSize = useStore((s) => s.settings.terminalFontSize)
  const [state, setState] = useState<'connecting' | 'open' | 'exited' | 'error'>('connecting')
  const touch = isTouch()
  const [ctrl, setCtrl] = useState(false)
  const ctrlRef = useRef(false)
  const [err, setErr] = useState('')
  const [session, setSession] = useState(tab.id)
  const [line, setLine] = useState('')
  // sudo asking for a password: offer to type the saved one after Touch ID / Face ID / Windows Hello
  const [sudoAsk, setSudoAsk] = useState(false)
  const [sudoInfo, setSudoInfo] = useState<{ method: string; saved: boolean; login: boolean } | null>(null)
  const [sudoEdit, setSudoEdit] = useState(false)
  const [sudoPw, setSudoPw] = useState('')
  const [sudoBusy, setSudoBusy] = useState(false)
  const [sudoError, setSudoError] = useState('')
  const filledAt = useRef(0)
  const tail = useRef('')
  const [sudoPrompt, setSudoPrompt] = useState('')
  // the last command line the user sent: the sudo bar only appears right after a sudo/su command,
  // so text that merely looks like a prompt (e.g. in a log file) cannot trigger it
  const lastCmd = useRef({ text: tab.command ?? '', at: tab.command ? Date.now() : 0 })
  const composeRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const t = new XTerm({
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'Menlo, monospace',
      fontSize,
      cursorBlink: true,
      allowProposedApi: true,
      macOptionIsMeta: true,
      scrollback: 10000,
      theme,
    })
    const f = new FitAddon()
    t.loadAddon(f)
    t.loadAddon(new WebLinksAddon((_e, uri) => api.openExternal(uri)))
    t.open(host.current!)
    // draw with the GPU: much faster than the DOM renderer for output and typing; falls back on its own
    try {
      const gl = new WebglAddon()
      gl.onContextLoss(() => gl.dispose())
      t.loadAddon(gl)
    } catch { /* no WebGL: keep the DOM renderer */ }
    term.current = t
    fit.current = f
    requestAnimationFrame(() => {
      try { f.fit() } catch { /* hidden */ }
    })

    const sid = session
    let disposed = false
    const offData = api.on('term:data', (p: { id: string; data: string }) => {
      if (p.id !== sid) return
      t.write(p.data)
      // keep the end of the output (without colors) to notice a password prompt
      if (Date.now() - filledAt.current < 15000 && /Sorry, try again|incorrect password|Authentication failure/i.test(p.data)) {
        filledAt.current = 0
        setSudoError('sudo did not accept the saved password. Type the right one; it is checked before it is saved.')
        setSudoEdit(true)
        setSudoInfo((i) => (i ? { ...i, saved: false } : i))
      }
      tail.current = (tail.current + p.data.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')).slice(-240)
      const last = (tail.current.split(/\r?\n|\r/).pop() ?? '').trim()
      const looksLikePrompt = /^(\[sudo\] password for [^:]*|Password|Password for [^:]*|\[sudo\] Password)\s*:$/i.test(last)
      const afterSudo = /(^|[\s;&|(])(sudo|su)(\s|$)/.test(lastCmd.current.text) && Date.now() - lastCmd.current.at < 120000
      setSudoAsk(looksLikePrompt && afterSudo)
      if (looksLikePrompt) setSudoPrompt(last)
    })
    const offExit = api.on('term:exit', (p: { id: string }) => {
      if (p.id !== sid || disposed) return
      setState('exited')
      t.write('\r\n\x1b[90m[Process completed]\x1b[0m\r\n')
      onExit()
    })
    if (!isMac) {
      // Windows/Linux: Ctrl+C copies when text is selected (else sends ^C); Ctrl+V / Ctrl+Shift+V paste
      t.attachCustomKeyEventHandler((ev) => {
        if (ev.type !== 'keydown' || !ev.ctrlKey) return true
        const k = ev.key.toLowerCase()
        if (k === 'c' && (ev.shiftKey || t.hasSelection())) {
          api.copyText(t.getSelection())
          t.clearSelection()
          return false
        }
        if (k === 'v') {
          navigator.clipboard.readText().then((txt) => txt && t.paste(txt)).catch(() => {})
          return false
        }
        return true
      })
    }
    t.onData((d) => {
      if (d.includes('\r')) setSudoAsk(false)
      // Enter: remember the command line as shown on screen (covers typing, paste, ↑ history, Tab completion)
      if (d === '\r') {
        const b = t.buffer.active
        let y = b.baseY + b.cursorY
        let text = b.getLine(y)?.translateToString(true) ?? ''
        while (y > 0 && b.getLine(y)?.isWrapped) { y--; text = (b.getLine(y)?.translateToString(true) ?? '') + text }
        lastCmd.current = { text: text.slice(-500), at: Date.now() }
      }
      // touch key bar: a sticky Ctrl turns the next letter into its control character
      if (ctrlRef.current && d.length === 1) {
        const c = d.toUpperCase().charCodeAt(0)
        if (c >= 64 && c <= 95) d = String.fromCharCode(c - 64)
        ctrlRef.current = false
        setCtrl(false)
      }
      api.term.write(sid, d)
    })
    t.onResize(({ cols, rows }) => api.term.resize(sid, cols, rows))
    t.onTitleChange((title) => onTitle(title))

    ;(async () => {
      if (!(await ensureConnected(tab.serverId))) {
        setState('error')
        setErr('Not connected')
        return
      }
      try {
        await api.term.open(tab.serverId, sid, t.cols, t.rows, tab.cwd)
        if (!disposed) setState('open')
        if (tab.command && sid === tab.id) setTimeout(() => api.term.write(sid, tab.command + '\n'), 400)
      } catch (e: any) {
        setState('error')
        setErr(e.message)
      }
    })()

    const ro = new ResizeObserver(() => {
      if (host.current?.offsetParent) {
        try { f.fit() } catch { /* ignore */ }
      }
    })
    ro.observe(host.current!)
    return () => {
      disposed = true
      ro.disconnect()
      offData()
      offExit()
      api.term.close(sid)
      t.dispose()
    }
  }, [session]) // eslint-disable-line

  useEffect(() => {
    if (term.current) term.current.options.theme = theme
  }, [theme])
  useEffect(() => {
    if (term.current) {
      term.current.options.fontSize = fontSize
      try { fit.current?.fit() } catch { /* ignore */ }
    }
  }, [fontSize])
  useEffect(() => {
    if (active) {
      requestAnimationFrame(() => {
        try { fit.current?.fit() } catch { /* ignore */ }
        term.current?.focus()
      })
    }
  }, [active])

  // keys from the bar go to the shell; focus stays where the user is typing (input line or terminal)
  const key = (seq: string) => { api.term.write(session, seq); if (document.activeElement !== composeRef.current) term.current?.focus() }
  useEffect(() => {
    if (sudoAsk && !sudoInfo) api.sudo.info(tab.serverId).then(setSudoInfo).catch(() => {})
    if (!sudoAsk && !filledAt.current) { setSudoPw('') }
  }, [sudoAsk]) // eslint-disable-line
  const sudoFill = async (savePw?: string) => {
    setSudoBusy(true)
    setSudoError('')
    try {
      if (savePw) {
        // checked with sudo on the server first, so a typo is never saved
        const r = await api.sudo.save(tab.serverId, savePw)
        if (!r.ok) {
          setSudoError(/incorrect|sorry|try again|password/i.test(r.message) || !r.message ? 'That password was not accepted by sudo. Nothing was saved.' : r.message)
          return
        }
        setSudoInfo((i) => (i ? { ...i, saved: true } : i))
        setSudoPw('')
        setSudoEdit(false)
      }
      if (await api.sudo.fill(tab.serverId, session, sudoPrompt)) { filledAt.current = Date.now(); setSudoAsk(false); tail.current = '' }
    } catch (e: any) {
      if (String(e.message).includes('NO_PASSWORD')) setSudoEdit(true)
      else setSudoError(String(e.message || e))
    } finally {
      setSudoBusy(false)
      if (document.activeElement !== composeRef.current && !document.activeElement?.closest('.term-sudo')) term.current?.focus()
    }
  }
  const sendLine = (e: React.FormEvent) => {
    e.preventDefault()
    lastCmd.current = { text: line, at: Date.now() }
    api.term.write(session, line + '\r')
    setLine('')
  }
  const onCompose = (v: string) => {
    // sticky Ctrl + a letter typed in the input line sends the control character
    if (ctrlRef.current && v.length === line.length + 1) {
      const c = v.slice(-1).toUpperCase().charCodeAt(0)
      ctrlRef.current = false
      setCtrl(false)
      if (c >= 64 && c <= 95) { api.term.write(session, String.fromCharCode(c - 64)); return }
    }
    setLine(v)
  }
  return (
    <div className="term-host" data-sid={session} style={{ display: active ? (touch ? 'flex' : 'block') : 'none', flexDirection: 'column', background: theme.background }}>
      <div ref={host} style={{ height: touch ? undefined : '100%', flex: touch ? 1 : undefined, minHeight: 0 }} />
      {sudoAsk && state === 'open' && sudoInfo && (
        <div className={`term-sudo ${touch ? 'inline' : ''}`} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('input')) e.preventDefault() }}>
          {sudoInfo.login && !sudoInfo.saved && !sudoEdit ? (
            <>
              <span className="term-sudo-text">Password requested</span>
              <button className="btn primary" disabled={sudoBusy} onClick={async () => {
                if (!(await confirm('Use the login password for sudo?', `SSH OS saves the login password of this server as its sudo password (in the Keychain) and types it when sudo asks, after ${sudoInfo.method === 'password' ? 'you confirm with your device password' : sudoInfo.method}.`, 'Use Login Password'))) return
                setSudoBusy(true)
                const r = await api.sudo.useLogin(tab.serverId).catch((e) => ({ ok: false, message: String(e.message || e) }))
                setSudoBusy(false)
                if (r.ok) { setSudoInfo({ ...sudoInfo, saved: true }); sudoFill() }
                else { setSudoError('sudo does not accept the login password on this server. Type the sudo password instead.'); setSudoEdit(true) }
              }}>Use Login Password…</button>
              <button className="btn" onClick={() => setSudoEdit(true)}>Other…</button>
            </>
          ) : sudoInfo.saved && !sudoEdit ? (
            <>
              <span className="term-sudo-text" title={sudoPrompt}>Password requested</span>
              <button className="btn primary" disabled={sudoBusy} onClick={() => sudoFill()}>
                {sudoInfo.method === 'Face ID' ? <ScanFace size={13} /> : <Fingerprint size={13} />} Enter with {sudoInfo.method === 'password' ? (isMac ? 'Mac Password' : 'Saved Password') : sudoInfo.method}
              </button>
              <button className="btn" onClick={() => setSudoEdit(true)} title="Save a different sudo password">Change</button>
            </>
          ) : (
            <form className="row" style={{ gap: 6, flex: 1, minWidth: 0 }} onSubmit={(e) => { e.preventDefault(); if (sudoPw) sudoFill(sudoPw) }}>
              <input className="input" type="password" autoFocus placeholder="sudo password" value={sudoPw} onChange={(e) => setSudoPw(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
              <button className="btn primary" disabled={!sudoPw || sudoBusy}>Save & Enter</button>
            </form>
          )}
          <button className="tb-btn" title="Dismiss" onClick={() => setSudoAsk(false)}><X size={13} /></button>
          {sudoError && <div className="term-sudo-note" style={{ color: 'var(--red)' }}>{sudoError}</div>}
          {sudoEdit && !sudoError && <div className="term-sudo-note">Saved in the Keychain. Next time SSH OS asks for {sudoInfo.method === 'password' ? 'your device password' : sudoInfo.method} and types it for you.</div>}
        </div>
      )}
      {touch && (
        <form className="term-compose" onSubmit={sendLine}>
          <input
            ref={composeRef}
            value={line}
            onChange={(e) => onCompose(e.target.value)}
            placeholder="Type a command…"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="send"
            aria-label="Command"
          />
          <button type="submit" aria-label="Send">↵</button>
        </form>
      )}
      {touch && (
        <div className="term-keys" onPointerDown={(e) => e.preventDefault()}>
          <button onClick={() => key('\x1b')}>esc</button>
          <button onClick={() => key('\t')}>tab</button>
          <button className={ctrl ? 'on' : ''} onClick={() => { ctrlRef.current = !ctrlRef.current; setCtrl(ctrlRef.current); if (document.activeElement !== composeRef.current) term.current?.focus() }}>ctrl</button>
          <button onClick={() => key('\x03')}>^C</button>
          <button onClick={() => key('\x1b[D')}>←</button>
          <button onClick={() => key('\x1b[B')}>↓</button>
          <button onClick={() => key('\x1b[A')}>↑</button>
          <button onClick={() => key('\x1b[C')}>→</button>
          <button onClick={() => key('|')}>|</button>
          <button onClick={() => key('/')}>/</button>
          <button onClick={() => key('-')}>-</button>
          <button onClick={() => key('~')}>~</button>
          <button onClick={() => navigator.clipboard.readText().then((t) => t && key(t)).catch(() => {})}>paste</button>
        </div>
      )}
      {(state === 'connecting' || state === 'error') && (
        <div className="term-overlay">
          {state === 'connecting' ? <div className="spinner" /> : <div>{err}</div>}
        </div>
      )}
      {state === 'exited' && (
        <div style={{ position: 'absolute', right: 14, bottom: 12 }}>
          <button className="btn" onClick={() => { setState('connecting'); setSession(uid()) }}>Reconnect</button>
        </div>
      )}
    </div>
  )
}

export function Terminal({ win }: { win: Win }) {
  const servers = useStore((s) => s.servers)
  const theme = useTermTheme()
  const [tabs, setTabs] = useState<Tab[]>(() => [{ id: uid(), serverId: win.serverId!, title: '', cwd: win.props.cwd, command: win.props.command }])
  const [active, setActive] = useState(tabs[0].id)
  const menu = useMenu()

  const name = (id: string) => servers.find((s) => s.id === id)
  const addTab = (serverId = tabs.find((t) => t.id === active)?.serverId ?? win.serverId!) => {
    const t = { id: uid(), serverId, title: '' }
    setTabs((ts) => [...ts, t])
    setActive(t.id)
  }
  const closeTab = (id: string) => {
    const rest = tabs.filter((t) => t.id !== id)
    if (!rest.length) return closeWindow(win.id)
    setTabs(rest)
    if (active === id) setActive(rest[rest.length - 1].id)
  }

  useWinAction(win.id, (a) => {
    if (a === 'new-tab') addTab()
  })

  const activeTab = tabs.find((t) => t.id === active)
  useEffect(() => {
    if (!activeTab) return
    const s = name(activeTab.serverId)
    updateWindow(win.id, {
      serverId: activeTab.serverId,
      title: activeTab.title || (s ? `${s.username}@${s.host}` : 'Terminal'),
    })
  }, [active, activeTab?.title]) // eslint-disable-line

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: theme.background }}>
      <div className="term-tabs">
          {tabs.map((t) => {
            const s = name(t.serverId)
            return (
              <div key={t.id} className={`term-tab ${t.id === active ? 'on' : ''}`} onMouseDown={() => setActive(t.id)}>
                <button className="x" onMouseDown={(e) => e.stopPropagation()} onClick={() => closeTab(t.id)}>
                  <X size={11} />
                </button>
                <span className="status-dot connected" style={{ background: s?.color, boxShadow: 'none' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title || s?.name}</span>
              </div>
            )
          })}
          <button
            className="tb-btn"
            style={{ height: 30, borderRadius: 0, width: 34 }}
            title="New Tab (⌘T) — right-click to choose server"
            onClick={() => addTab()}
            onContextMenu={(e) =>
              menu.open(e, [
                { header: 'New Tab on…' },
                ...servers.filter((s) => s.protocol === 'ssh').map((s) => ({ label: s.name, onClick: () => ensureConnected(s.id).then((ok) => ok && addTab(s.id)) })),
              ])
            }
          >
            <Plus size={15} />
          </button>
      </div>
      {tabs.map((t) => (
        <TermView
          key={t.id}
          tab={t}
          active={t.id === active}
          onTitle={(title) => setTabs((ts) => ts.map((x) => (x.id === t.id ? { ...x, title } : x)))}
          onExit={() => {}}
        />
      ))}
      {menu.el}
    </div>
  )
}
