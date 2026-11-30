import { useEffect, useRef, useState } from 'react'
import { Check, Download, FolderOpen, History, LogIn, LogOut, Pencil, Play, Plus, RefreshCw, Search, Trash2, UserRound } from 'lucide-react'
import { api, shq } from '../lib/api'
import { confirm, ensureConnected, prompt, toast, useStore, Win } from '../lib/store'
import { useMc } from '../lib/mc/store'
import { AppIcon, Segmented, Spinner, Switch } from '../components/ui'
import { Toolbar } from '../components/Window'
import { OsGate } from '../components/OsGate'
import { Row, Section, useTaskRunner } from './minecraft/common'
import { launch } from './launch'
import { claudeHistory, type ClaudeSession } from '../lib/web/sites'

/**
 * Claude Code on an SSH server: install/update it with Anthropic's installer, keep several
 * accounts side by side (each one is its own CLAUDE_CONFIG_DIR) and switch between them.
 *
 * Server files:
 *   ~/.sshos/claude/accounts.json  [{ id, name, dir }]   ('' = the default ~/.claude)
 *   ~/.sshos/claude/active         config dir of the active account ('' = default)
 * A marked block in ~/.bashrc and ~/.profile exports CLAUDE_CONFIG_DIR from that file, so
 * `claude` typed in any terminal uses the active account too.
 */

interface Account { id: string; name: string; dir: string }
interface AccountStatus { loggedIn: boolean; email?: string; plan?: string; org?: string; method?: string }
interface Status { path: string; version: string; home: string; latest: string; git: boolean }

const BASE = '$HOME/.sshos/claude'
const MODES = [
  { value: 'manual', label: 'Ask first', help: 'Claude asks before editing files or running commands (the default).' },
  { value: 'acceptEdits', label: 'Accept edits', help: 'Edits files in the folder without asking; still asks before running commands.' },
  { value: 'plan', label: 'Plan', help: 'Reads and plans only. Nothing is changed until you approve the plan.' },
  { value: 'auto', label: 'Auto', help: 'Claude decides which actions are safe to run without asking.' },
  { value: 'bypassPermissions', label: 'No limits', help: 'Never asks. Claude can change anything your user can. Only for trusted tasks.' },
] as const
type Mode = (typeof MODES)[number]['value']

const SHELL_BLOCK = `# >>> SSH OS: Claude Code account >>>
[ -f "$HOME/.sshos/claude/active" ] && { _sshos_cc=$(cat "$HOME/.sshos/claude/active"); [ -n "$_sshos_cc" ] && export CLAUDE_CONFIG_DIR="$_sshos_cc"; unset _sshos_cc; }
# <<< SSH OS: Claude Code account <<<`

/** Environment prefix for an account. The default one clears CLAUDE_CONFIG_DIR, which login shells
 *  export for the active account, so it really uses ~/.claude. */
const envFor = (a: Account) => (a.dir ? `CLAUDE_CONFIG_DIR=${shq(a.dir)} ` : 'env -u CLAUDE_CONFIG_DIR ')

export function ClaudeCode({ win }: { win: Win }) {
  const servers = useStore((s) => s.servers)
  const conns = useStore((s) => s.conns)
  const ssh = servers.filter((s) => s.protocol === 'ssh')
  const [hostId, setHostId] = useState<string | undefined>(() => win.serverId ?? win.props.serverId ?? ssh.find((s) => conns[s.id]?.status === 'connected')?.id ?? ssh[0]?.id)
  const connected = !!hostId && conns[hostId]?.status === 'connected'
  const [st, setSt] = useState<Status | null>(null)
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [active, setActive] = useState('')
  const [astatus, setAstatus] = useState<Record<string, AccountStatus | 'loading'>>({})
  const [folder, setFolder] = useState<string>(win.props.folder ?? '')
  const [mode, setMode] = useState<Mode>('manual')
  const [cont, setCont] = useState(false)
  const [first, setFirst] = useState('')
  const runner = useTaskRunner(hostId ?? '')
  const mcServers = useMc((s) => s.servers)
  const mcDirs = hostId ? (mcServers[hostId] ?? []).map((x) => x.dir) : []

  const exec = (cmd: string, timeout?: number) => api.exec(hostId!, `sh -c ${shq(cmd)}`, timeout)

  const refresh = async () => {
    if (!hostId || !connected) return
    setSt(null)
    const r = await exec(`P=$(command -v claude 2>/dev/null); [ -z "$P" ] && [ -x "$HOME/.local/bin/claude" ] && P="$HOME/.local/bin/claude"
echo "$P"; echo '@@'; [ -n "$P" ] && "$P" --version 2>/dev/null | head -1; echo '@@'; echo "$HOME"; echo '@@'
(curl -fsSL --max-time 10 https://downloads.claude.ai/claude-code-releases/latest 2>/dev/null || wget -qO- --timeout=10 https://downloads.claude.ai/claude-code-releases/latest 2>/dev/null) | head -c 40; echo '@@'
command -v git >/dev/null && echo yes; echo '@@'
cat ${BASE}/accounts.json 2>/dev/null; echo '@@'; cat ${BASE}/active 2>/dev/null`)
    const [path, version, home, latest, git, accJson, act] = r.stdout.split('@@').map((x) => x.trim())
    setSt({ path, version: version.match(/\d+\.\d+\.\d+/)?.[0] ?? '', home, latest: /^\d+\.\d+\.\d+$/.test(latest) ? latest : '', git: git === 'yes' })
    if (!folder) setFolder(home)
    let list: Account[] = []
    try { list = JSON.parse(accJson) } catch { /* first run */ }
    if (!list.some((a) => a.id === 'default')) list = [{ id: 'default', name: 'Default', dir: '' }, ...list]
    setAccounts(list)
    setActive(act)
    if (path) loadStatuses(list, path)
  }

  const loadStatuses = async (list: Account[], path = st?.path ?? '', quiet = false) => {
    if (!quiet) setAstatus(Object.fromEntries(list.map((a) => [a.id, 'loading'])))
    const r = await exec(list.map((a) => `echo "@@${a.id}"; ${envFor(a)}${shq(path)} auth status --json 2>/dev/null | head -c 4000`).join('\n'), 60000)
    const next: Record<string, AccountStatus> = {}
    for (const part of r.stdout.split('@@').slice(1)) {
      const nl = part.indexOf('\n')
      const id = part.slice(0, nl).trim()
      let j: any = {}
      try { j = JSON.parse(part.slice(nl + 1)) } catch { /* not signed in / old version */ }
      next[id] = {
        loggedIn: !!j.loggedIn,
        email: j.email ?? j.emailAddress ?? j.account?.email,
        plan: j.subscriptionType ?? j.plan ?? j.account?.subscriptionType,
        org: j.orgName ?? j.organization ?? j.account?.organizationName,
        method: j.authMethod,
      }
    }
    setAstatus(next)
    return next
  }

  // Re-check sign-in by itself: while a sign-in is in progress, and whenever the window gets focus again.
  const [waitingFor, setWaitingFor] = useState<string | null>(null)
  const lastCheck = useRef(0)
  const latest = useRef({ accounts, path: st?.path ?? '' })
  latest.current = { accounts, path: st?.path ?? '' }
  useEffect(() => {
    if (!waitingFor) return
    let stop = false
    const started = Date.now()
    const tick = async () => {
      if (stop) return
      const { accounts: list, path } = latest.current
      if (list && path) {
        const next = await loadStatuses(list, path, true).catch(() => undefined)
        if (next?.[waitingFor]?.loggedIn) {
          const a = list.find((x) => x.id === waitingFor)
          toast({ title: `Signed in${a ? ` to “${a.name}”` : ''}`, body: next[waitingFor].email, kind: 'success' })
          setWaitingFor(null)
          return
        }
      }
      if (Date.now() - started > 10 * 60_000) return setWaitingFor(null)
      setTimeout(tick, 4000)
    }
    const t = setTimeout(tick, 4000)
    return () => { stop = true; clearTimeout(t) }
  }, [waitingFor]) // eslint-disable-line
  useEffect(() => {
    const onFocus = () => {
      const { accounts: list, path } = latest.current
      if (list && path && connected) loadStatuses(list, path, true).catch(() => {})
    }
    window.addEventListener('focus', onFocus)
    window.addEventListener('pointerdown', onFocusOnce)
    function onFocusOnce(e: Event) {
      // focusing this app window inside SSH OS (e.g. coming back from the Terminal tab)
      if ((e.target as HTMLElement)?.closest?.(`[data-win="${win.id}"]`) && Date.now() - lastCheck.current > 5000) {
        lastCheck.current = Date.now()
        onFocus()
      }
    }
    return () => { window.removeEventListener('focus', onFocus); window.removeEventListener('pointerdown', onFocusOnce) }
  }, [connected]) // eslint-disable-line

  useEffect(() => { if (hostId && !connected) ensureConnected(hostId) }, [hostId]) // eslint-disable-line
  useEffect(() => { refresh() }, [hostId, connected]) // eslint-disable-line

  const installed = !!st?.path
  const upToDate = installed && !!st?.latest && st.version === st.latest
  const activeAcc = accounts?.find((a) => a.dir === active) ?? accounts?.[0]

  const install = async () => {
    const r = await runner.run(installed ? 'Updating Claude Code' : 'Installing Claude Code', `set -e
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
echo "Downloading Anthropic's installer (it checks the Claude Code download against the release checksum)…"
if command -v curl >/dev/null; then curl -fsSL https://claude.ai/install.sh -o "$T/install.sh"; else wget -qO "$T/install.sh" https://claude.ai/install.sh; fi
head -1 "$T/install.sh" | grep -q '^#!' || { echo "The installer download looks wrong"; exit 2; }
bash "$T/install.sh" < /dev/null
for f in "$HOME/.profile" "$HOME/.bashrc"; do
  [ -f "$f" ] || [ "$f" = "$HOME/.profile" ] || continue
  grep -qs '.local/bin' "$f" || { printf '\\n# added by SSH OS for Claude Code\\nexport PATH="$HOME/.local/bin:$PATH"\\n' >> "$f"; echo "Added ~/.local/bin to PATH in $(basename "$f")"; }
done
"$HOME/.local/bin/claude" --version`)
    if (r.code === 0) toast({ title: 'Claude Code is installed', body: 'Next: sign in to an account.', kind: 'success' })
    refresh()
  }

  const uninstall = async () => {
    if (!(await confirm('Uninstall Claude Code?', 'Removes the claude command and its downloaded versions. Accounts, settings and conversation history are kept.', 'Uninstall', true))) return
    await exec('rm -f "$HOME/.local/bin/claude"; rm -rf "$HOME/.local/share/claude"')
    refresh()
  }

  const saveAccounts = async (list: Account[]) => {
    await exec(`mkdir -p ${BASE} && chmod 700 "$HOME/.sshos" ${BASE}`)
    await api.fs.writeText(hostId!, `${st!.home}/.sshos/claude/accounts.json`, JSON.stringify(list.filter((a) => a.id !== 'default' || a.name !== 'Default'), null, 2))
    setAccounts(list)
  }

  /** writes the active account and makes sure login shells pick it up */
  const switchTo = async (a: Account) => {
    const r = await exec(`mkdir -p ${BASE} && printf '%s' ${shq(a.dir)} > ${BASE}/active
for f in "$HOME/.bashrc" "$HOME/.profile"; do
  [ -f "$f" ] || [ "$f" = "$HOME/.profile" ] || continue
  grep -q 'SSH OS: Claude Code account' "$f" 2>/dev/null || printf '\\n%s\\n' ${shq(SHELL_BLOCK)} >> "$f"
done; echo ok`)
    if (!r.stdout.includes('ok')) return toast({ title: 'Could not switch accounts', body: r.stderr, kind: 'error' })
    setActive(a.dir)
    toast({ title: `Using “${a.name}”`, body: 'Claude Code started from SSH OS uses this account, and so does “claude” in new terminal sessions.', kind: 'success' })
  }

  const addAccount = async () => {
    const name = await prompt('New Claude Code account', '', 'A name to tell it apart, for example “Work” or “Personal”.', 'Add')
    if (!name?.trim() || !accounts || !st) return
    const id = Math.random().toString(36).slice(2, 10)
    const acc: Account = { id, name: name.trim().slice(0, 40), dir: `${st.home}/.sshos/claude/accounts/${id}` }
    await exec(`mkdir -p ${shq(acc.dir)} && chmod 700 ${shq(acc.dir)}`)
    await saveAccounts([...accounts, acc])
    setAstatus((s) => ({ ...s, [id]: { loggedIn: false } }))
    if (await confirm(`Sign in to “${acc.name}” now?`, 'Opens a Terminal where Claude Code shows a link: open it, sign in with the other account, then paste the code back into the Terminal.', 'Sign In')) signIn(acc)
  }

  const rename = async (a: Account) => {
    const name = await prompt('Rename account', a.name, undefined, 'Rename')
    if (!name?.trim() || !accounts) return
    await saveAccounts(accounts.map((x) => (x.id === a.id ? { ...x, name: name.trim().slice(0, 40) } : x)))
  }

  const remove = async (a: Account) => {
    if (!accounts || a.id === 'default') return
    if (!(await confirm(`Remove “${a.name}”?`, 'Signs this account out on the server and deletes its Claude Code settings and conversation history from the server.', 'Remove', true))) return
    if (st?.path) await exec(`${envFor(a)}${shq(st.path)} auth logout >/dev/null 2>&1; true`)
    await exec(`case ${shq(a.dir)} in "$HOME"/.sshos/claude/accounts/?*) rm -rf -- ${shq(a.dir)} ;; esac`)
    await saveAccounts(accounts.filter((x) => x.id !== a.id))
    if (active === a.dir) await switchTo(accounts[0])
  }

  const signIn = (a: Account, console = false) => {
    if (!hostId || !st?.path) return
    launch('terminal', { serverId: hostId, forceNew: true, props: { command: `${envFor(a)}${shq(st.path)} auth login${console ? ' --console' : ''}; echo; echo "You can close this tab now."` } })
    toast({ title: `Signing in to “${a.name}”`, body: 'Follow the steps in the Terminal. This window updates by itself when you are signed in.' })
    setWaitingFor(a.id)
  }

  const signOut = async (a: Account) => {
    if (!st?.path || !(await confirm(`Sign out of “${a.name}”?`, 'You can sign in again any time.', 'Sign Out'))) return
    await exec(`${envFor(a)}${shq(st.path)} auth logout 2>&1`)
    loadStatuses(accounts ?? [])
  }

  const open = async () => {
    if (!hostId || !st?.path || !activeAcc) return
    if (mode === 'bypassPermissions' && !(await confirm(
      'Start Claude Code with no limits?',
      `Claude Code will run every command and change any file your user (${servers.find((x) => x.id === hostId)?.username ?? 'this user'}) can access on the server, without asking first. Mistakes or instructions hidden in files it reads could delete or leak data. Use this only for trusted tasks, ideally in a folder under git.`,
      'Start Without Limits',
      true,
    ))) return
    const args = [mode !== 'manual' ? `--permission-mode ${mode}` : '', cont ? '--continue' : '', first.trim() ? shq(first.trim()) : ''].filter(Boolean).join(' ')
    launch('terminal', { serverId: hostId, forceNew: true, props: { cwd: folder || st.home, command: `${envFor(activeAcc)}${shq(st.path)}${args ? ' ' + args : ''}` } })
  }

  const statusOf = (a: Account) => astatus[a.id]
  return (
    <>
      <Toolbar>
        <div style={{ width: 84 }} />
        <div className="toolbar-title" style={{ flex: 1 }}>Claude Code</div>
        <select className="select" style={{ width: 200 }} value={hostId ?? ''} onChange={(e) => { setHostId(e.target.value); setSt(null); setAccounts(null); setFolder('') }}>
          {ssh.length === 0 && <option value="">No SSH servers</option>}
          {ssh.map((s) => <option key={s.id} value={s.id}>{conns[s.id]?.status === 'connected' ? '● ' : '○ '}{s.name}</option>)}
        </select>
        <button className="tb-btn" title="Refresh" onClick={refresh}><RefreshCw size={15} /></button>
      </Toolbar>
      <OsGate hostId={hostId} allow={['linux', 'macos', 'unix']} app="Claude Code" why="The app installs and runs Claude Code with Unix shell scripts.">
      <div className="grow scroll pad" style={{ maxWidth: 780, width: '100%', margin: '0 auto' }}>
        {!hostId ? (
          <div className="empty"><h3>Add an SSH server first</h3><button className="btn" onClick={() => launch('servers')}>Open Servers</button></div>
        ) : !connected || !st || !accounts ? (
          <div className="empty"><Spinner size={22} /></div>
        ) : (
          <>
            <div className="row" style={{ gap: 14, marginBottom: 18 }}>
              <AppIcon id="claude" icon={Play} bg="#d9774f" size={52} />
              <div className="grow">
                <div style={{ fontSize: 18, fontWeight: 700 }}>Claude Code on {servers.find((s) => s.id === hostId)?.name}</div>
                <div className="small muted">Anthropic’s coding agent, running on the server: it reads and edits files in a folder you choose and runs commands there.</div>
              </div>
            </div>

            <Section title="Installation">
              <Row label={installed ? `Claude Code ${st.version}` : 'Not installed'} sub={installed ? st.path : 'Installs to ~/.local/bin/claude with Anthropic’s installer (no sudo, checksum-verified).'}>
                {installed && upToDate && <span className="badge" style={{ color: 'var(--green)' }}>Up to date</span>}
                {(!installed || (st.latest && !upToDate)) && (
                  <button className="btn primary" disabled={runner.busy} onClick={install}><Download size={12} /> {installed ? `Update${st.latest ? ` to ${st.latest}` : ''}` : `Install${st.latest ? ` ${st.latest}` : ''}`}</button>
                )}
                {installed && st.path.includes('/.local/bin/') && <button className="tb-btn" title="Uninstall" onClick={uninstall}><Trash2 size={14} /></button>}
              </Row>
              {!st.git && <div className="small" style={{ color: 'var(--orange)', padding: '4px 0 8px' }}>git isn’t installed. Claude Code works best in a git repository so you can review and undo its changes (sudo apt install git).</div>}
            </Section>

            {installed && (
              <Section title="Accounts" help="Each account keeps its own sign-in, settings and conversation history on the server. The active account is used when you start Claude Code here and by “claude” in new terminal sessions." right={<button className="btn" onClick={addAccount}><Plus size={12} /> Add Account</button>}>
                {accounts.map((a) => {
                  const s = statusOf(a)
                  const isActive = a.dir === (activeAcc?.dir ?? '')
                  return (
                    <div key={a.id} className="group-row">
                      <div className="row" style={{ minWidth: 0 }}>
                        <UserRound size={18} style={{ color: isActive ? 'var(--accent)' : 'var(--text-3)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div className="row" style={{ gap: 6 }}>
                            <b>{a.name}</b>
                            {isActive && <span className="badge" style={{ color: 'var(--accent)' }}>Active</span>}
                            <button className="tb-btn" title="Rename" onClick={() => rename(a)}><Pencil size={11} /></button>
                          </div>
                          <div className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {s === 'loading' || !s ? 'Checking…' : s.loggedIn ? [s.email ?? 'Signed in', s.plan, s.org, s.method === 'apiKey' || s.method === 'console' ? 'API billing' : ''].filter(Boolean).join(' · ') : 'Not signed in'}
                            {a.dir ? '' : ' · ~/.claude'}
                          </div>
                        </div>
                      </div>
                      <div className="row">
                        {!isActive && <button className="btn primary" onClick={() => switchTo(a)}><Check size={12} /> Use This Account</button>}
                        {s && s !== 'loading' && (s.loggedIn
                          ? <button className="btn" onClick={() => signOut(a)}><LogOut size={12} /> Sign Out</button>
                          : <>
                            <button className="btn" onClick={() => signIn(a)} title="Claude Pro/Max/Team/Enterprise subscription"><LogIn size={12} /> Sign In</button>
                            <button className="btn" onClick={() => signIn(a, true)} title="Anthropic Console: pay per use with API billing">Console</button>
                          </>)}
                        {a.id !== 'default' && <button className="tb-btn" title="Remove account" onClick={() => remove(a)}><Trash2 size={13} /></button>}
                      </div>
                    </div>
                  )
                })}
              </Section>
            )}

            {installed && activeAcc && (
              <Section title="Start Claude Code" help={`Opens Claude Code in a Terminal tab with the active account (${activeAcc.name}).`}>
                <Row label="Folder" help="Claude Code works inside this folder: it can read and change files there.">
                  <input className="input mono" style={{ width: 300 }} value={folder} onChange={(e) => setFolder(e.target.value)} list="cc-folders" />
                  <datalist id="cc-folders">{[st.home, ...mcDirs].map((d) => <option key={d} value={d} />)}</datalist>
                  <button className="tb-btn" title="Open folder in Finder" onClick={() => launch('finder', { serverId: hostId, forceNew: true, props: { path: folder || st.home } })}><FolderOpen size={14} /></button>
                </Row>
                <Row label="Permissions" help={MODES.map((m) => `${m.label}: ${m.help}`).join('\n')}>
                  <Segmented value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m.value, label: m.label }))} />
                </Row>
                <Row label="Continue the last conversation in this folder"><Switch on={cont} onChange={setCont} /></Row>
                <Row label="First message (optional)">
                  <input className="input" style={{ width: 340 }} placeholder="e.g. Explain this project" value={first} onChange={(e) => setFirst(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && open()} />
                </Row>
                {statusOf(activeAcc) && statusOf(activeAcc) !== 'loading' && !(statusOf(activeAcc) as AccountStatus).loggedIn && (
                  <div className="small" style={{ color: 'var(--orange)', padding: '4px 0' }}>“{activeAcc.name}” isn’t signed in yet: Claude Code will ask you to sign in when it starts.</div>
                )}
                <div className="row" style={{ justifyContent: 'flex-end', padding: '8px 0' }}>
                  <button className="btn primary lg" onClick={open}><Play size={13} /> Open Claude Code</button>
                </div>
              </Section>
            )}

            {installed && activeAcc && hostId && (
              <RecentSessions
                key={hostId + activeAcc.id}
                hostId={hostId}
                accountName={activeAcc.name}
                configDir={activeAcc.dir || `${st.home}/.claude`}
                home={st.home}
                resume={(sess) => launch('terminal', { serverId: hostId, forceNew: true, props: { cwd: sess.cwd || st.home, command: `${envFor(activeAcc)}${shq(st.path)} --resume ${shq(sess.id)}` } })}
              />
            )}
          </>
        )}
      </div>
      {runner.el}
      </OsGate>
    </>
  )
}

const ago = (t: number) => {
  const d = (Date.now() - t) / 1000
  return d < 60 ? 'just now' : d < 3600 ? `${Math.floor(d / 60)} min ago` : d < 86400 ? `${Math.floor(d / 3600)} h ago` : d < 7 * 86400 ? `${Math.floor(d / 86400)} days ago` : new Date(t).toLocaleDateString()
}

/** Earlier conversations of the active account in every folder, with a button to pick each one up again. */
function RecentSessions({ hostId, accountName, configDir, home, resume }: { hostId: string; accountName: string; configDir: string; home: string; resume: (s: ClaudeSession) => void }) {
  const [list, setList] = useState<ClaudeSession[] | null>(null)
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const load = () => { setList(null); claudeHistory(hostId, { configDir, limit: 60 }).then(setList).catch(() => setList([])) }
  useEffect(load, [hostId, configDir]) // eslint-disable-line
  const short = (p: string) => (p === home ? '~' : p.startsWith(home + '/') ? '~' + p.slice(home.length) : p)
  const shown = (list ?? []).filter((s) => !q || `${s.title} ${s.cwd}`.toLowerCase().includes(q.toLowerCase()))
  const visible = all || q ? shown : shown.slice(0, 8)
  return (
    <Section
      title="Recent sessions"
      help={`Conversations of “${accountName}” in every folder, newest first. Resume opens a Terminal tab in the folder the conversation ran in and continues it.`}
      right={<button className="tb-btn" title="Refresh" onClick={load}><RefreshCw size={12} /></button>}
    >
      {list && list.length > 8 && (
        <div className="group-row">
          <div className="search" style={{ width: '100%' }}><Search size={13} /><input placeholder="Search titles and folders" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
      )}
      {list === null ? <div className="group-row"><Spinner size={12} /></div> : list.length === 0 ? (
        <div className="group-row small muted">No conversations yet. Sessions you start (here or with “claude” in a terminal) show up here.</div>
      ) : visible.length === 0 ? (
        <div className="group-row small muted">Nothing matches “{q}”.</div>
      ) : visible.map((s) => (
        <div key={s.id} className="group-row" style={{ gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }} title={s.title}>{s.title}</div>
            <div className="small muted" style={{ display: 'flex', gap: 6, minWidth: 0 }}>
              <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.cwd}>{s.cwd ? short(s.cwd) : 'folder unknown'}</span>
              <span style={{ flexShrink: 0 }}>· {ago(s.when)}</span>
            </div>
          </div>
          {s.cwd && <button className="tb-btn" title={`Open ${s.cwd} in Finder`} onClick={() => launch('finder', { serverId: hostId, forceNew: true, props: { path: s.cwd } })}><FolderOpen size={14} /></button>}
          <button className="btn" onClick={() => resume(s)}><History size={12} /> Resume</button>
        </div>
      ))}
      {!q && !all && shown.length > 8 && (
        <div className="group-row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => setAll(true)}>Show all {shown.length}</button></div>
      )}
    </Section>
  )
}
