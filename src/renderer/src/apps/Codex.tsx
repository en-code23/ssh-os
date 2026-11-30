import { useEffect, useState } from 'react'
import { Bot, Download, FolderOpen, KeyRound, LogIn, LogOut, Play, RefreshCw, Settings2, Trash2 } from 'lucide-react'
import { api, shq } from '../lib/api'
import { confirm, ensureConnected, toast, useStore, Win } from '../lib/store'
import { openInEditor } from '../lib/actions'
import { useMc } from '../lib/mc/store'
import { AppIcon, Segmented, Spinner } from '../components/ui'
import { Toolbar } from '../components/Window'
import { OsGate } from '../components/OsGate'
import { Row, Section, useTaskRunner } from './minecraft/common'
import { launch } from './launch'
import { CodexChat } from './codex/Chat'

const REPO = 'openai/codex'

interface Status {
  path: string
  version: string
  arch: string
  login: string
  git: boolean
  inPath: boolean
  home: string
  /** installed as the full package (official installer) rather than a lone binary */
  packaged: boolean
}

const STATUS = `P=$(command -v codex 2>/dev/null); [ -z "$P" ] && [ -x "$HOME/.local/bin/codex" ] && P="$HOME/.local/bin/codex"
echo "$P"; echo '@@'
[ -n "$P" ] && "$P" --version 2>/dev/null | head -1; echo '@@'
uname -m; echo '@@'
[ -n "$P" ] && "$P" login status 2>&1 | head -2; echo '@@'
command -v git >/dev/null && echo yes; echo '@@'
case ":$PATH:" in *":$HOME/.local/bin:"*) echo yes;; esac; echo '@@'
echo "$HOME"; echo '@@'
[ -n "$P" ] && { [ -L "$P" ] || [ -d "$HOME/.codex/packages/standalone/current" ]; } && echo pkg`

/** Codex runs on the server: install it there and open it in a Terminal tab. */
export function Codex({ win }: { win: Win }) {
  const servers = useStore((s) => s.servers)
  const conns = useStore((s) => s.conns)
  const ssh = servers.filter((s) => s.protocol === 'ssh')
  const [hostId, setHostId] = useState<string | undefined>(() => win.serverId ?? win.props.serverId ?? ssh.find((s) => conns[s.id]?.status === 'connected')?.id ?? ssh[0]?.id)
  const connected = !!hostId && conns[hostId]?.status === 'connected'
  const [st, setSt] = useState<Status | null>(null)
  const [latest, setLatest] = useState<{ tag: string; assets: any[] } | null>(null)
  const [folder, setFolder] = useState(win.props.folder ?? '')
  const [mode, setMode] = useState<'default' | 'auto' | 'readonly'>('default')
  const [prompt, setPrompt] = useState('')
  const [apiKey, setApiKey] = useState('')
  const runner = useTaskRunner(hostId ?? '')
  const mcServers = useMc((s) => s.servers)
  const mcDirs = hostId ? (mcServers[hostId] ?? []).map((x) => x.dir) : []

  const refresh = async () => {
    if (!hostId || !connected) return
    setSt(null)
    const r = await api.exec(hostId, `sh -c ${shq(STATUS)}`)
    const [path, version, arch, login, git, inPath, home, pkg] = r.stdout.split('@@').map((x) => x.trim())
    setSt({ path, version, arch, login, git: git === 'yes', inPath: inPath === 'yes', home, packaged: pkg === 'pkg' })
    if (!folder) setFolder(home)
  }

  useEffect(() => {
    if (hostId && !connected) ensureConnected(hostId)
  }, [hostId]) // eslint-disable-line
  useEffect(() => {
    refresh()
  }, [hostId, connected]) // eslint-disable-line
  useEffect(() => {
    api.httpJson(`https://api.github.com/repos/${REPO}/releases/latest`).then((r) => setLatest({ tag: r.tag_name, assets: r.assets ?? [] })).catch(() => {})
  }, [])

  const latestVersion = latest?.tag.replace(/^rust-v|^v/, '') ?? ''
  const installedVersion = st?.version.match(/(\d+\.\d+\.\d+)/)?.[1] ?? ''
  const installed = !!st?.path
  const upToDate = installed && latestVersion && installedVersion === latestVersion
  const loggedIn = !!st?.login && /logged in/i.test(st.login) && !/not logged in/i.test(st.login)
  const codex = st?.path || '$HOME/.local/bin/codex'
  const needsRepair = installed && !!st && !st.packaged && !!st.path.includes('/.local/bin/')
  const [view, setView] = useState<'chat' | 'setup' | null>(null)
  const ready = installed && loggedIn && !needsRepair
  const shown = view ?? (ready ? 'chat' : 'setup')

  /**
   * Installs/updates Codex with OpenAI's official standalone installer (install.sh from the
   * release, checksum-verified). Since Codex 0.17x the CLI needs its full package (it runs a
   * background app-server daemon); a lone binary fails with "no complete local package".
   * The installer puts the package in ~/.codex/packages and links ~/.local/bin/codex (no sudo).
   */
  const install = async () => {
    if (!hostId || !st || !latest) return
    if (!/aarch64|arm64|x86_64|amd64/.test(st.arch)) return toast({ title: `Codex has no build for ${st.arch}`, body: 'Supported: x86_64 and arm64 (aarch64) Linux.', kind: 'error' })
    const asset = latest.assets.find((a) => a.name === 'install.sh')
    if (!asset) return toast({ title: 'The installer was not found in the latest Codex release', kind: 'error' })
    const sha = typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(asset.digest) ? asset.digest.slice(7) : ''
    if (!sha) return toast({ title: 'The installer has no checksum, so it was not run', kind: 'error' })
    if (st.path && !st.path.includes('/.local/bin/') && !(await confirm('Codex is installed system-wide', `Found ${st.path}. SSH OS will install its own copy in ~/.local/bin instead, which takes priority for this user.`, 'Continue'))) return
    const script = `set -e
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
echo "Downloading the official Codex installer (${latestVersion})…"
if command -v curl >/dev/null; then curl -fsSL -o "$T/install.sh" ${shq(asset.browser_download_url)}; else wget -q -O "$T/install.sh" ${shq(asset.browser_download_url)}; fi
if command -v sha256sum >/dev/null; then echo "${sha}  $T/install.sh" | sha256sum -c - >/dev/null; else [ "$(openssl dgst -sha256 "$T/install.sh" | sed 's/^.*= //')" = "${sha}" ]; fi
echo "Installer checksum OK"
# an older SSH OS install was a plain file; the installer replaces it with a link to the package
CODEX_NON_INTERACTIVE=true sh "$T/install.sh" --release ${shq(latestVersion)} < /dev/null
"$HOME/.local/bin/codex" --version`
    const r = await runner.run(installed ? 'Updating Codex' : 'Installing Codex', script)
    if (r.code === 0) toast({ title: `Codex ${latestVersion} installed`, body: loggedIn ? undefined : 'Next: sign in with ChatGPT or an API key.', kind: 'success' })
    setView(null)
    refresh()
  }

  const loginApiKey = async () => {
    if (!hostId || !st || !apiKey.trim()) return
    // the key goes through a private temp file (never on a command line or in shell history)
    const tmp = `${st.home}/.codex-key-${Math.random().toString(36).slice(2)}`
    try {
      await api.exec(hostId, `sh -c ${shq(`umask 077; : > ${shq(tmp)}`)}`)
      await api.fs.writeText(hostId, tmp, apiKey.trim())
      const r = await api.exec(hostId, `sh -c ${shq(`${codex} login --with-api-key < ${shq(tmp)} 2>&1; rc=$?; rm -f ${shq(tmp)}; exit $rc`)}`)
      if (r.code !== 0) throw new Error(r.stdout.trim() || 'Sign-in failed')
      setApiKey('')
      toast({ title: 'Signed in with API key', kind: 'success' })
    } catch (e: any) {
      await api.exec(hostId, `rm -f ${shq(tmp)}`).catch(() => {})
      toast({ title: 'Sign-in failed', body: e.message, kind: 'error' })
    }
    refresh()
  }

  const loginChatGPT = () => {
    if (!hostId) return
    // device-code flow works on a headless server: open the link on any device and enter the code
    launch('terminal', { serverId: hostId, forceNew: true, props: { command: `${codex} login --device-auth` } })
    toast({ title: 'Follow the steps in Terminal', body: 'Open the link it shows on your Mac, sign in, and enter the code. Then click Refresh here.' })
  }

  const logout = async () => {
    if (!hostId || !(await confirm('Sign out of Codex on this server?', undefined, 'Sign Out'))) return
    await api.exec(hostId, `sh -c ${shq(`${codex} logout`)}`)
    refresh()
  }

  const uninstall = async () => {
    if (!hostId || !(await confirm('Uninstall Codex?', 'Removes ~/.local/bin/codex and the installed Codex packages. Your settings and sign-in in ~/.codex are kept.', 'Uninstall', true))) return
    await api.exec(hostId, `sh -c ${shq('"$HOME/.local/bin/codex" app-server daemon stop >/dev/null 2>&1; rm -f "$HOME/.local/bin/codex" "$HOME/.local/bin/codex-code-mode-host"; rm -rf "$HOME/.codex/packages/standalone"')}`)
    refresh()
  }

  const open = () => {
    if (!hostId) return
    const flags = mode === 'auto' ? ' --full-auto' : mode === 'readonly' ? ' --sandbox read-only' : ''
    const cmd = `${codex}${flags}${prompt.trim() ? ' ' + shq(prompt.trim()) : ''}`
    launch('terminal', { serverId: hostId, forceNew: true, props: { cwd: folder || st?.home, command: cmd } })
  }

  const editConfig = async () => {
    if (!hostId || !st) return
    await api.exec(hostId, `mkdir -p "$HOME/.codex" && touch "$HOME/.codex/config.toml"`)
    openInEditor(hostId, `${st.home}/.codex/config.toml`)
  }

  return (
    <>
      <Toolbar>
        <div style={{ width: 84 }} />
        <div className="toolbar-title" style={{ flex: 1 }}>Codex</div>
        {ready && <Segmented value={shown} onChange={(v) => setView(v)} options={[{ value: 'chat', label: 'Chat' }, { value: 'setup', label: 'Setup' }]} />}
        <select className="select" style={{ width: 200 }} value={hostId ?? ''} onChange={(e) => { setHostId(e.target.value); setSt(null); setFolder(''); setView(null) }}>
          {ssh.length === 0 && <option value="">No SSH servers</option>}
          {ssh.map((s) => <option key={s.id} value={s.id}>{conns[s.id]?.status === 'connected' ? '● ' : '○ '}{s.name}</option>)}
        </select>
        <button className="tb-btn" title="Refresh" onClick={refresh}><RefreshCw size={15} /></button>
      </Toolbar>
      <OsGate hostId={hostId} allow={['linux', 'macos', 'unix']} app="Codex" why="The app installs and runs Codex with Unix shell scripts.">
      {hostId && connected && st && shown === 'chat' && ready ? (
        <div className="grow" style={{ minHeight: 0 }}>
          <CodexChat key={hostId} hostId={hostId} codexPath={st.path} home={st.home} folders={mcDirs} startFolder={win.props.folder} onSetup={() => setView('setup')} />
        </div>
      ) : (
      <div className="grow scroll pad" style={{ maxWidth: 760, width: '100%', margin: '0 auto' }}>
        {!hostId ? (
          <div className="empty"><h3>Add an SSH server first</h3><button className="btn" onClick={() => launch('servers')}>Open Servers</button></div>
        ) : !connected || !st ? (
          <div className="empty"><Spinner size={22} /></div>
        ) : (
          <>
            <div className="row" style={{ gap: 14, marginBottom: 18 }}>
              <AppIcon id="codex" icon={Bot} bg="#15171c" size={52} />
              <div className="grow">
                <div style={{ fontSize: 18, fontWeight: 700 }}>Codex on {servers.find((s) => s.id === hostId)?.name}</div>
                <div className="small muted">OpenAI’s coding agent, running on the server: it reads and edits files in a folder you choose and runs commands there.</div>
              </div>
            </div>

            <Section title="Installation">
              <Row label={installed ? `Codex ${installedVersion || st.version}` : 'Not installed'} sub={installed ? st.path : `Installs to ~/.local/bin/codex (no sudo). ${st.arch}`}>
                {installed && upToDate && !needsRepair && <span className="badge" style={{ color: 'var(--green)' }}>Up to date</span>}
                {latestVersion && needsRepair && upToDate && (
                  <button className="btn primary" disabled={runner.busy} onClick={install} title="Reinstalls Codex as the full package (needed for chats and the terminal interface)"><Download size={12} /> Repair Installation</button>
                )}
                {latestVersion && (!installed || !upToDate) && (
                  <button className="btn primary" disabled={runner.busy} onClick={install}><Download size={12} /> {installed ? `Update to ${latestVersion}` : `Install ${latestVersion}`}</button>
                )}
                {installed && st.path.includes('/.local/bin/') && <button className="tb-btn" title="Uninstall" onClick={uninstall}><Trash2 size={14} /></button>}
              </Row>
              {needsRepair && <div className="small" style={{ color: 'var(--orange)', padding: '4px 0 8px' }}>This copy of Codex was installed by an older SSH OS as a single file. Newer Codex versions need the full package; Repair or Update reinstalls it with OpenAI's official installer (your sign-in and settings are kept).</div>}
              {installed && !st.inPath && <div className="small muted" style={{ padding: '4px 0 8px' }}>~/.local/bin was added to your PATH for new shells; SSH OS calls Codex by its full path meanwhile.</div>}
              {!st.git && <div className="small" style={{ color: 'var(--orange)', padding: '4px 0 8px' }}>git isn’t installed. Codex works best inside a git repository so you can review and undo its changes (sudo apt install git).</div>}
            </Section>

            {installed && (
              <Section title="Account">
                <Row label={loggedIn ? 'Signed in' : 'Not signed in'} sub={st.login || undefined}>
                  {loggedIn ? <button className="btn" onClick={logout}><LogOut size={12} /> Sign Out</button> : <button className="btn primary" onClick={loginChatGPT}><LogIn size={12} /> Sign in with ChatGPT</button>}
                </Row>
                {!loggedIn && (
                  <Row label="Or use an API key" help="An OpenAI API key (sk-…). It is sent to the server over SSH and stored by Codex in ~/.codex; usage is billed to that key.">
                    <input className="input" type="password" placeholder="sk-…" style={{ width: 220 }} value={apiKey} onChange={(e) => setApiKey(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loginApiKey()} />
                    <button className="btn" disabled={!apiKey.trim()} onClick={loginApiKey}><KeyRound size={12} /> Use Key</button>
                  </Row>
                )}
              </Section>
            )}

            {installed && (
              <Section title="Codex in the Terminal" help="Codex's own full-screen terminal interface. The Chat tab offers the same in a window.">
                <Row label="Folder" help="Codex works inside this folder: it can read and change files there. Use a git repository so you can review its changes.">
                  <input className="input mono" style={{ width: 300 }} value={folder} onChange={(e) => setFolder(e.target.value)} list="codex-folders" />
                  <datalist id="codex-folders">{[st.home, ...mcDirs].map((d) => <option key={d} value={d} />)}</datalist>
                  <button className="tb-btn" title="Open folder in Finder" onClick={() => launch('finder', { serverId: hostId, forceNew: true, props: { path: folder || st.home } })}><FolderOpen size={14} /></button>
                </Row>
                <Row label="Permissions" help="Default: Codex asks before running commands. Full auto: it can edit files in the folder and run commands without asking (sandboxed to the folder). Read only: it can look but not change anything.">
                  <Segmented value={mode} onChange={setMode} options={[{ value: 'default', label: 'Ask first' }, { value: 'auto', label: 'Full auto' }, { value: 'readonly', label: 'Read only' }]} />
                </Row>
                <Row label="First message (optional)">
                  <input className="input" style={{ width: 340 }} placeholder="e.g. Explain this project" value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && open()} />
                </Row>
                <div className="row" style={{ justifyContent: 'flex-end', padding: '8px 0' }}>
                  <button className="btn" onClick={editConfig}><Settings2 size={12} /> Edit config.toml</button>
                  <button className="btn primary lg" onClick={open}><Play size={13} /> Open Codex</button>
                </div>
              </Section>
            )}
          </>
        )}
      </div>
      )}
      {runner.el}
      </OsGate>
    </>
  )
}
