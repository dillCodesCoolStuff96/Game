import { useEffect, useState } from 'react'
import { loadHotSeat, saveHotSeat } from '../storage.js'

// Hot Seat setup: easy solo questions and the base points (x the 1X-5X reel).
export default function HotSeatEditor({ boardId }) {
  const [setup, setSetup] = useState(null)
  const [saved, setSaved] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    loadHotSeat(boardId)
      .then((s) => {
        const next = { base: s.base ?? 50, questions: s.questions ?? [] }
        setSetup(next)
        setSaved(next)
      })
      .catch((err) => setMessage(err.message))
  }, [boardId])

  if (!setup) return message ? <p className="error">{message}</p> : null

  const dirty = JSON.stringify(setup) !== JSON.stringify(saved)
  const setQuestion = (i, fields) =>
    setSetup({ ...setup, questions: setup.questions.map((q, j) => (j === i ? { ...q, ...fields } : q)) })

  async function handleSave() {
    setBusy(true)
    setMessage('')
    try {
      const clean = { ...setup, questions: setup.questions.filter((q) => q.prompt.trim()) }
      await saveHotSeat(boardId, clean)
      setSetup(clean)
      setSaved(clean)
      setMessage('Saved')
    } catch (err) {
      setMessage(err.message)
    }
    setBusy(false)
  }

  return (
    <section className="card stack">
      <h2>Hot seat</h2>
      <p className="muted small">
        Sometimes, going back to the board spins a wheel of everyone's names. Whoever it lands on
        gets one of these easy questions (10 seconds). Right answer: the 1X–5X multiplier spins and
        their team wins base × multiplier. Your questions get spread out across the game, so all of
        them come up. Press J on the TV to start one yourself.
      </p>
      <label className="check">
        <span>
          Base points:{' '}
          <input
            type="number"
            className="inline-number"
            min="10"
            step="10"
            value={setup.base}
            onChange={(e) => setSetup({ ...setup, base: Math.max(10, Number(e.target.value) || 50) })}
          />{' '}
          (× 1–5)
        </span>
      </label>
      <ol className="hotseat-questions">
        {setup.questions.map((q, i) => (
          <li key={i}>
            <input
              placeholder="Question"
              value={q.prompt}
              onChange={(e) => setQuestion(i, { prompt: e.target.value })}
            />
            <input
              placeholder="Answer (shows on your admin phone)"
              value={q.answer}
              onChange={(e) => setQuestion(i, { answer: e.target.value })}
            />
            <button
              type="button"
              className="remove"
              aria-label="Remove question"
              onClick={() => setSetup({ ...setup, questions: setup.questions.filter((_, j) => j !== i) })}
            >
              ×
            </button>
          </li>
        ))}
      </ol>
      <div className="editor-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => setSetup({ ...setup, questions: [...setup.questions, { prompt: '', answer: '' }] })}
        >
          Add question
        </button>
        <button type="button" className="primary" disabled={busy || !dirty} onClick={handleSave}>
          {busy ? 'Saving…' : 'Save hot seat'}
        </button>
        {message && <span className="muted">{message}</span>}
      </div>
    </section>
  )
}
