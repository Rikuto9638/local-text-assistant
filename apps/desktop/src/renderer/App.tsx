import { FormEvent, useState } from 'react'

function App(): React.JSX.Element {
  const [prompt, setPrompt] = useState('')
  const [response, setResponse] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()

    if (!prompt.trim() || isLoading) return

    setIsLoading(true)
    setResponse('')
    setError('')

    try {
      setResponse(await window.assistant.infer(prompt))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '推論中にエラーが発生しました。')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main className="app-shell">
      <header>
        <p className="eyebrow">Foundry Local · phi-4-mini</p>
        <h1>Local Text Assistant</h1>
        <p className="description">入力内容はこの端末上で処理されます。</p>
      </header>

      <form onSubmit={handleSubmit}>
        <label htmlFor="prompt">プロンプト</label>
        <textarea
          id="prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="質問を入力してください"
          rows={7}
          disabled={isLoading}
          autoFocus
        />
        <button type="submit" disabled={isLoading || !prompt.trim()}>
          {isLoading ? '推論中…' : '送信'}
        </button>
      </form>

      <section className="response-panel" aria-live="polite" aria-busy={isLoading}>
        <h2>応答</h2>
        {isLoading && <p className="muted">初回はモデルの準備に数分かかる場合があります。</p>}
        {!isLoading && error && <p className="error">{error}</p>}
        {!isLoading && response && <p className="response">{response}</p>}
        {!isLoading && !error && !response && <p className="muted">応答はここに表示されます。</p>}
      </section>
    </main>
  )
}

export default App
