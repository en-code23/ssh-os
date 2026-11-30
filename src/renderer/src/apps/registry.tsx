import { ComponentType, lazy } from 'react'
import type { AppId, Win } from '../lib/store'
import { Finder } from './Finder'
import { Terminal } from './Terminal'
import { Servers } from './Servers'

// Loaded the first time they open, so the app starts fast (Finder, Terminal and Servers are always ready).
const ActivityMonitor = lazy(() => import('./ActivityMonitor').then((m) => ({ default: m.ActivityMonitor })))
const CodeEditor = lazy(() => import('./CodeEditor').then((m) => ({ default: m.CodeEditor })))
const Console = lazy(() => import('./Console').then((m) => ({ default: m.Console })))
const NetworkUtility = lazy(() => import('./NetworkUtility').then((m) => ({ default: m.NetworkUtility })))
const Shortcuts = lazy(() => import('./Shortcuts').then((m) => ({ default: m.Shortcuts })))
const SettingsApp = lazy(() => import('./Settings').then((m) => ({ default: m.SettingsApp })))
const About = lazy(() => import('./About').then((m) => ({ default: m.About })))
const QuickLook = lazy(() => import('./QuickLook').then((m) => ({ default: m.QuickLook })))
const GetInfo = lazy(() => import('./GetInfo').then((m) => ({ default: m.GetInfo })))
const Minecraft = lazy(() => import('./minecraft/Minecraft').then((m) => ({ default: m.Minecraft })))
const Terraria = lazy(() => import('./terraria/Terraria').then((m) => ({ default: m.Terraria })))
const Codex = lazy(() => import('./Codex').then((m) => ({ default: m.Codex })))
const ClaudeCode = lazy(() => import('./ClaudeCode').then((m) => ({ default: m.ClaudeCode })))
const Websites = lazy(() => import('./Websites').then((m) => ({ default: m.Websites })))

export const COMPONENTS: Record<AppId, ComponentType<{ win: Win }>> = {
  finder: Finder,
  terminal: Terminal,
  servers: Servers,
  monitor: ActivityMonitor,
  editor: CodeEditor,
  console: Console,
  network: NetworkUtility,
  shortcuts: Shortcuts,
  settings: SettingsApp,
  about: About,
  quicklook: QuickLook,
  info: GetInfo,
  minecraft: Minecraft,
  terraria: Terraria,
  codex: Codex,
  claude: ClaudeCode,
  websites: Websites,
}
