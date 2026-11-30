import { useEffect, useState } from 'react'
import { loadSleighCrew, saveSleighCrew, uploadQuestionImage } from '../storage.js'

// Sleigh crew: pictures that pull Santa's sleigh across the TV (Christmas
// mode). Each fly-by picks 3 at random; with none, it's the reindeer.
export default function SleighEditor({ boardId }) {
  const [crew, setCrew] = useState(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    loadSleighCrew(boardId)
      .then(setCrew)
      .catch((err) => setMessage(err.message))
  }, [boardId])

  if (!crew) return message ? <p className="error">{message}</p> : null

  async function save(next) {
    setCrew(next)
    try {
      await saveSleighCrew(boardId, next)
      setMessage('Saved')
    } catch (err) {
      setMessage(err.message)
    }
  }

  async function add(files) {
    const list = [...files]
    if (list.length === 0) return
    setMessage(`Uploading ${list.length}…`)
    try {
      const urls = []
      for (const file of list) urls.push(await uploadQuestionImage(file))
      await save([...crew, ...urls])
    } catch (err) {
      setMessage(err.message)
    }
  }

  return (
    <section className="card stack">
      <h2>Sleigh crew</h2>
      <p className="muted small">
        In Christmas mode, Santa's sleigh flies across the TV every few minutes. Add pictures here
        (cartoon versions of everyone work great) and each fly-by picks 3 at random to pull it in
        place of the reindeer.
      </p>
      <ul className="sleigh-crew">
        {crew.map((url, i) => (
          <li key={url}>
            <img src={url} alt="" />
            <button
              type="button"
              className="remove"
              aria-label="Remove picture"
              onClick={() => save(crew.filter((_, j) => j !== i))}
            >
              ×
            </button>
          </li>
        ))}
        <li>
          <label className="sleigh-crew-add">
            + Add pictures
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                add(e.target.files)
                e.target.value = ''
              }}
            />
          </label>
        </li>
      </ul>
      {message && <p className="muted small">{message}</p>}
    </section>
  )
}
