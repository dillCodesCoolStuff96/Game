import { useEffect, useState } from 'react'
import { loadFinal, saveFinal } from '../storage.js'

const blank = () => ({ name: '', prompt: '', answer: '' })

// Final Jeopardy setup: 3 categories, each with its question and answer.
export default function FinalEditor({ boardId }) {
  const [cats, setCats] = useState(null)
  const [saved, setSaved] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    loadFinal(boardId)
      .then((f) => {
        const list = [...(f.categories ?? [])]
        while (list.length < 3) list.push(blank())
        setCats(list)
        setSaved(list)
      })
      .catch((err) => setMessage(err.message))
  }, [boardId])

  if (!cats) return message ? <p className="error">{message}</p> : null
  const dirty = JSON.stringify(cats) !== JSON.stringify(saved)
  const set = (i, fields) => setCats(cats.map((c, j) => (j === i ? { ...c, ...fields } : c)))

  async function handleSave() {
    setBusy(true)
    setMessage('')
    try {
      await saveFinal(boardId, { categories: cats })
      setSaved(cats)
      setMessage('Saved')
    } catch (err) {
      setMessage(err.message)
    }
    setBusy(false)
  }

  return (
    <section className="card stack">
      <h2>Final Jeopardy</h2>
      <p className="muted small">
        Three categories show on the TV and one is picked at random. Teams wager on their phones,
        then get 60 seconds to type an answer. Start it with the Final Jeopardy button on the TV.
      </p>
      <ol className="final-editor">
        {cats.map((c, i) => (
          <li key={i} className="stack">
            <input placeholder={`Category ${i + 1} (e.g. U.S. Presidents)`} value={c.name} onChange={(e) => set(i, { name: e.target.value })} />
            <input placeholder="Question (shown after the wagers)" value={c.prompt} onChange={(e) => set(i, { prompt: e.target.value })} />
            <input placeholder="Answer (on your admin phone and at the end)" value={c.answer} onChange={(e) => set(i, { answer: e.target.value })} />
          </li>
        ))}
      </ol>
      <div className="editor-actions">
        <button type="button" className="primary" disabled={busy || !dirty} onClick={handleSave}>
          {busy ? 'Saving…' : 'Save Final Jeopardy'}
        </button>
        {message && <span className="muted">{message}</span>}
      </div>
    </section>
  )
}
