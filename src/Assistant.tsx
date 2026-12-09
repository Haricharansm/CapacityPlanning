import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'

const suggestions = [
  'Which peak-week option meets every due date?',
  'Why are orders late in the selected plan?',
  'How much labor does the extra shift need?',
]

type OrderEvidence = { id: string; week: string; detail: string; options: { scenario: string; completion: string; status: string }[] }

export function Assistant({ facts }: { facts: { briefing: string; staffingNote: string; orders: OrderEvidence[] } }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [orderEvidence, setOrderEvidence] = useState<OrderEvidence[]>([])
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function ask(value: string) {
    const query = value.trim()
    if (!query || request.current) return
    setQuestion(query)
    setAnswer('')
    setError('')
    const orderIds = [...new Set(query.toUpperCase().match(/\b(?:SO|EL)-\d+\b/g) ?? [])]
    const matched = facts.orders.filter(order => orderIds.includes(order.id))
    setOrderEvidence(matched)
    const missing = orderIds.filter(id => !matched.some(order => order.id === id))
    if (missing.length) setError(`No order details for ${missing.join(', ')} in this plant's snapshot.`)
    if (orderIds.length) return
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    try {
      const response = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: query, facts: { briefing: facts.briefing } }),
        signal: controller.signal,
      })
      if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error('Start the Python AI server to ask questions. See the README for local setup.')
      }
      const data = await response.json()
      if (!response.ok || typeof data.answer !== 'string') {
        throw new Error(data.error || 'The local assistant could not answer.')
      }
      setAnswer(data.answer)
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof TypeError ? 'The Python AI server is unavailable. See the README for local setup.'
          : err instanceof Error ? err.message : 'The local assistant is unavailable.')
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void ask(question)
  }

  return <section className="panel assistant" id="assistant">
    <div className="panel-heading"><div><h2><Sparkles size={17}/> Ask the plan</h2><p>Ask the local AI about due dates, capacity, or staffing.</p></div></div>
    <div className="assistant-body">
      <form onSubmit={submit}>
        <label htmlFor="planning-question">Planning question</label>
        <div className="assistant-input"><input id="planning-question" value={question} maxLength={500}
          placeholder="What changes if we prebuild?" onChange={event => setQuestion(event.target.value)} />
          <button type="submit" disabled={pending || !question.trim()}>Ask <ArrowRight size={15}/></button></div>
      </form>
      <div className="assistant-examples">
        {suggestions.map(prompt => <button key={prompt} type="button" disabled={pending} onClick={() => void ask(prompt)}>{prompt}</button>)}
      </div>
      <div aria-live="polite" aria-busy={pending}>
        {pending && <p className="assistant-result">The local model is generating an answer…</p>}
        {orderEvidence.map(order => <div className="assistant-result" key={order.id}>
          <strong>Calculated order evidence · {order.week}</strong>
          <p>{order.detail}</p>
          {order.options.length > 0 && <ul>{order.options.map(option => <li key={option.scenario}>
            {option.scenario} · {option.status} · {option.completion}
          </li>)}</ul>}
        </div>)}
        {answer && <div className="assistant-result">
          <strong>AI response</strong>
          <p>{answer}</p>
          {facts.staffingNote && <p><strong>{facts.staffingNote}</strong></p>}
          <details><summary>View planning facts used</summary><p>{facts.briefing}</p></details>
        </div>}
        {error && <p className="assistant-result assistant-error">{error}</p>}
      </div>
    </div>
  </section>
}
