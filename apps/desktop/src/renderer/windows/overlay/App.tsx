import { ActionMenu } from './components/action-menu'
import { ActionParameterPanel } from './components/action-parameter-panel'
import { ActionResultPanel } from './components/action-result-panel'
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
    case 'parameters':
      return <ActionParameterPanel state={state} />
    case 'loading':
    case 'applying':
      return <LoadingPanel state={state} />
    case 'result':
      return <ActionResultPanel state={state} />
    case 'error':
      return <MessagePanel state={state} />
  }
}

export default App
