import { useEffect, useState } from 'react'

type HelloResponse = {
  message: string
}

function App() {
  const [message, setMessage] = useState('Ładowanie odpowiedzi API...')

  useEffect(() => {
    const controller = new AbortController()

    async function loadHelloMessage() {
      try {
        const response = await fetch('/api/hello', { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`API zwróciło błąd: ${response.status}`)
        }

        const data = (await response.json()) as HelloResponse
        setMessage(data.message)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }

        setMessage('Nie udało się pobrać wiadomości z backendu.')
      }
    }

    void loadHelloMessage()
    return () => controller.abort()
  }, [])

  return (
    <main className="hello-card">
      <h1>Electric car helper</h1>
      <p>{message}</p>
    </main>
  )
}

export default App
