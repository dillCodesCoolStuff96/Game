import { useEffect, useRef, useState } from 'react'
import { MOMENTS, playUrl } from '../sounds.js'
import { loadSounds, saveSounds, uploadSound } from '../storage.js'

// Sounds: record your own clip (or pick an audio file) for each game moment,
// and build a soundboard you can fire from your admin phone during the game.
export default function SoundsEditor({ boardId }) {
  const [sounds, setSounds] = useState(null)
  const [message, setMessage] = useState('')
  const [newLabel, setNewLabel] = useState('')

  useEffect(() => {
    loadSounds(boardId)
      .then(setSounds)
      .catch((err) => setMessage(err.message))
  }, [boardId])

  if (!sounds) return message ? <p className="error">{message}</p> : null

  const moments = sounds.moments ?? {}
  const board = sounds.board ?? []

  async function save(next) {
    setSounds(next)
    try {
      await saveSounds(boardId, next)
      setMessage('Saved')
    } catch (err) {
      setMessage(err.message)
    }
  }

  async function store(blob, apply) {
    setMessage('Uploading…')
    try {
      apply(await uploadSound(blob))
    } catch (err) {
      setMessage(err.message)
    }
  }

  return (
    <section className="card stack sounds-editor">
      <h2>Sounds</h2>
      <p className="muted small">
        Record your own sound for any moment (or pick an audio file). Moments without one keep the
        built-in sound. Record on the device whose mic you want, and keep clips short.
      </p>

      <ul className="sound-list">
        {MOMENTS.map(([key, label]) => (
          <li key={key}>
            <span className="sound-label">{label}</span>
            <SoundSlot
              url={moments[key]}
              onRecorded={(blob) =>
                store(blob, (url) => save({ ...sounds, moments: { ...moments, [key]: url } }))
              }
              onClear={() => {
                const next = { ...moments }
                delete next[key]
                save({ ...sounds, moments: next })
              }}
            />
          </li>
        ))}
      </ul>

      <h3>Soundboard</h3>
      <p className="muted small">
        Buttons on your admin phone (?admin=CODE). Tap one during the game and it plays on the TV.
      </p>
      <ul className="sound-list">
        {board.map((item, i) => (
          <li key={item.url}>
            <span className="sound-label">{item.label}</span>
            <button type="button" className="secondary small-button" onClick={() => playUrl(item.url)}>
              ▶ Play
            </button>
            <button
              type="button"
              className="remove"
              aria-label={`Remove ${item.label}`}
              onClick={() => save({ ...sounds, board: board.filter((_, j) => j !== i) })}
            >
              ×
            </button>
          </li>
        ))}
        <li className="sound-new">
          <input
            placeholder="Name it (e.g. Sad trombone)"
            maxLength={30}
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
          />
          <SoundSlot
            disabled={!newLabel.trim()}
            onRecorded={(blob) =>
              store(blob, (url) => {
                save({ ...sounds, board: [...board, { label: newLabel.trim(), url }] })
                setNewLabel('')
              })
            }
          />
        </li>
      </ul>
      {message && <p className="muted small">{message}</p>}
    </section>
  )
}

// Record / upload / play / clear one clip.
function SoundSlot({ url, onRecorded, onClear, disabled = false }) {
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState('')
  const recorder = useRef(null)

  async function start() {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks = []
      const rec = new MediaRecorder(stream)
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
        if (blob.size) onRecorded(blob)
      }
      rec.start()
      recorder.current = rec
      setRecording(true)
    } catch {
      setError('No microphone (allow mic access in the browser)')
    }
  }

  function stop() {
    recorder.current?.stop()
    recorder.current = null
    setRecording(false)
  }

  return (
    <span className="sound-slot">
      {recording ? (
        <button type="button" className="primary small-button recording" onClick={stop}>
          ■ Stop
        </button>
      ) : (
        <button type="button" className="secondary small-button" disabled={disabled} onClick={start}>
          ● Record
        </button>
      )}
      <label className={`secondary small-button file-button ${disabled ? 'disabled' : ''}`}>
        File…
        <input
          type="file"
          accept="audio/*"
          hidden
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files[0]
            if (file) onRecorded(file)
            e.target.value = ''
          }}
        />
      </label>
      {url && (
        <>
          <button type="button" className="secondary small-button" onClick={() => playUrl(url)}>
            ▶ Play
          </button>
          {onClear && (
            <button type="button" className="link small" onClick={onClear}>
              Use built-in
            </button>
          )}
        </>
      )}
      {error && <span className="error small">{error}</span>}
    </span>
  )
}
