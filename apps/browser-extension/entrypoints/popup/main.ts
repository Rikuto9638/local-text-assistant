import type {
  BrowserExtensionDiagnosticCommand,
  BrowserExtensionDiagnosticSnapshot,
} from '../../src/diagnostics'

const connection = browser.runtime.connect({ name: 'browser-extension-diagnostics' })

function element<T extends HTMLElement>(id: string): T {
  const value = document.getElementById(id)
  if (!value) {
    throw new Error(`Missing popup element: ${id}`)
  }
  return value as T
}

const statusLabels: Record<BrowserExtensionDiagnosticSnapshot['state'], string> = {
  connecting: 'Connecting',
  handshaking: 'Checking compatibility',
  connected: 'Connected',
  disconnected: 'Disconnected',
  error: 'Connection error',
}

const status = element('status')
const statusIndicator = element('status-indicator')
const portInput = element<HTMLInputElement>('port')
const portError = element('port-error')
const lastError = element('last-error')
const portForm = element<HTMLFormElement>('port-form')
const resetPort = element<HTMLButtonElement>('reset-port')

connection.onMessage.addListener((snapshot: BrowserExtensionDiagnosticSnapshot) => {
  status.textContent = statusLabels[snapshot.state]
  statusIndicator.dataset.state = snapshot.state
  portInput.value = String(snapshot.port)
  lastError.textContent = snapshot.lastError ?? ''
})

portForm.addEventListener('submit', (event) => {
  event.preventDefault()
  const port = Number(portInput.value)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    portError.textContent = 'Enter a port from 1024 to 65535.'
    return
  }
  portError.textContent = ''
  connection.postMessage({ type: 'set-port', port } satisfies BrowserExtensionDiagnosticCommand)
})

resetPort.addEventListener('click', () => {
  portError.textContent = ''
  connection.postMessage({ type: 'reset-port' } satisfies BrowserExtensionDiagnosticCommand)
})
