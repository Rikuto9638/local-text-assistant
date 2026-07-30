import { ActionMenu } from './components/action-menu'
import { CompletionPanel } from './components/completion-panel'
import { LoadingPanel } from './components/loading-panel'
import { MessagePanel } from './components/message-panel'
import { useSurfaceState } from './hooks/use-surface-state'

function App(): React.JSX.Element | null {
  const state = useSurfaceState()

  if (!state) {
    return null
  }

  switch (state.kind) {
    case 'completion':
      return <CompletionPanel state={state} />
    case 'menu':
      return <ActionMenu state={state} />
    case 'loading':
      return <LoadingPanel state={state} />
    case 'result':
    case 'error':
      return <MessagePanel state={state} />
  }
}

export default App
