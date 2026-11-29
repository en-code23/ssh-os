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
export interface OtherSite { hosts: string[]; kind: string }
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

export async function listSites(hostId: string, root: string): Promise<{ sites: Site[]; other: OtherSite[] }> {
  const r = await run(hostId, `for f in ${shq(root)}/*/${CONF_JSON}; do [ -f "$f" ] && { echo "@@$(dirname "$f")"; cat "$f"; }; done; echo '@@@OTHER'
cat ${CADDY_FILE} 2>/dev/null | grep -vE '^\\s*#' | grep -E '\\{\\s*$' | grep -vE '^\\s' | sed 's/{\\s*$//'`)
  const [mine, other] = r.stdout.split('@@@OTHER')
  const sites: Site[] = []
  for (const part of mine.split('@@').slice(1)) {
    const nl = part.indexOf('\n')
    const dir = part.slice(0, nl).trim()
    try {
      const site = sanitizeSite(JSON.parse(part.slice(nl + 1)), dir)
      if (site) sites.push(site)
    } catch { /* broken file: skip */ }
  }
  const mineHosts = new Set(sites.map((s) => s.domain))
  const others: OtherSite[] = other.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ hosts: l.split(/[\s,]+/).filter(Boolean), kind: 'Caddyfile' }))
    .filter((o) => o.hosts.some((h) => validDomain(h.replace(/^https?:\/\//, ''))) && !o.hosts.some((h) => mineHosts.has(h)))
  return { sites: sites.sort((a, b) => b.created - a.created), other: others }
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

export interface ClaudeSession { id: string; when: number; title: string }

/** Claude Code conversations started in a folder (active Claude account), newest first. */
export async function claudeSessions(hostId: string, dir: string): Promise<ClaudeSession[]> {
  const r = await run(hostId, `C=$(cat "$HOME/.sshos/claude/active" 2>/dev/null); C=\${C:-$HOME/.claude}
python3 -c '
import os, sys, json, re, glob
base, cwd = sys.argv[1], sys.argv[2]
cand = os.path.join(base, "projects", re.sub(r"[^A-Za-z0-9]", "-", cwd))
out = []
for f in glob.glob(os.path.join(cand, "*.jsonl")):
    title = ""
    try:
        with open(f, encoding="utf-8", errors="replace") as fh:
            for i, line in enumerate(fh):
                if i > 400: break
                try: j = json.loads(line)
                except Exception: continue
                if j.get("type") == "summary" and j.get("summary"): title = j["summary"]; break
                if j.get("type") == "user" and not title:
                    c = (j.get("message") or {}).get("content")
                    if isinstance(c, list): c = " ".join(x.get("text", "") for x in c if isinstance(x, dict))
                    if isinstance(c, str) and c.strip() and not c.startswith("<"): title = c.strip()
    except OSError: continue
    out.append({"id": os.path.basename(f)[:-6], "when": int(os.path.getmtime(f) * 1000), "title": title[:140] or "Conversation"})
out.sort(key=lambda x: -x["when"])
print(json.dumps(out[:12]))
' "$C" ${shq(dir)}`)
  try { return JSON.parse(r.stdout.trim().split('\n').pop() || '[]') } catch { return [] }
}

/** prefix for running Claude Code with the active account */
export const CLAUDE_ENV = `C=$(cat "$HOME/.sshos/claude/active" 2>/dev/null); [ -n "$C" ] && export CLAUDE_CONFIG_DIR="$C"; CL=$(command -v claude || echo "$HOME/.local/bin/claude");`
