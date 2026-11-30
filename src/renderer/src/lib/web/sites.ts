/**
 * Websites served by Caddy on an SSH server.
 *
 * One-time setup (sudo, in a Terminal): a user-owned /etc/caddy/sites directory imported by the
 * main Caddyfile, a user-owned sites folder (default /srv/websites) and read access to the
 * journal (Caddy's access logs). Afterwards SSH OS writes one <slug>.caddy file per site,
 * checks the whole config with `caddy adapt`, applies it through Caddy's local admin API
 * (`caddy reload`, no sudo) and restores the previous file if anything fails.
 */
import { api, shq } from '../api'
import { run } from '../mc/server'

export const CADDY_FILE = '/etc/caddy/Caddyfile'
export const SITES_CONF = '/etc/caddy/sites'
export const IMPORT_LINE = 'import /etc/caddy/sites/*.caddy'

export type SiteType = 'static' | 'proxy'
export interface Site {
  slug: string
  name: string
  domain: string
  type: SiteType
  /** reverse proxy target port (type proxy) */
  port?: number
  /** folder that is served (static), relative to the site folder */
  publicDir: string
  dir: string
  created: number
}
/** A site configured directly in the main Caddyfile (not created by SSH OS). */
export interface OtherSite {
  /** valid domain names of the block; the first one is used as its id */
  hosts: string[]
  domain: string
  /** line of the block in the Caddyfile */
  line: number
  /** local ports it reverse-proxies to */
  ports: number[]
  /** folders it serves files from */
  roots: string[]
  /** has a `log` directive, so visits show up in the journal */
  log: boolean
  /** folder guessed from the app on the port / the served folder */
  detectedFolder?: string
  /** set by the user in SSH OS */
  name?: string
  folder?: string
}
export interface WebEnv {
  caddy: string
  caddyVersion: string
  caddyActive: boolean
  imported: boolean
  confWritable: boolean
  journal: boolean
  root: string
  rootWritable: boolean
  ip: string
  user: string
  home: string
  /** hostnames in the main Caddyfile */
  hosts: string[]
  /** registrable domains found there (enxlab.de) */
  baseDomains: string[]
  /** base domains where any subdomain already points to this server */
  wildcard: string[]
}

const CONF_JSON = '.sshos-site.json'

export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'site'
export const validDomain = (d: string) => /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(d.trim())
const base = (h: string) => h.split('.').slice(-2).join('.')

/** Everything the app needs to know about the server's web setup. */
export async function webEnv(hostId: string, rootHint?: string): Promise<WebEnv> {
  const r = await run(hostId, `C=$(command -v caddy 2>/dev/null); echo "$C"; echo '@@'; [ -n "$C" ] && "$C" version 2>/dev/null | head -1; echo '@@'
systemctl is-active caddy 2>/dev/null; echo '@@'
grep -qsxF ${shq(IMPORT_LINE)} ${CADDY_FILE} && echo yes; echo '@@'
[ -w ${SITES_CONF} ] && echo yes; echo '@@'
{ id -nG | tr ' ' '\\n' | grep -qxE 'systemd-journal|adm' || getent group systemd-journal adm | cut -d: -f4 | tr ',' '\\n' | grep -qx "$(id -un)"; } && echo yes; echo '@@'
R=$(cat "$HOME/.sshos/websites/root" 2>/dev/null); R=\${R:-${shq(rootHint || '/srv/websites')}}; echo "$R"; echo '@@'
[ -d "$R" ] && [ -w "$R" ] && echo yes; echo '@@'
(curl -4 -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | cut -d' ' -f1); echo '@@'
id -un; echo '@@'; echo "$HOME"; echo '@@'
cat ${CADDY_FILE} 2>/dev/null | grep -vE '^\\s*#' | grep -E '\\{\\s*$' | grep -vE '^\\s' | sed 's/{\\s*$//'`)
  const [caddy, ver, active, imported, writable, journal, root, rootW, ip, user, home, hostLines] = r.stdout.split('@@').map((x) => x.trim())
  const hosts = [...new Set(hostLines.split('\n').flatMap((l) => l.split(/[\s,]+/)).map((h) => h.replace(/^https?:\/\//, '').replace(/:\d+$/, '')).filter((h) => validDomain(h)))]
  const baseDomains = [...new Set(hosts.map(base))]
  // wildcard DNS: does a random subdomain resolve to this server?
  let wildcard: string[] = []
  if (baseDomains.length && ip) {
    const w = await run(hostId, baseDomains.map((b) => `getent ahostsv4 sshos-probe-$$.${b} 2>/dev/null | head -1 | cut -d' ' -f1 | sed 's/^/${b} /'`).join('; '))
    wildcard = w.stdout.split('\n').map((l) => l.trim().split(' ')).filter(([, a]) => a === ip).map(([b]) => b)
  }
  return {
    caddy, caddyVersion: ver.split(' ')[0] ?? '', caddyActive: active === 'active', imported: imported === 'yes', confWritable: writable === 'yes',
    journal: journal === 'yes' || journal === 'group', root, rootWritable: rootW === 'yes', ip, user, home, hosts, baseDomains, wildcard,
  }
}

export const needsSetup = (e: WebEnv) => !e.imported || !e.confWritable || !e.journal || !e.rootWritable

/** One-time setup; runs in a Terminal because sudo asks for the password. */
export function setupCommand(e: WebEnv) {
  const u = e.user
  return [
    `set -e`,
    `echo "SSH OS website setup: you'll be asked for your password once."`,
    `sudo install -d -o ${u} -g ${u} -m 755 ${SITES_CONF} ${shq(e.root)}`,
    `[ -f ${SITES_CONF}/00-sshos.caddy ] || printf '# Websites managed by SSH OS live in this folder.\\n' > ${SITES_CONF}/00-sshos.caddy`,
    `grep -qxF ${shq(IMPORT_LINE)} ${CADDY_FILE} || { sudo cp ${CADDY_FILE} ${CADDY_FILE}.before-sshos && printf '\\n# Websites managed by SSH OS\\n%s\\n' ${shq(IMPORT_LINE)} | sudo tee -a ${CADDY_FILE} >/dev/null; }`,
    `sudo usermod -aG systemd-journal ${u}`,
    `caddy adapt --config ${CADDY_FILE} --adapter caddyfile >/dev/null && sudo systemctl reload caddy`,
    `echo; echo "Done. Go back to SSH OS and press Refresh."`,
  ].join(' && ')
}

/** journalctl for the access logs; works right after setup via `sg` (group not yet in this session). */
const JOURNAL = (since: string) => `( journalctl -u caddy --since ${shq(since)} -o cat --no-pager -q 2>/dev/null || sg systemd-journal -c ${shq(`journalctl -u caddy --since ${shq(since)} -o cat --no-pager -q`)} 2>/dev/null )`

// ------------------------------------------------------------------ sites

/** Parses the site blocks of the main Caddyfile (brace depth, ignoring comments and quoted text). */
const CADDY_BLOCKS_PY = String.raw`
import re
def strip(l):
    out = []; q = False
    for i, ch in enumerate(l):
        if ch == '"' and (i == 0 or l[i-1] != "\\"): q = not q
        if ch == "#" and not q and (i == 0 or l[i-1].isspace()): break
        if not q: out.append(ch)
    return "".join(out)
def blocks(lines):
    res = []; depth = 0; cur = None
    for n, raw in enumerate(lines):
        l = strip(raw); s = l.strip(); starting = False
        if depth == 0 and cur is None and s.endswith("{") and raw[:1] not in (" ", "\t"):
            head = s[:-1].strip()
            if head and not head.startswith("("):
                cur = {"head": head, "start": n, "body": []}; starting = True
        elif cur is not None and s:
            cur["body"].append(s)
        depth += l.count("{") - l.count("}")
        if depth <= 0:
            depth = 0
            if cur is not None and not starting:
                cur["end"] = n; res.append(cur); cur = None
    return res
DOM = re.compile(r"^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$", re.I)
def hosts_of(head):
    out = []
    for h in re.split(r"[\s,]+", head):
        h = re.sub(r"^https?://", "", h).split("/")[0]
        h = re.sub(r":\d+$", "", h).lower()
        if DOM.match(h) and h not in out: out.append(h)
    return out
`

const LIST_OTHER_PY = (mine: string[]) => `python3 -c ${shq(CADDY_BLOCKS_PY + String.raw`
import sys, json, os, subprocess
mine = set(json.loads(sys.argv[1]))
try: lines = open("/etc/caddy/Caddyfile", encoding="utf-8", errors="replace").read().split("\n")
except OSError: lines = []
try: meta = json.load(open(os.path.expanduser("~/.sshos/websites/external.json")))
except Exception: meta = {}
if not isinstance(meta, dict): meta = {}
def cwd_on(port):
    try:
        out = subprocess.run(["ss", "-ltnpH", "sport = :%d" % port], capture_output=True, text=True, timeout=5).stdout
        for pid in re.findall(r"pid=(\d+)", out):
            try:
                d = os.readlink("/proc/%s/cwd" % pid)
                if d and d != "/": return d
            except OSError: pass
    except Exception: pass
    return None
res = []
for b in blocks(lines):
    hs = hosts_of(b["head"])
    if not hs or any(h in mine for h in hs): continue
    ports, roots, log = [], [], False
    for l in b["body"]:
        t = l.split()
        if not t: continue
        if t[0] in ("log", "log{") : log = True
        if t[0] == "reverse_proxy":
            for tok in t[1:]:
                m = re.match(r"^(?:https?://)?(?:127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)?:(\d{1,5})$", tok)
                if m and int(m.group(1)) not in ports: ports.append(int(m.group(1)))
        if t[0] == "root":
            r = [x for x in t[1:] if x.startswith("/")]
            if r and r[-1] not in roots: roots.append(r[-1])
    det = None
    for p in ports:
        det = cwd_on(p)
        if det: break
    if not det and roots:
        r = roots[0].rstrip("/")
        det = os.path.dirname(r) if os.path.basename(r) in ("dist", "public", "build", "out", "www", "html", "site", "_site") else r
    m = meta.get(hs[0]) if isinstance(meta.get(hs[0]), dict) else {}
    res.append({"hosts": hs, "domain": hs[0], "line": b["start"] + 1, "ports": ports, "roots": roots, "log": log,
                "detectedFolder": det, "name": m.get("name") if isinstance(m.get("name"), str) else None,
                "folder": m.get("folder") if isinstance(m.get("folder"), str) else None})
print(json.dumps(res))
`)} ${shq(JSON.stringify(mine))}`

export async function listSites(hostId: string, root: string): Promise<{ sites: Site[]; other: OtherSite[] }> {
  const r = await run(hostId, `for f in ${shq(root)}/*/${CONF_JSON}; do [ -f "$f" ] && { echo "@@$(dirname "$f")"; cat "$f"; }; done; true`)
  const sites: Site[] = []
  for (const part of r.stdout.split('@@').slice(1)) {
    const nl = part.indexOf('\n')
    const dir = part.slice(0, nl).trim()
    try {
      const site = sanitizeSite(JSON.parse(part.slice(nl + 1)), dir)
      if (site) sites.push(site)
    } catch { /* broken file: skip */ }
  }
  let other: OtherSite[] = []
  try {
    const o = await run(hostId, LIST_OTHER_PY(sites.map((s) => s.domain)), 30000)
    const raw = JSON.parse(o.stdout.trim().split('\n').pop() || '[]')
    other = (Array.isArray(raw) ? raw : []).map((x: any): OtherSite | null => {
      const hosts = (Array.isArray(x.hosts) ? x.hosts : []).filter((h: unknown) => typeof h === 'string' && validDomain(h))
      if (!hosts.length) return null
      const path = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && !/[\0\n]/.test(v) ? v : undefined)
      return {
        hosts, domain: hosts[0], line: +x.line || 0,
        ports: (Array.isArray(x.ports) ? x.ports : []).filter((p: unknown) => Number.isInteger(p) && (p as number) > 0 && (p as number) < 65536),
        roots: (Array.isArray(x.roots) ? x.roots : []).map(path).filter(Boolean) as string[],
        log: !!x.log, detectedFolder: path(x.detectedFolder),
        name: typeof x.name === 'string' ? x.name.slice(0, 80) : undefined, folder: path(x.folder),
      }
    }).filter((x: OtherSite | null): x is OtherSite => !!x)
  } catch { /* no python3 or unreadable Caddyfile */ }
  return { sites: sites.sort((a, b) => b.created - a.created), other }
}

/** Name and folder the user gave a Caddyfile site (kept in ~/.sshos/websites/external.json). */
export async function saveOtherMeta(hostId: string, home: string, domain: string, meta: { name?: string; folder?: string }) {
  const file = `${home}/.sshos/websites/external.json`
  await run(hostId, `mkdir -p ${shq(home + '/.sshos/websites')}`)
  let all: Record<string, unknown> = {}
  try { all = JSON.parse(await api.fs.readText(hostId, file)) } catch { /* first time */ }
  if (!all || typeof all !== 'object' || Array.isArray(all)) all = {}
  all[domain] = { name: meta.name?.trim() || undefined, folder: meta.folder?.trim() || undefined }
  await api.fs.writeText(hostId, file, JSON.stringify(all, null, 2) + '\n')
}

/**
 * Terminal command (sudo) that adds `log { format json }` to one site block of the main Caddyfile,
 * so its visits show up in the statistics. The new file is checked with `caddy adapt` first, a
 * backup is kept and the old file comes back if Caddy refuses to reload.
 */
export function enableLogCommand(domains: string[]) {
  domains = domains.filter((d) => validDomain(d))
  if (!domains.length) throw new Error('invalid domain')
  const py = CADDY_BLOCKS_PY + String.raw`
import sys
p, wanted = sys.argv[1], sys.argv[2:]
lines = open(p, encoding="utf-8").read().split("\n")
todo, done = [], []
for b in blocks(lines):
    hs = hosts_of(b["head"])
    if not any(h in wanted for h in hs): continue
    if any(l.split()[0] in ("log", "log{") for l in b["body"] if l.split()):
        done.append(hs[0]); continue
    if lines[b["end"]].strip() != "}":
        sys.stderr.write("Skipping " + hs[0] + ": its block could not be edited safely.\n"); continue
    todo.append((b, hs[0]))
if not todo:
    sys.stderr.write("Nothing to change: statistics are already on" + (" for " + ", ".join(done) if done else "") + ".\n"); sys.exit(3)
for b, h in sorted(todo, key=lambda x: -x[0]["end"]):
    ind = "\t"
    for l in lines[b["start"] + 1:b["end"]]:
        if l.strip(): ind = l[:len(l) - len(l.lstrip())] or "\t"; break
    lines[b["end"]:b["end"]] = ["", ind + "# visitor statistics (added by SSH OS)", ind + "log {", ind * 2 + "format json", ind + "}"]
    sys.stderr.write("Statistics on for " + h + "\n")
sys.stdout.write("\n".join(lines))
`
  const d = domains.map(shq).join(' ')
  const label = domains.length === 1 ? domains[0] : `${domains.length} websites`
  // subshell: the Terminal types this into the login shell, which must survive an error
  return '(' + [
    `set -e`,
    `T=$(mktemp)`,
    `python3 -c ${shq(py)} ${CADDY_FILE} ${d} > "$T"`,
    `caddy adapt --config "$T" --adapter caddyfile >/dev/null`,
    `echo ${shq(`SSH OS turns on visitor statistics for ${label}. You'll be asked for your password once.`)}`,
    `sudo cp -p ${CADDY_FILE} ${CADDY_FILE}.before-sshos-log`,
    `sudo cp "$T" ${CADDY_FILE}`,
    `rm -f "$T"`,
    `RL() { caddy reload --config ${CADDY_FILE} --adapter caddyfile >/dev/null 2>&1 || sudo systemctl reload caddy; }`,
    `if ! RL; then sudo cp -p ${CADDY_FILE}.before-sshos-log ${CADDY_FILE}; RL || true; echo "Caddy did not accept it; the previous Caddyfile is back."; exit 1; fi`,
    `echo; echo "Done. Statistics start with the next visitor. Go back to SSH OS and press Refresh."`,
  ].join('; ') + ')'
}

/**
 * Site settings come from a file inside the site folder, which agents and other tools can write
 * to: only accept values that are safe to put into a shell command or the Caddy config.
 */
export function sanitizeSite(j: any, dir: string): Site | null {
  const slug = dir.split('/').pop() ?? ''
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug) || !/^\/[A-Za-z0-9._/-]+$/.test(dir)) return null
  const domain = String(j?.domain ?? '').trim().toLowerCase()
  if (!validDomain(domain)) return null
  const type: SiteType = j?.type === 'proxy' ? 'proxy' : 'static'
  const port = Number.isInteger(j?.port) && j.port > 0 && j.port < 65536 ? j.port : undefined
  if (type === 'proxy' && !port) return null
  const publicDir = /^[A-Za-z0-9._-]{1,64}$/.test(String(j?.publicDir ?? 'public')) && !String(j?.publicDir).includes('..') ? String(j?.publicDir ?? 'public') : 'public'
  return { slug, dir, domain, type, port, publicDir, name: String(j?.name ?? slug).replace(/[\r\n]/g, ' ').slice(0, 60) || slug, created: Number(j?.created) || 0 }
}

export function caddyBlock(s: Site) {
  // never write anything into the Caddy config that didn't pass validation
  const v = sanitizeSite(s, s.dir)
  if (!v) throw new Error('The website settings are not valid (domain, port or folder).')
  s = { ...v, name: s.name.replace(/[\r\n#{}]/g, ' ') }
  const body = s.type === 'proxy'
    ? `\treverse_proxy 127.0.0.1:${s.port}`
    : `\troot * ${s.dir}/${s.publicDir}\n\tfile_server`
  return `# Managed by SSH OS: ${s.name.replace(/[\r\n]/g, ' ')} (${s.dir})
${s.domain} {
\tencode zstd gzip
${body}
\tlog {
\t\tformat json
\t}
}
`
}

/**
 * Writes a site's Caddy file, checks the full config and applies it. On any error the previous
 * file is restored (and Caddy reloaded) so the running sites keep working.
 */
export async function applyCaddy(hostId: string, slug: string, block: string | null): Promise<{ ok: boolean; log: string }> {
  const f = `${SITES_CONF}/${slug}.caddy`
  const tmp = `${SITES_CONF}/.${slug}.caddy.new`
  if (block !== null) await api.fs.writeText(hostId, tmp, block)
  const r = await run(hostId, `F=${shq(f)}; T=${shq(tmp)}; B="$F.bak.$$"
[ -f "$F" ] && cp "$F" "$B"
${block !== null ? 'mv -f "$T" "$F"' : 'rm -f "$F"'}
if OUT=$(caddy adapt --config ${CADDY_FILE} --adapter caddyfile 2>&1 >/dev/null) && OUT2=$(caddy reload --config ${CADDY_FILE} --adapter caddyfile 2>&1); then
  rm -f "$B"; echo "APPLIED"
else
  echo "$OUT $OUT2" | tail -n 8
  if [ -f "$B" ]; then mv -f "$B" "$F"; else rm -f "$F"; fi
  caddy reload --config ${CADDY_FILE} --adapter caddyfile >/dev/null 2>&1
  echo "ROLLED_BACK"
fi`, 60000)
  return { ok: r.stdout.includes('APPLIED'), log: r.stdout.replace(/APPLIED|ROLLED_BACK/g, '').trim() }
}

export const STARTER_HTML = (name: string) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name.replace(/[<>&"]/g, '')}</title>
  <style>
    :root { color-scheme: light dark; --a: #6d5efc; --b: #ff6f91; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 17px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: radial-gradient(1200px 600px at 10% -10%, color-mix(in srgb, var(--a) 30%, transparent), transparent),
                  radial-gradient(900px 500px at 110% 110%, color-mix(in srgb, var(--b) 25%, transparent), transparent), Canvas; color: CanvasText; }
    main { max-width: 640px; padding: 40px 24px; text-align: center; }
    h1 { font-size: clamp(2.2rem, 6vw, 3.6rem); line-height: 1.1; margin: 0 0 16px;
      background: linear-gradient(90deg, var(--a), var(--b)); -webkit-background-clip: text; background-clip: text; color: transparent; }
    p { opacity: .75; margin: 0 0 28px; }
    a.btn { display: inline-block; padding: 12px 22px; border-radius: 999px; background: linear-gradient(90deg, var(--a), var(--b)); color: #fff; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <main>
    <h1>${name.replace(/[<>&"]/g, '')}</h1>
    <p>This website is live. Edit <code>public/index.html</code> or ask Claude Code or Codex to build it for you.</p>
    <a class="btn" href="#">Coming soon</a>
  </main>
</body>
</html>
`

export async function createSite(hostId: string, root: string, s: Omit<Site, 'dir' | 'created' | 'slug'> & { slug: string; starter: boolean }): Promise<{ site?: Site; log: string }> {
  const dir = `${root}/${s.slug}`
  const exists = await run(hostId, `[ -e ${shq(dir)} ] && echo EXISTS; true`)
  if (exists.stdout.includes('EXISTS')) return { log: `The folder ${dir} already exists.` }
  const site: Site = { slug: s.slug, name: s.name, domain: s.domain.trim().toLowerCase(), type: s.type, port: s.port, publicDir: 'public', dir, created: Date.now() }
  let block: string
  try { block = caddyBlock(site) } catch (e: any) { return { log: e.message } }
  await run(hostId, `mkdir -p ${shq(dir + '/public')} && chmod 755 ${shq(dir)} ${shq(dir + '/public')}`)
  if (s.type === 'static' && s.starter) await api.fs.writeText(hostId, `${dir}/public/index.html`, STARTER_HTML(s.name))
  await api.fs.writeText(hostId, `${dir}/${CONF_JSON}`, JSON.stringify({ name: site.name, domain: site.domain, type: site.type, port: site.port, publicDir: site.publicDir, created: site.created }, null, 2))
  await run(hostId, `cd ${shq(dir)} && [ -d .git ] || (command -v git >/dev/null && git init -q && printf '.sshos-site.json\\n' > .gitignore); true`)
  const a = await applyCaddy(hostId, site.slug, block)
  if (!a.ok) return { log: a.log || 'Caddy did not accept the configuration.' }
  return { site, log: '' }
}

export async function updateSite(hostId: string, site: Site) {
  // apply first: the site's own settings only change once Caddy accepted the new config
  let block: string
  try { block = caddyBlock(site) } catch (e: any) { return { ok: false, log: e.message } }
  const r = await applyCaddy(hostId, site.slug, block)
  if (r.ok) await api.fs.writeText(hostId, `${site.dir}/${CONF_JSON}`, JSON.stringify({ name: site.name, domain: site.domain, type: site.type, port: site.port, publicDir: site.publicDir, created: site.created }, null, 2))
  return r
}

export async function deleteSite(hostId: string, site: Site, deleteFiles: boolean) {
  const a = await applyCaddy(hostId, site.slug, null)
  if (!a.ok) return a
  if (deleteFiles) await run(hostId, `case ${shq(site.dir)} in /?*/?*) rm -rf -- ${shq(site.dir)} ;; esac`, 120000)
  return a
}

/** Is the site reachable over HTTPS (checked from the server)? */
export async function probe(hostId: string, domain: string): Promise<{ code: number; dns: string; ip: string }> {
  if (!validDomain(domain)) return { code: 0, dns: '', ip: '' }
  const r = await run(hostId, `getent ahostsv4 ${shq(domain)} | head -1 | cut -d' ' -f1; echo '@@'; curl -s -o /dev/null -w '%{http_code}' --max-time 12 ${shq(`https://${domain}/`)} 2>/dev/null; echo '@@'; (curl -4 -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | cut -d' ' -f1)`, 30000)
  const [dns, code, ip] = r.stdout.split('@@').map((x) => x.trim())
  return { dns, code: parseInt(code) || 0, ip }
}

// ------------------------------------------------------------------ statistics

export interface SiteStats {
  days: { day: string; requests: number; visitors: number; bytes: number }[]
  total: { requests: number; visitors: number; bytes: number; bots: number; errors: number }
  today: { requests: number; visitors: number }
  pages: [string, number][]
  referrers: [string, number][]
  statuses: [string, number][]
  browsers: [string, number][]
  since: string
}

const STATS_PY = (domains: string[], days: number) => `python3 -c '
import sys, json, datetime, collections
hosts = set(json.loads(sys.argv[1])); days = int(sys.argv[2])
today = datetime.date.today()
per = collections.OrderedDict(((today - datetime.timedelta(days=i)).isoformat(), [0, set(), 0]) for i in range(days - 1, -1, -1))
pages = collections.Counter(); refs = collections.Counter(); st = collections.Counter(); br = collections.Counter()
tot = [0, set(), 0, 0, 0]
for line in sys.stdin:
    if "\\"handled request\\"" not in line: continue
    try: j = json.loads(line)
    except Exception: continue
    rq = j.get("request") or {}
    host = (rq.get("host") or "").split(":")[0].lower()
    if host not in hosts: continue
    ip = rq.get("client_ip") or rq.get("remote_ip") or ""
    day = datetime.date.fromtimestamp(j.get("ts", 0)).isoformat()
    h = rq.get("headers") or {}
    ua = " ".join(h.get("User-Agent") or [])
    bot = any(k in ua.lower() for k in ("bot", "crawl", "spider", "slurp", "curl/", "python-", "wget", "monitor", "uptime"))
    size = int(j.get("size") or 0); code = int(j.get("status") or 0)
    tot[0] += 1; tot[2] += size
    if bot: tot[3] += 1
    if code >= 400: tot[4] += 1
    st[str(code)[0] + "xx" if code else "?"] += 1
    if day in per:
        per[day][0] += 1; per[day][2] += size
        if not bot: per[day][1].add(ip)
    if not bot:
        tot[1].add(ip)
        uri = (rq.get("uri") or "/").split("?")[0]
        if not any(uri.endswith(x) for x in (".css", ".js", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".webp", ".woff", ".woff2", ".map")):
            pages[uri] += 1
        ref = " ".join(h.get("Referer") or [])
        if ref:
            rh = ref.split("/")[2] if "//" in ref else ref
            if rh.split(":")[0].lower() not in hosts: refs[rh] += 1
        name = "Bot" if bot else "Edge" if "Edg/" in ua else "Chrome" if "Chrome/" in ua else "Safari" if "Safari/" in ua else "Firefox" if "Firefox/" in ua else "Other"
        br[name] += 1
    else:
        br["Bot"] += 1
t = per.get(today.isoformat(), [0, set(), 0])
print(json.dumps({"days": [{"day": d, "requests": v[0], "visitors": len(v[1]), "bytes": v[2]} for d, v in per.items()],
  "total": {"requests": tot[0], "visitors": len(tot[1]), "bytes": tot[2], "bots": tot[3], "errors": tot[4]},
  "today": {"requests": t[0], "visitors": len(t[1])},
  "pages": pages.most_common(10), "referrers": refs.most_common(8), "statuses": sorted(st.items()), "browsers": br.most_common(6),
  "since": list(per)[0]}))
' ${shq(JSON.stringify(domains.map((d) => d.toLowerCase())))} ${days}`

export async function siteStats(hostId: string, domains: string[], days = 30): Promise<SiteStats> {
  const r = await run(hostId, `${JOURNAL(`-${days}d`)} | ${STATS_PY(domains, days)}`, 120000)
  return JSON.parse(r.stdout.trim().split('\n').pop() || '{}')
}

// ------------------------------------------------------------------ agent sessions

export interface ClaudeSession { id: string; when: number; title: string; cwd: string }

/**
 * Claude Code conversations of an account, newest first. Only the lines that matter are parsed
 * (titles, the first prompt, the folder), so long conversations stay cheap to read.
 * `configDir` defaults to the active account; `cwd` limits the list to one folder.
 */
export async function claudeHistory(hostId: string, opts: { configDir?: string; cwd?: string; limit?: number } = {}): Promise<ClaudeSession[]> {
  const cfg = opts.configDir ? shq(opts.configDir) : '"$C"'
  const r = await run(hostId, `C=$(cat "$HOME/.sshos/claude/active" 2>/dev/null); C=\${C:-$HOME/.claude}
python3 -c ${shq(String.raw`
import os, sys, json, re, glob
base, want, limit = sys.argv[1], sys.argv[2], int(sys.argv[3])
pat = os.path.join(base, "projects", re.sub(r"[^A-Za-z0-9]", "-", want) if want else "*", "*.jsonl")
files = sorted(glob.glob(pat), key=lambda f: -os.path.getmtime(f))
out = []
for f in files:
    if len(out) >= limit: break
    title = custom = first = cwd = ""
    try:
        with open(f, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                if not cwd and '"cwd"' in line:
                    m = re.search(r'"cwd":"((?:[^"\\]|\\.)*)"', line)
                    if m: cwd = json.loads('"' + m.group(1) + '"')
                if '"custom-title"' in line or '"ai-title"' in line or '"type":"summary"' in line or (not first and '"type":"user"' in line):
                    try: j = json.loads(line)
                    except Exception: continue
                    t = j.get("type")
                    if t == "custom-title": custom = j.get("customTitle") or custom
                    elif t == "ai-title": title = j.get("aiTitle") or title
                    elif t == "summary" and not title: title = j.get("summary") or ""
                    elif t == "user" and not first:
                        c = (j.get("message") or {}).get("content")
                        if isinstance(c, list): c = " ".join(x.get("text", "") for x in c if isinstance(x, dict) and x.get("type") == "text")
                        if isinstance(c, str) and c.strip() and not c.lstrip().startswith("<"): first = c.strip()
    except OSError: continue
    if not (custom or title or first): continue
    if want and cwd and os.path.normpath(cwd) != os.path.normpath(want): continue
    out.append({"id": os.path.basename(f)[:-6], "when": int(os.path.getmtime(f) * 1000), "title": (custom or title or first)[:160], "cwd": cwd})
print(json.dumps(out))
`)} ${cfg} ${shq(opts.cwd ?? '')} ${opts.limit ?? 40}`, 60000)
  try { return JSON.parse(r.stdout.trim().split('\n').pop() || '[]') } catch { return [] }
}

/** Claude Code conversations started in a folder (active Claude account), newest first. */
export const claudeSessions = (hostId: string, dir: string) => claudeHistory(hostId, { cwd: dir, limit: 12 })

/** prefix for running Claude Code with the active account */
export const CLAUDE_ENV = `C=$(cat "$HOME/.sshos/claude/active" 2>/dev/null); [ -n "$C" ] && export CLAUDE_CONFIG_DIR="$C"; CL=$(command -v claude || echo "$HOME/.local/bin/claude");`
