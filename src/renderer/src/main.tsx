import './tauri-bridge'
import { createRoot } from 'react-dom/client'
import '@xterm/xterm/css/xterm.css'
import './styles/global.css'
import { Desktop } from './components/Desktop'
import { trackVisualViewport } from './lib/platform'

trackVisualViewport()

createRoot(document.getElementById('root')!).render(<Desktop />)
