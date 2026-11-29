# SSH OS

**[Website & downloads](https://en-code23.github.io/ssh-os/)** · macOS & Windows

A macOS-style desktop for managing your servers. Native app for macOS and Windows built with [Tauri](https://tauri.app): about a 6 MB download.
It started as a rewrite of [cube-ssh](https://github.com/Mhyar-nsi/cube-ssh).

## Features

- **Multiple servers** — save as many as you like, connect to several at once, switch from the menu bar, Finder sidebar, Dock or Spotlight. Import hosts from `~/.ssh/config`.
- **SSH, SFTP, FTP, FTPS** — password, key file (with passphrase) or ssh-agent auth. Passwords are encrypted with the macOS Keychain (`safeStorage`). SSH host keys are pinned on first connect, and a changed key blocks the connection.
- **Finder** — icon, list and column views. Sidebar favorites, back/forward, path bar and search. Drag and drop from macOS to upload, drag between folders or servers to move or copy, and copy/cut/paste across servers. Rename, duplicate, compress and extract, Get Info with chmod, Quick Look (space), "Open with Mac App", download, marquee selection and type-to-select.
- **Terminal** — xterm.js with tabs (each tab can be a different server), themes and clickable links.
- **Code Editor** — CodeMirror 6 with syntax highlighting for ~20 languages, tabs, ⌘S, and unsaved-changes guards.
- **Activity Monitor** — live CPU, memory and network graphs, a process list with quit or force quit, disks, and **systemd services** (start, stop, restart, logs).
- **Console** — journal, kernel, syslog, auth, nginx and custom log files, with live streaming and a filter.
- **Network Utility** — interface info, ping, traceroute, port scan, DNS lookup and HTTP timing, all run *from* the server.
- **Shortcuts** — one-click saved commands, either global or per server; run inline or in a Terminal.
- **System Settings** — light/dark/auto appearance, accent color, wallpapers, Dock size and magnification, terminal font and theme.
- **Connect at startup:** mark servers to connect automatically when SSH OS opens (in the server's settings or its right-click menu).

## Develop

Needs Node 20+ and Rust (stable).

```bash
npm install
npm run dev          # Tauri dev app with hot reload
npm run typecheck
npm run build        # release app + installers in src-tauri/target/release/bundle
```

### Architecture

- `src/renderer`: the React UI (desktop, window manager, Dock, menu bar, Spotlight, all apps).
- `src/renderer/src/tauri-bridge.ts`: `window.api` on top of Tauri IPC/events. It also handles native file drops and window controls.
- `src-tauri/src`: the Rust backend.
  - `remote.rs`: SSH via `russh`, SFTP via `russh-sftp`, FTP/FTPS via `suppaftp`, plus exec, streams and terminals.
  - `transfers.rs`: uploads, downloads and copies between servers.
  - `store.rs`: settings and servers. Passwords live in the OS keychain.
  - `ipc.rs`: the IPC dispatcher.
  - `updater.rs`: self-updater (GitHub releases + SHA-256 verification).
  - `lib.rs`: menu and window setup.


## Minecraft Servers app

When SSH OS finds a Minecraft Java server on a connected machine, a **Minecraft Servers** app appears in the Dock. It looks for any `server.properties` up to 4 levels deep under `~`, `/opt`, `/srv`, `/home`, `/var/games`, `/mnt` and `/data`. You can set it to always show in System Settings → Desktop & Dock.

- **Create servers:** a wizard sets up Paper (recommended), Purpur, Folia, Fabric or Vanilla. The newest Minecraft version is selected automatically. It downloads Java (Eclipse Temurin, no sudo) when needed and verifies checksums. It also asks you to accept the EULA.
- **Sized for your players:** pick how many players you expect (1–5 up to 51–100). SSH OS sets memory, view and simulation distance and the player limit for that number on your machine, and warns when the machine is too small.
- **Duplicate servers:** copy a server (with or without its worlds) to a new folder with its own port, schedules and identity. Running servers pause saving briefly so the copy is consistent.
- **Compatibility:** every installed plugin, mod, data pack and resource pack is checked against the server's Minecraft version and software (Modrinth data, `plugin.yml` api-version, Fabric version ranges). Incompatible ones are flagged with the reason, and search results show whether they support your version.
- **New Minecraft versions:** the overview shows when a newer version is out; Updates → "Update to …" backs up the worlds, switches the server and restarts it.
- **Bedrock players:** one click installs Geyser and Floodgate (official builds, checksum-verified) so phone, console and Windows players can join. Add them to the whitelist, ops or bans with their Xbox gamertag (or XUID). Players who were turned away by the whitelist are listed with an "Add" button. Bedrock players carry a badge everywhere, including on the server website.
- **Plugin updates and configs:** updates are checked automatically when you open Content ("Update All"), and each plugin's config files open in the Code Editor from the gear button.
- **Manage servers:**
  - Start, stop and restart, with a warning countdown, in a tmux/screen session (or in the background).
  - Restart on crash, start on boot, and scheduled restarts.
  - A live console with command history.
- **Every setting:** a typed `server.properties` editor with help for each key. Startup and Java options (memory, Aikar's or Paper's flags, custom start command). Quick access to bukkit, spigot, paper and purpur configs.
- **Add-ons:** search and install plugins, mods, data packs and resource packs from **Modrinth**, **Hangar** and **SpigotMC** (Spiget). It installs required dependencies, enables or disables add-ons, checks for updates by file hash, and updates in one click. External SpigotMC/Hangar downloads are looked up on GitHub releases.
- **Automatic updates:** `.sshos/update.py` runs from cron and updates the server jar (newest build of the same version, optionally new Minecraft versions) and add-ons. It keeps old jars for rollback, and can restart afterwards or apply the update at the next restart.
- **Backups:** world or full backups on a schedule with retention. The server pauses saving while a backup runs. You can restore (the previous files are kept), download or delete backups.
- **Players and worlds:**
  - Ops, whitelist and bans, live or offline (the app looks up UUIDs with Mojang).
  - Online players with kick, ban, game mode and message actions.
  - Switch, reset, download or upload worlds, and edit game rules (both old and 26.x rule names).
- **Delete a server:** you must type the server name to confirm. It stops the server, removes its cron jobs and deletes the folder.

Everything SSH OS adds lives in `<server>/.sshos/`. The scripts are plain `sh` and `python3`, so you can also run them yourself, e.g. `sh .sshos/ctl.sh restart`.

## Terraria Servers app

Always in the Dock by default (can be set to "When detected" or "Never" under System Settings → Desktop & Dock).

- **TShock** (recommended; x86_64 and ARM), **tModLoader** and the **official server** (x86_64). The newest release is installed and verified, and TShock's .NET runtime is installed into `~/.sshos/dotnet` without sudo.
- **Sized for your players:** player presets set the player limit, world size and network settings, with memory warnings.
- Start, stop and restart in the background, a live console, crash restarts, start on boot, scheduled restarts and backups, duplicating servers, and updates of the server software.
- **Worlds:** switch, create (size, difficulty, seed), upload and download.
- **Settings:** every `serverconfig.txt` key has a typed editor and help, plus TShock's config files.
- **TShock plugins:** search GitHub (`tshock-plugin`), install from releases, update, and edit plugin config. Plugins built for an older TShock are flagged.
- **tModLoader mods:** search the Steam Workshop, then install, update and enable or disable mods (via SteamCMD, installed automatically; x86_64 only). Mods not made for the current tModLoader are flagged.
- On first start, the overview shows the TShock admin setup code.
- **New Terraria versions:** the overview shows when a newer Terraria is out. If TShock doesn't support it yet, you can switch the server to the official server (worlds backed up and kept) and switch back once TShock catches up; SSH OS tells you when it has.

## Server website and world maps

Every Minecraft and Terraria server can have its own private website, created in the setup wizard or in the server's **Website** tab.

- **Two passwords.** The player password shows status, who is online, world details and a zoomable map. The admin password also shows characters and inventories (TShock server-side characters, Minecraft player data and statistics), the seed and the console log.
- **HTTPS** with a self-signed certificate made on the server; the app shows its fingerprint. Passwords are stored only as PBKDF2 hashes. The site is read-only and limits login attempts.
- Starts with the server, on boot and is restarted if it stops. It needs Python 3 and OpenSSL on the server, both preinstalled on most Linux systems. The default port is the game port + 1000; open it in your firewall to reach the site from outside. The Website tab detects ufw or firewalld and opens the website and game ports for you (needs sudo once).
- **World maps** are drawn from the real world files: Terraria shows the whole world, with spawn, dungeon and town NPCs marked. Minecraft shows the explored area around spawn with biome colors. Both appear in the app (**Worlds → Map & Seed**) and on the website.
- **Seeds:** see and copy each world's seed. Minecraft seeds open on an interactive biome and structure map (Chunkbase).
- **Terraria worlds** offer every in-game option: size, difficulty (Journey, Classic, Expert, Master), world evil (Corruption or Crimson; TShock), every secret seed and a custom seed. **Preview** generates the world on the server without stopping it, shows the map and lets you keep it or try another seed.

## Codex

The Codex app installs OpenAI's Codex CLI on any SSH server with the official installer (`~/.local/bin` and `~/.codex/packages`, no sudo, checksum-verified) and keeps it updated. Sign in with ChatGPT (device code) or an API key.

- **Chat window:** talk to Codex in a native window. Messages stream in; commands appear with their live output; file edits appear as colored diffs, along with plans and reasoning summaries. Approve or decline commands and file changes with buttons, answer Codex's questions, and stop a turn. Earlier chats are listed and can be continued.
- **Choose the folder and permissions** for each chat: Auto (edits inside the folder), Ask first, Read only or Full access. Pick the model and reasoning effort.
- It uses Codex's own app-server protocol (the one the official IDE extensions use) over SSH, so chats are shared with the Codex terminal interface. Any chat can also be opened there, and Finder folders have an "Open Codex Here" item.

## Claude Code

The Claude Code app installs Anthropic's Claude Code on any SSH server with the official installer (`~/.local/bin`, no sudo, checksum-verified) and keeps it updated.

- **Several accounts:** add a second (or third) account, sign each in with a Claude subscription or the Anthropic Console, and switch with one click. Each account keeps its own sign-in, settings and history (its own `CLAUDE_CONFIG_DIR`). The active account is used when you start Claude Code from SSH OS and by `claude` in new terminal sessions.
- **Start it** in any folder with a permission mode (Ask first, Accept edits, Plan, Auto, No limits), optionally continuing the last conversation. Finder folders have an "Open Claude Code Here" item.

## Websites

The Websites app creates and manages websites served by Caddy on a server.

- **One-time setup:** you enter your sudo password once. A user-owned `/etc/caddy/sites` folder is imported by your Caddyfile (a backup is kept), a sites folder is created (default `/srv/websites`), and you get read access to Caddy's logs. Existing sites are untouched.
- **New website in seconds:** pick a name. The domain defaults to a subdomain of the domain your server already uses (wildcard DNS is detected), or you enter your own domain and SSH OS checks its DNS. Choose website files (with an optional starter page) or an app on a port (reverse proxy). Caddy gets the HTTPS certificate automatically.
- **Safe config changes:** each site has its own Caddy file. Every change is checked with `caddy adapt` and applied through Caddy's local admin API without sudo. If Caddy rejects it, the previous config is restored.
- **Statistics** from Caddy's access logs: visitors, page requests, data sent and errors per day, top pages, referrers, browsers and response codes.
- **Sessions:** start a new Claude Code session in the site's folder, continue the last one, resume earlier conversations from a list, or open the folder in the Codex chat.

## Download

Get the latest build from the [website](https://en-code23.github.io/ssh-os/) or the [Releases page](https://github.com/en-code23/ssh-os/releases/latest):

- macOS Apple Silicon: `SSH-OS-mac-arm64.dmg`
- macOS Intel: `SSH-OS-mac-x64.dmg`
- Windows 10/11: `SSH-OS-Setup-x64.exe`

The app updates itself (`src-tauri/src/updater.rs`). It checks GitHub for a new release at startup and every 6 hours, downloads the file for your platform, and verifies the SHA-256 checksum that GitHub publishes for every release file; it refuses to install anything without one. You can change this under System Settings → Software Update.

Releases are built by GitHub Actions (`.github/workflows/release.yml`) when a `v*` tag is pushed. No secrets are needed. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` first.

On Windows the shortcuts use Ctrl instead of ⌘. A few shortcuts that would clash with shell keys in the terminal are different on Windows, e.g. Ctrl+Shift+T for a new tab and Ctrl+Alt+N for a new Finder window.
