/**
 * Servers are not only Linux: Macs (Remote Login) and Windows PCs (OpenSSH Server) work too.
 * The OS is detected when connecting (ConnectionState.os).
 */
import type { ServerOs } from '../../../shared/types'
import { useStore } from './store'

export type { ServerOs }

export const OS_LABEL: Record<ServerOs, string> = { linux: 'Linux', macos: 'macOS', windows: 'Windows', unix: 'Unix', unknown: 'Unknown' }

export const serverOs = (id?: string): ServerOs => (id ? useStore.getState().conns[id]?.os : undefined) ?? 'unknown'
export const useServerOs = (id?: string): ServerOs => useStore((s) => (id ? s.conns[id]?.os : undefined) ?? 'unknown')

/** Unix-like systems run the shell scripts the apps send; Windows needs PowerShell. */
export const isUnixLike = (os: ServerOs) => os === 'linux' || os === 'macos' || os === 'unix'

/**
 * A command line that runs a PowerShell script on Windows, whether the SSH default shell is
 * cmd.exe or PowerShell: the script travels base64-encoded (UTF-16LE), so nothing needs quoting.
 */
export function powershell(script: string) {
  const bytes = new Uint8Array(script.length * 2)
  for (let i = 0; i < script.length; i++) {
    const c = script.charCodeAt(i)
    bytes[i * 2] = c & 255
    bytes[i * 2 + 1] = c >> 8
  }
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${btoa(bin)}`
}

/** Windows SFTP paths look like /C:/Users/name; this turns them into C:\Users\name for commands. */
export const winPath = (p: string) => p.replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\')

/**
 * PowerShell single-quoted string. PowerShell also treats the typographic single quotes
 * (‘ ’ ‚ ‛) as quote characters, so every one of them is doubled too.
 */
export const psq = (s: string) => `'${s.replace(/[\u0027\u2018\u2019\u201A\u201B]/g, (m) => m + m)}'`
