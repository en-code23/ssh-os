import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3, Bot, Code2, ExternalLink, FolderOpen, Globe, History, Lock, Play, Plus, RefreshCw, Settings2, ShieldCheck, SquareTerminal, Trash2, Wand2,
} from 'lucide-react'
import { api, shq } from '../lib/api'
import { confirm, ensureConnected, toast, useStore, Win } from '../lib/store'
import { openInEditor } from '../lib/actions'
import { Segmented, Spinner, Switch } from '../components/ui'
import { Toolbar } from '../components/Window'
import { OsGate } from '../components/OsGate'
import { Row, Section } from './minecraft/common'
import { launch } from './launch'
import {
  CADDY_FILE, CLAUDE_ENV, claudeSessions, createSite, deleteSite, enableLogCommand, listSites, needsSetup, probe, saveOtherMeta, setupCommand, siteStats, slugify, updateSite, validDomain, webEnv,
  type ClaudeSession, type OtherSite, type Site, type SiteStats, type SiteType, type WebEnv,
} from '../lib/web/sites'

const fmtBytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n > 1e3 ? `${(n / 1e3).toFixed(0)} KB` : `${n} B`)
const fmtNum = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(0)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))
const ago = (t: number) => {
  const d = (Date.now() - t) / 1000
  return d < 60 ? 'just now' : d < 3600 ? `${Math.floor(d / 60)} min ago` : d < 86400 ? `${Math.floor(d / 3600)} h ago` : new Date(t).toLocaleDateString()
}

export function Websites({ win }: { win: Win }) {
  const servers = useStore((s) => s.servers)
  const conns = useStore((s) => s.conns)
  const ssh = servers.filter((s) => s.protocol === 'ssh')
  const [hostId, setHostId] = useState<string | undefined>(() => win.serverId ?? win.props.serverId ?? ssh.find((s) => conns[s.id]?.status === 'connected')?.id ?? ssh[0]?.id)
  const connected = !!hostId && conns[hostId]?.status === 'connected'
  const [env, setEnv] = useState<WebEnv | null>(null)
  const [sites, setSites] = useState<Site[] | null>(null)
  const [other, setOther] = useState<OtherSite[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    if (!hostId || !connected) return
    setError('')
    try {
      const e = await webEnv(hostId)
      setEnv(e)
      const l = await listSites(hostId, e.root)
      setSites(l.sites)
      setOther(l.other)
      setSel((s) => s ?? l.sites[0]?.slug ?? (l.other[0] ? 'ext:' + l.other[0].domain : null))
    } catch (e: any) {
      setError(e.message)
    }
  }
  useEffect(() => { if (hostId && !connected) ensureConnected(hostId) }, [hostId]) // eslint-disable-line
  useEffect(() => { setEnv(null); setSites(null); setSel(null); load() }, [hostId, connected]) // eslint-disable-line

  const site = sites?.find((s) => s.slug === sel) ?? null
  const ext = other.find((o) => 'ext:' + o.domain === sel) ?? null
  const ready = env && env.caddy && !needsSetup(env)

  return (
    <>
      <Toolbar>
        <div style={{ width: 84 }} />
        <div className="toolbar-title" style={{ flex: 1 }}>Websites</div>
        <select className="select" style={{ width: 200 }} value={hostId ?? ''} onChange={(e) => setHostId(e.target.value)}>
          {ssh.length === 0 && <option value="">No SSH servers</option>}
          {ssh.map((s) => <option key={s.id} value={s.id}>{conns[s.id]?.status === 'connected' ? '● ' : '○ '}{s.name}</option>)}
        </select>
        <button className="tb-btn" title="Refresh" onClick={load}><RefreshCw size={15} /></button>
        <button className="tb-btn" title="New website" disabled={!ready} onClick={() => setCreating(true)}><Plus size={17} /></button>
      </Toolbar>
      <OsGate hostId={hostId} allow={['linux']} app="Websites" why="It sets up Caddy and systemd, which are Linux tools.">
      {!hostId ? (
        <div className="empty"><h3>Add an SSH server first</h3><button className="btn" onClick={() => launch('servers')}>Open Servers</button></div>
      ) : error ? (
        <div className="empty"><div style={{ color: 'var(--red)' }}>{error}</div><button className="btn" onClick={load}>Try Again</button></div>
      ) : !connected || !env ? (
        <div className="empty"><Spinner size={22} /></div>
      ) : !env.caddy ? (
        <div className="empty" style={{ maxWidth: 520, margin: '0 auto' }}>
          <h3>Caddy isn't installed</h3>
          <div className="small muted" style={{ lineHeight: 1.6 }}>The Websites app uses Caddy, a web server with automatic HTTPS. Install it once (needs your password):</div>
          <button className="btn primary" onClick={() => launch('terminal', { serverId: hostId, forceNew: true, props: { command: 'sudo apt-get update && sudo apt-get install -y caddy && echo "Caddy installed. Go back to SSH OS and press Refresh."' } })}>Install Caddy in Terminal</button>
        </div>
      ) : needsSetup(env) ? (
        <SetupCard env={env} hostId={hostId} onDone={load} />
      ) : (
        <div className="row grow" style={{ alignItems: 'stretch', minHeight: 0, gap: 0 }}>
          <aside className="web-side">
            <div className="small muted" style={{ margin: '4px 6px 6px' }}>Your websites</div>
            {sites?.length === 0 && <div className="small muted" style={{ padding: 6 }}>None yet.</div>}
            {sites?.map((s) => (
              <div key={s.slug} className={`web-item ${sel === s.slug ? 'on' : ''}`} onClick={() => setSel(s.slug)}>
                <SiteFavicon name={s.name} />
                <div style={{ minWidth: 0 }}>
                  <div className="web-item-title">{s.name}</div>
                  <div className="web-item-sub">{s.domain}</div>
                </div>
              </div>
            ))}
            <button className="btn primary" style={{ margin: '10px 4px', justifyContent: 'center' }} onClick={() => setCreating(true)}><Plus size={13} /> New Website</button>
            {other.length > 0 && (
              <>
                <div className="small muted" style={{ margin: '12px 6px 6px' }}>Other sites on this server</div>
                {other.map((o) => (
                  <div key={o.domain} className={`web-item ${sel === 'ext:' + o.domain ? 'on' : ''}`} title={`Configured in ${CADDY_FILE} (line ${o.line})`} onClick={() => setSel('ext:' + o.domain)}>
                    <SiteFavicon name={o.name || o.domain} />
                    <div style={{ minWidth: 0 }}>
                      <div className="web-item-title">{o.name || o.domain}</div>
                      <div className="web-item-sub">{o.name ? o.domain : o.hosts.length > 1 ? `+ ${o.hosts.slice(1).join(', ')}` : describeOther(o)}</div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </aside>
          <section className="grow scroll" style={{ minWidth: 0 }}>
            {site ? <SiteView key={site.slug} hostId={hostId} env={env} site={site} onChanged={load} onDeleted={() => { setSel(null); load() }} /> : ext ? <OtherSiteView key={ext.domain} hostId={hostId} env={env} site={ext} unlogged={other.filter((o) => !o.log).map((o) => o.domain)} onChanged={load} /> : (
              <div className="empty">
                <Globe size={36} style={{ opacity: 0.4 }} />
                <h3>Create your first website</h3>
                <div className="small muted">SSH OS sets up the folder, the domain and HTTPS for you.</div>
                <button className="btn primary" onClick={() => setCreating(true)}><Plus size={13} /> New Website</button>
              </div>
            )}
          </section>
        </div>
      )}
      {creating && env && hostId && <NewSiteSheet hostId={hostId} env={env} existing={sites ?? []} onCancel={() => setCreating(false)} onCreated={(s) => { setCreating(false); setSel(s.slug); load() }} />}
      </OsGate>
    </>
  )
}

function SiteFavicon({ name }: { name: string }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
  return <div className="web-fav" style={{ background: `hsl(${hue} 62% 46%)` }}>{name.trim()[0]?.toUpperCase() ?? 'W'}</div>
}

// ---------------------------------------------------------------------------

function SetupCard({ env, hostId, onDone }: { env: WebEnv; hostId: string; onDone: () => void }) {
  const items: [boolean, string][] = [
    [env.rootWritable, `A folder for your websites: ${env.root}`],
    [env.imported && env.confWritable, `Caddy loads site configs from /etc/caddy/sites (one line added to your Caddyfile, a backup is kept)`],
    [env.journal, 'Read access to Caddy’s logs for visitor statistics'],
  ]
  return (
    <div className="grow scroll pad" style={{ maxWidth: 640, width: '100%', margin: '0 auto' }}>
      <div className="card" style={{ lineHeight: 1.6 }}>
        <div className="row" style={{ gap: 10, marginBottom: 8 }}><ShieldCheck size={20} style={{ color: 'var(--accent)' }} /><b style={{ fontSize: 15 }}>One-time setup</b></div>
        <div className="small muted" style={{ marginBottom: 10 }}>
          Caddy {env.caddyVersion} serves websites on this server{env.hosts.length ? ` (${env.hosts.slice(0, 4).join(', ')}${env.hosts.length > 4 ? '…' : ''})` : ''}. To create and manage websites without asking for your password every time, SSH OS needs:
        </div>
        {items.map(([ok, label]) => <div key={label} className="small" style={{ display: 'flex', gap: 8, padding: '3px 0' }}><span style={{ color: ok ? 'var(--green)' : 'var(--text-3)' }}>{ok ? '✓' : '○'}</span>{label}</div>)}
        <div className="small muted" style={{ margin: '10px 0' }}>Your existing sites keep working exactly as before. You'll type your password once in the Terminal.</div>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button className="btn" onClick={onDone}><RefreshCw size={12} /> I've Done It</button>
          <button className="btn primary" onClick={() => launch('terminal', { serverId: hostId, forceNew: true, props: { command: setupCommand(env) } })}><SquareTerminal size={12} /> Run Setup in Terminal</button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------

function NewSiteSheet({ hostId, env, existing, onCancel, onCreated }: { hostId: string; env: WebEnv; existing: Site[]; onCancel: () => void; onCreated: (s: Site) => void }) {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [baseDomain, setBaseDomain] = useState(env.wildcard[0] ?? env.baseDomains[0] ?? '')
  const [custom, setCustom] = useState(!env.baseDomains.length)
  const [domain, setDomain] = useState('')
  const [type, setType] = useState<SiteType>('static')
  const [starter, setStarter] = useState(true)
  const [port, setPort] = useState(3000)
  const [busy, setBusy] = useState(false)
  const [dns, setDns] = useState<{ ip: string; ok: boolean } | null>(null)

  useEffect(() => { if (!slugTouched) setSlug(slugify(name)) }, [name, slugTouched])
  const fullDomain = custom ? domain.trim().toLowerCase() : slug ? `${slug}.${baseDomain}` : ''
  const taken = existing.some((s) => s.slug === slug) || existing.some((s) => s.domain === fullDomain) || env.hosts.includes(fullDomain)
  const valid = !!name.trim() && !!slug && validDomain(fullDomain) && !taken && (type === 'static' || (port > 0 && port < 65536))

  useEffect(() => {
    setDns(null)
    if (!validDomain(fullDomain)) return
    const t = setTimeout(() => {
      api.exec(hostId, `getent ahostsv4 ${shq(fullDomain)} | head -1 | cut -d' ' -f1`).then((r) => setDns({ ip: r.stdout.trim(), ok: r.stdout.trim() === env.ip })).catch(() => {})
    }, 500)
    return () => clearTimeout(t)
  }, [fullDomain]) // eslint-disable-line

  const create = async () => {
    setBusy(true)
    const r = await createSite(hostId, env.root, { slug, name: name.trim(), domain: fullDomain, type, port: type === 'proxy' ? port : undefined, publicDir: 'public', starter })
    setBusy(false)
    if (!r.site) return toast({ title: 'Could not create the website', body: r.log, kind: 'error' })
    toast({ title: `${r.site.name} is live`, body: `https://${r.site.domain}${dns && !dns.ok ? ' (once the domain points to this server)' : ''}`, kind: 'success' })
    onCreated(r.site)
  }

  return (
    <div className="modal-backdrop" style={{ position: 'absolute', paddingTop: 30, zIndex: 40 }} onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="sheet" style={{ width: 580 }}>
        <h3>New website</h3>
        <Section title="Website">
          <Row label="Name"><input className="input" autoFocus style={{ width: 260 }} placeholder="My Portfolio" value={name} onChange={(e) => setName(e.target.value)} /></Row>
          <Row label="Folder" sub={<span className="mono">{env.root}/{slug || '…'}</span>}><input className="input mono" style={{ width: 200 }} value={slug} onChange={(e) => { setSlug(slugify(e.target.value)); setSlugTouched(true) }} /></Row>
        </Section>
        <Section title="Domain" help="Caddy gets a free HTTPS certificate for it automatically. The domain must point to this server (an A record).">
          {env.baseDomains.length > 0 && (
            <Row label="Use">
              <Segmented value={custom ? 'custom' : 'sub'} onChange={(v) => setCustom(v === 'custom')} options={[{ value: 'sub', label: 'Subdomain' }, { value: 'custom', label: 'Own domain' }]} />
            </Row>
          )}
          {!custom ? (
            <Row label="Address" sub={env.wildcard.includes(baseDomain) ? <span style={{ color: 'var(--green)' }}>All *.{baseDomain} addresses already point to this server: it works immediately.</span> : undefined}>
              <span className="mono small">{slug || 'name'}.</span>
              <select className="select" style={{ width: 170 }} value={baseDomain} onChange={(e) => setBaseDomain(e.target.value)}>{env.baseDomains.map((b) => <option key={b} value={b}>{b}</option>)}</select>
            </Row>
          ) : (
            <Row label="Domain"><input className="input mono" style={{ width: 260 }} placeholder="example.com" value={domain} onChange={(e) => setDomain(e.target.value)} /></Row>
          )}
          {validDomain(fullDomain) && (
            <div className="group-row small" style={{ color: taken ? 'var(--red)' : !dns ? 'var(--text-3)' : dns.ok ? 'var(--green)' : 'var(--orange)' }}>
              {taken ? `${fullDomain} is already used on this server.` : !dns ? `Checking ${fullDomain}…` : dns.ok ? `✓ ${fullDomain} points to this server (${env.ip}).` : dns.ip ? `${fullDomain} points to ${dns.ip}, not this server (${env.ip}). Change its A record at your DNS provider.` : `${fullDomain} doesn't exist yet. Add an A record → ${env.ip} at your DNS provider (HTTPS starts working once it does).`}
            </div>
          )}
        </Section>
        <Section title="Type">
          <Row label="What is it?">
            <Segmented value={type} onChange={setType} options={[{ value: 'static', label: 'Website files' }, { value: 'proxy', label: 'App on a port' }]} />
          </Row>
          {type === 'static' ? (
            <Row label="Start with a page" sub="A simple, good-looking index.html to replace."><Switch on={starter} onChange={setStarter} /></Row>
          ) : (
            <Row label="Port" sub="Your app (Node, Next.js, Python…) listens on this local port; Caddy forwards the domain to it."><input className="input" type="number" style={{ width: 100 }} value={port} onChange={(e) => setPort(+e.target.value || 0)} /></Row>
          )}
        </Section>
        <div className="sheet-actions">
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn primary" disabled={!valid || busy} onClick={create}>{busy ? <Spinner size={12} /> : <Globe size={12} />} Create Website</button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------

function SiteView({ hostId, env, site, onChanged, onDeleted }: { hostId: string; env: WebEnv; site: Site; onChanged: () => void; onDeleted: () => void }) {
  const [tab, setTab] = useState<'Statistics' | 'Sessions' | 'Settings'>('Statistics')
  const [status, setStatus] = useState<{ code: number; dns: string; ip: string } | null>(null)
  const url = `https://${site.domain}`
  useEffect(() => { probe(hostId, site.domain).then(setStatus).catch(() => {}) }, [site.domain]) // eslint-disable-line
  const live = status && status.code > 0 && status.code < 500
  return (
    <div className="pad" style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="row" style={{ gap: 14, marginBottom: 14 }}>
        <SiteFavicon name={site.name} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 8 }}>
            <b style={{ fontSize: 18 }}>{site.name}</b>
            {!status ? <Spinner size={11} /> : live
              ? <span className="badge" style={{ color: 'var(--green)' }}><Lock size={9} /> Online</span>
              : <span className="badge" style={{ color: 'var(--orange)' }} title={status.dns !== env.ip ? 'DNS does not point to this server yet' : `HTTPS answered ${status.code || 'nothing'}`}>{status.dns && status.dns !== env.ip ? 'DNS not pointing here' : 'Not reachable yet'}</span>}
          </div>
          <div className="small muted"><a href="#" onClick={(e) => { e.preventDefault(); api.openExternal(url) }}>{site.domain}</a> · {site.type === 'proxy' ? `forwards to port ${site.port}` : `serves ${site.publicDir}/`} · <span className="mono">{site.dir}</span></div>
        </div>
        <button className="btn" onClick={() => api.openExternal(url)}><ExternalLink size={12} /> Open</button>
        <button className="btn" onClick={() => launch('finder', { serverId: hostId, forceNew: true, props: { path: site.dir } })}><FolderOpen size={12} /> Files</button>
        {site.type === 'static' && <button className="btn" onClick={() => openInEditor(hostId, `${site.dir}/${site.publicDir}/index.html`)}><Code2 size={12} /> Edit</button>}
      </div>
      <div className="mc-tabs" style={{ marginBottom: 14, padding: 0 }}>
        {(['Statistics', 'Sessions', 'Settings'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === 'Statistics' && <StatsView hostId={hostId} domains={[site.domain]} />}
      {tab === 'Sessions' && <SessionsView hostId={hostId} dir={site.dir} />}
      {tab === 'Settings' && <SettingsView hostId={hostId} env={env} site={site} onChanged={onChanged} onDeleted={onDeleted} />}
    </div>
  )
}

function StatsView({ hostId, domains }: { hostId: string; domains: string[] }) {
  const [days, setDays] = useState(14)
  const [st, setSt] = useState<SiteStats | null | 'error'>(null)
  const load = () => { setSt(null); siteStats(hostId, domains, days).then(setSt).catch(() => setSt('error')) }
  useEffect(load, [days, domains.join()]) // eslint-disable-line
  if (st === null) return <div className="empty"><Spinner size={20} /></div>
  if (st === 'error') return <div className="empty">Could not read the statistics. <button className="btn" onClick={load}>Try again</button></div>
  const max = Math.max(1, ...st.days.map((d) => d.visitors))
  const maxReq = Math.max(1, ...st.days.map((d) => d.requests))
  const empty = st.total.requests === 0
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <Segmented value={String(days)} onChange={(v) => setDays(+v)} options={[{ value: '1', label: 'Today' }, { value: '7', label: '7 days' }, { value: '14', label: '14 days' }, { value: '30', label: '30 days' }]} />
        <button className="tb-btn" title="Refresh" onClick={load}><RefreshCw size={13} /></button>
      </div>
      <div className="web-cards">
        <Stat label="Visitors" value={fmtNum(st.total.visitors)} sub={`${st.today.visitors} today`} />
        <Stat label="Page requests" value={fmtNum(st.total.requests - st.total.bots)} sub={`${fmtNum(st.total.bots)} from bots`} />
        <Stat label="Data sent" value={fmtBytes(st.total.bytes)} />
        <Stat label="Errors" value={fmtNum(st.total.errors)} sub={st.total.requests ? `${((st.total.errors / st.total.requests) * 100).toFixed(1)}% of requests` : ''} warn={st.total.errors > 0} />
      </div>
      {empty ? (
        <div className="card small muted" style={{ marginTop: 12, lineHeight: 1.6 }}>No visits recorded yet. Statistics start when the first visitor arrives (SSH OS reads Caddy's access log for {domains.join(', ')}).</div>
      ) : (
        <>
          {days > 1 && (
            <div className="card" style={{ marginTop: 12 }}>
              <div className="small muted" style={{ marginBottom: 8 }}><BarChart3 size={11} /> Visitors per day</div>
              <div className="web-chart">
                {st.days.map((d) => (
                  <div key={d.day} className="web-bar-wrap" title={`${d.day}: ${d.visitors} visitors, ${d.requests} requests`}>
                    <div className="web-bar req" style={{ height: `${(d.requests / maxReq) * 100}%` }} />
                    <div className="web-bar" style={{ height: `${(d.visitors / max) * 100}%` }} />
                    <div className="web-bar-label">{days <= 14 ? d.day.slice(8) : ''}</div>
                  </div>
                ))}
              </div>
              <div className="small muted" style={{ marginTop: 6 }}><span style={{ color: 'var(--accent)' }}>■</span> visitors <span style={{ opacity: 0.4, marginLeft: 8 }}>■</span> requests</div>
            </div>
          )}
          <div className="web-cards" style={{ marginTop: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            <TopList title="Top pages" items={st.pages} />
            <TopList title="Where visitors come from" items={st.referrers} empty="Direct visits only" />
            <TopList title="Browsers" items={st.browsers} />
            <TopList title="Responses" items={st.statuses} />
          </div>
        </>
      )}
    </>
  )
}

const Stat = ({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) => (
  <div className="card"><div className="small muted">{label}</div><div style={{ fontSize: 24, fontWeight: 700, color: warn ? 'var(--orange)' : undefined }}>{value}</div>{sub && <div className="small muted">{sub}</div>}</div>
)
const TopList = ({ title, items, empty }: { title: string; items: [string, number][]; empty?: string }) => {
  const max = Math.max(1, ...items.map(([, n]) => n))
  return (
    <div className="card">
      <div className="small muted" style={{ marginBottom: 6 }}>{title}</div>
      {items.length === 0 && <div className="small muted">{empty ?? 'Nothing yet'}</div>}
      {items.map(([k, n]) => (
        <div key={k} className="web-top">
          <div className="web-top-bar" style={{ width: `${(n / max) * 100}%` }} />
          <span className="mono small" style={{ position: 'relative', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k}</span>
          <span className="small" style={{ position: 'relative' }}>{fmtNum(n)}</span>
        </div>
      ))}
    </div>
  )
}

function SessionsView({ hostId, dir }: { hostId: string; dir: string }) {
  const [sessions, setSessions] = useState<ClaudeSession[] | null>(null)
  const load = () => claudeSessions(hostId, dir).then(setSessions).catch(() => setSessions([]))
  useEffect(() => { load() }, [dir]) // eslint-disable-line
  const claude = (args: string) => launch('terminal', { serverId: hostId, forceNew: true, props: { cwd: dir, command: `${CLAUDE_ENV} "$CL"${args ? ' ' + args : ''}` } })
  return (
    <>
      <Section title="Claude Code" help="Runs in this website's folder with your active Claude Code account (switch accounts in the Claude Code app)." right={<button className="tb-btn" title="Refresh" onClick={load}><RefreshCw size={12} /></button>}>
        <Row label="Start" sub="A new conversation in this folder.">
          <button className="btn primary" onClick={() => claude('')}><Play size={12} /> New Session</button>
          <button className="btn" onClick={() => claude('--continue')} disabled={!sessions?.length}><History size={12} /> Continue Last</button>
        </Row>
        {sessions === null ? <div className="group-row"><Spinner size={12} /></div> : sessions.length === 0 ? (
          <div className="group-row small muted">No conversations in this folder yet.</div>
        ) : sessions.map((s) => (
          <div key={s.id} className="group-row">
            <div style={{ minWidth: 0 }}>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 520 }}>{s.title}</div>
              <div className="small muted">{ago(s.when)}</div>
            </div>
            <button className="btn" onClick={() => claude(`--resume ${shq(s.id)}`)}><History size={12} /> Resume</button>
          </div>
        ))}
      </Section>
      <Section title="Codex" help="OpenAI's coding agent in the chat window, starting in this folder. Earlier Codex chats are listed in its sidebar.">
        <Row label="Chat with Codex about this website">
          <button className="btn" onClick={() => launch('codex', { serverId: hostId, forceNew: true, props: { folder: dir } })}><Bot size={12} /> Open in Codex</button>
        </Row>
      </Section>
      <Section title="Ideas">
        {['Turn this into a personal portfolio with an about page and project cards', 'Make the page responsive and add dark mode', 'Add a contact form', 'Improve SEO: titles, meta descriptions, sitemap.xml and robots.txt'].map((p) => (
          <div key={p} className="group-row">
            <span className="small">{p}</span>
            <button className="btn" onClick={() => claude(shq(p))}><Wand2 size={12} /> Ask Claude</button>
          </div>
        ))}
      </Section>
    </>
  )
}

// --------------------------------------------------------------------------- sites from the Caddyfile

function describeOther(o: OtherSite) {
  const p = o.ports.length ? `forwards to port${o.ports.length > 1 ? 's' : ''} ${o.ports.join(', ')}` : ''
  const r = o.roots.length ? `serves ${o.roots.join(', ')}` : ''
  return [p, r].filter(Boolean).join(' · ') || 'custom Caddy config'
}

function OtherSiteView({ hostId, env, site, unlogged, onChanged }: { hostId: string; env: WebEnv; site: OtherSite; unlogged: string[]; onChanged: () => void }) {
  const [tab, setTab] = useState<'Statistics' | 'Sessions' | 'Settings'>('Statistics')
  const [status, setStatus] = useState<{ code: number; dns: string; ip: string } | null>(null)
  const url = `https://${site.domain}`
  const name = site.name || site.domain
  const dir = site.folder || site.detectedFolder
  useEffect(() => { probe(hostId, site.domain).then(setStatus).catch(() => {}) }, [site.domain]) // eslint-disable-line
  const live = status && status.code > 0 && status.code < 500
  return (
    <div className="pad" style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="row" style={{ gap: 14, marginBottom: 14 }}>
        <SiteFavicon name={name} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 8 }}>
            <b style={{ fontSize: 18 }}>{name}</b>
            {!status ? <Spinner size={11} /> : live
              ? <span className="badge" style={{ color: 'var(--green)' }}><Lock size={9} /> Online</span>
              : <span className="badge" style={{ color: 'var(--orange)' }} title={`HTTPS answered ${status.code || 'nothing'}`}>{status.dns && status.dns !== env.ip ? 'DNS not pointing here' : 'Not reachable'}</span>}
            <span className="badge" title={`Configured in ${CADDY_FILE}, line ${site.line}`}>Caddyfile</span>
          </div>
          <div className="small muted">
            {site.hosts.map((h, i) => <span key={h}>{i > 0 && ', '}<a href="#" onClick={(e) => { e.preventDefault(); api.openExternal(`https://${h}`) }}>{h}</a></span>)}
            {' · '}{describeOther(site)}{dir && <> · <span className="mono">{dir}</span></>}
          </div>
        </div>
        <button className="btn" onClick={() => api.openExternal(url)}><ExternalLink size={12} /> Open</button>
        {dir && <button className="btn" onClick={() => launch('finder', { serverId: hostId, forceNew: true, props: { path: dir } })}><FolderOpen size={12} /> Files</button>}
      </div>
      <div className="mc-tabs" style={{ marginBottom: 14, padding: 0 }}>
        {(['Statistics', 'Sessions', 'Settings'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === 'Statistics' && (site.log ? <StatsView hostId={hostId} domains={site.hosts} /> : (
        <div className="card" style={{ lineHeight: 1.6 }}>
          <div className="row" style={{ gap: 10, marginBottom: 6 }}><BarChart3 size={18} style={{ color: 'var(--accent)' }} /><b>Statistics are off for this site</b></div>
          <div className="small muted">
            Caddy only records visits for sites with access logging. SSH OS can add a <span className="mono">log</span> line to this site's block in {CADDY_FILE} (line {site.line}).
            The new config is checked before it is used, a backup is kept ({CADDY_FILE}.before-sshos-log), and nothing else changes. You'll type your password once{unlogged.length > 1 ? `, also when turning it on for all ${unlogged.length} sites without statistics (${unlogged.join(', ')})` : ''}.
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
            <button className="btn" onClick={onChanged}><RefreshCw size={12} /> I've Done It</button>
            {unlogged.length > 1 && <button className="btn" onClick={() => launch('terminal', { serverId: hostId, forceNew: true, props: { command: enableLogCommand([site.domain]) } })}>Only This Site</button>}
            <button className="btn primary" onClick={() => launch('terminal', { serverId: hostId, forceNew: true, props: { command: enableLogCommand(unlogged.length > 1 ? unlogged : [site.domain]) } })}><SquareTerminal size={12} /> {unlogged.length > 1 ? `Turn On for All ${unlogged.length} Sites` : 'Turn On Statistics in Terminal'}</button>
          </div>
        </div>
      ))}
      {tab === 'Sessions' && (dir ? <SessionsView hostId={hostId} dir={dir} /> : (
        <div className="card small muted" style={{ lineHeight: 1.6 }}>
          SSH OS couldn't tell where this website's files are. Set its folder in Settings to start Claude Code or Codex there.
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}><button className="btn" onClick={() => setTab('Settings')}>Open Settings</button></div>
        </div>
      ))}
      {tab === 'Settings' && <OtherSettingsView hostId={hostId} env={env} site={site} onChanged={onChanged} />}
    </div>
  )
}

function OtherSettingsView({ hostId, env, site, onChanged }: { hostId: string; env: WebEnv; site: OtherSite; onChanged: () => void }) {
  const [name, setName] = useState(site.name ?? '')
  const [folder, setFolder] = useState(site.folder ?? '')
  const [busy, setBusy] = useState(false)
  const changed = name !== (site.name ?? '') || folder !== (site.folder ?? '')
  const save = async () => {
    const f = folder.trim()
    if (f && (!f.startsWith('/') || /[\0\n]/.test(f))) return toast({ title: 'The folder must be a full path (starting with /)', kind: 'error' })
    setBusy(true)
    try {
      if (f) {
        const r = await api.exec(hostId, `[ -d ${shq(f)} ] && echo yes`)
        if (r.stdout.trim() !== 'yes') { setBusy(false); return toast({ title: `${f} doesn't exist on the server`, kind: 'error' }) }
      }
      await saveOtherMeta(hostId, env.home, site.domain, { name, folder: f })
      toast({ title: 'Saved', kind: 'success' })
      onChanged()
    } catch (e: any) {
      toast({ title: 'Could not save', body: e.message, kind: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Section title="Website" help="Only used by SSH OS; the Caddy config is not changed.">
        <Row label="Name"><input className="input" style={{ width: 260 }} placeholder={site.domain} value={name} onChange={(e) => setName(e.target.value)} /></Row>
        <Row label="Folder" sub={site.detectedFolder ? <>Found: <span className="mono">{site.detectedFolder}</span>{site.ports.length ? ' (where the app on the port runs)' : ''}</> : 'Where the website’s files or app code live (used for Files, Claude Code and Codex).'}>
          <input className="input mono" style={{ width: 300 }} placeholder={site.detectedFolder ?? '/srv/my-site'} value={folder} onChange={(e) => setFolder(e.target.value)} />
        </Row>
        <div className="row" style={{ justifyContent: 'flex-end', padding: '8px 0' }}><button className="btn primary" disabled={!changed || busy} onClick={save}>{busy ? <Spinner size={12} /> : <Settings2 size={12} />} Save</button></div>
      </Section>
      <Section title="Caddy" help="SSH OS doesn't edit this file (except when you turn on statistics). Changing it needs sudo.">
        <Row label={<span className="mono small">{CADDY_FILE}</span>} sub={`Line ${site.line}: ${site.hosts.join(', ')}`}>
          <button className="btn" onClick={() => openInEditor(hostId, CADDY_FILE)}><Code2 size={12} /> View</button>
        </Row>
      </Section>
    </>
  )
}

function SettingsView({ hostId, env, site, onChanged, onDeleted }: { hostId: string; env: WebEnv; site: Site; onChanged: () => void; onDeleted: () => void }) {
  const [f, setF] = useState({ name: site.name, domain: site.domain, type: site.type, port: site.port ?? 3000 })
  const [busy, setBusy] = useState(false)
  const changed = f.name !== site.name || f.domain !== site.domain || f.type !== site.type || (f.type === 'proxy' && f.port !== site.port)
  const save = async () => {
    if (!validDomain(f.domain)) return toast({ title: 'That domain is not valid', kind: 'error' })
    setBusy(true)
    const r = await updateSite(hostId, { ...site, name: f.name.trim() || site.name, domain: f.domain.trim().toLowerCase(), type: f.type, port: f.type === 'proxy' ? f.port : undefined })
    setBusy(false)
    if (!r.ok) return toast({ title: 'Caddy did not accept the change', body: r.log + ' The previous settings are still active.', kind: 'error' })
    toast({ title: 'Saved and applied', kind: 'success' })
    onChanged()
  }
  const del = async () => {
    const files = await confirm(`Delete “${site.name}”?`, `The website goes offline. Also delete its files in ${site.dir}?`, 'Delete Files Too', true)
    const offline = files || (await confirm(`Take “${site.name}” offline but keep the files?`, `${site.domain} stops working; the folder ${site.dir} stays.`, 'Take Offline', true))
    if (!offline) return
    const r = await deleteSite(hostId, site, files)
    if (!r.ok) return toast({ title: 'Could not remove the site from Caddy', body: r.log, kind: 'error' })
    toast({ title: `${site.name} removed`, kind: 'success' })
    onDeleted()
  }
  return (
    <>
      <Section title="Website">
        <Row label="Name"><input className="input" style={{ width: 260 }} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Row>
        <Row label="Domain" help={`Must point to this server (${env.ip}). Caddy gets the HTTPS certificate automatically.`}><input className="input mono" style={{ width: 260 }} value={f.domain} onChange={(e) => setF({ ...f, domain: e.target.value })} /></Row>
        <Row label="Type"><Segmented value={f.type} onChange={(v) => setF({ ...f, type: v })} options={[{ value: 'static', label: 'Website files' }, { value: 'proxy', label: 'App on a port' }]} /></Row>
        {f.type === 'proxy' && <Row label="Port"><input className="input" type="number" style={{ width: 100 }} value={f.port} onChange={(e) => setF({ ...f, port: +e.target.value || 0 })} /></Row>}
        <div className="row" style={{ justifyContent: 'flex-end', padding: '8px 0' }}><button className="btn primary" disabled={!changed || busy} onClick={save}>{busy ? <Spinner size={12} /> : <Settings2 size={12} />} Save & Apply</button></div>
      </Section>
      <Section title="Caddy" help="SSH OS writes this site's config to /etc/caddy/sites and checks it before applying; if Caddy rejects it, the previous config stays active.">
        <Row label={<span className="mono small">/etc/caddy/sites/{site.slug}.caddy</span>}>
          <button className="btn" onClick={() => openInEditor(hostId, `/etc/caddy/sites/${site.slug}.caddy`)}><Code2 size={12} /> View</button>
        </Row>
      </Section>
      <Section title="Danger zone">
        <Row label="Delete website" sub="Takes it offline; you choose whether the files are deleted too."><button className="btn danger" onClick={del}><Trash2 size={12} /> Delete…</button></Row>
      </Section>
    </>
  )
}
