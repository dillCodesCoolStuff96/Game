import { useEffect, useRef, useState } from 'react'
import { LIBRARY, MOMENT_OPTIONS, SOUNDBOARD_PICKS } from '../soundLibrary.js'
import { MOMENTS, playUrl, toggleUrl } from '../sounds.js'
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
  const stock = sounds.stock ?? {}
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
        Each moment plays a game-show sound effect (pick one, ▶ to preview). Record your own (or
        pick an audio file) and it plays instead. Effects stream from Mixkit; if one can't load,
        the built-in beep plays. Board music: upload a song (mp3, under 10 MB) and it loops quietly
        on the TV whenever the board is up; press M on the TV to mute it.
      </p>

      <ul className="sound-list">
        {MOMENTS.map(([key, label]) => (
          <li key={key}>
            <span className="sound-label">{label}</span>
            <EffectPicker
              value={stock[key] ?? MOMENT_OPTIONS[key]?.[0] ?? 'builtin'}
              options={MOMENT_OPTIONS[key] ?? ['builtin']}
              board={board}
              recorded={Boolean(moments[key])}
              onChange={(id) => save({ ...sounds, stock: { ...stock, [key]: id } })}
            />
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
        On the TV keyboard, keys 1–9 and 0 play these in order (any time, even during the wheel or
        bonus games). They're also buttons on your admin phone (?admin=CODE).
      </p>
      <ul className="sound-list">
        {board.map((item, i) => (
          <li key={item.url}>
            <span className="sound-key">{i < 10 ? (i + 1) % 10 : ''}</span>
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
          <select
            value=""
            aria-label="Add a library sound"
            onChange={(e) => {
              const pick = LIBRARY[e.target.value]
              if (pick) save({ ...sounds, board: [...board, { label: pick.name, url: pick.url }] })
            }}
          >
            <option value="">+ Add a sound effect…</option>
            {SOUNDBOARD_PICKS.map((id) => (
              <option key={id} value={id}>
                {LIBRARY[id].name}
              </option>
            ))}
          </select>
        </li>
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
    } catch (err) {
      // Say why, so it's fixable: no mic plugged in vs. permission blocked.
      const reason = {
        NotFoundError: 'No microphone found on this device. Try recording on your phone, or use File…',
        NotAllowedError: 'Mic access is blocked. Click the icon left of the address bar → Microphone → Allow, then reload',
        NotReadableError: 'The mic is busy (another app is using it) or blocked by Windows privacy settings',
        SecurityError: 'Mic access is blocked. Click the icon left of the address bar → Microphone → Allow, then reload',
      }[err?.name]
      setError(reason ?? `Couldn't use the microphone (${err?.name || 'unknown error'})`)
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
          <button type="button" className="secondary small-button" onClick={() => toggleUrl(url)}>
            ▶ Play / ■ Stop
          </button>
          {onClear && (
            <button type="button" className="link small" onClick={onClear}>
              Remove recording
            </button>
          )}
        </>
      )}
      {error && <span className="error small">{error}</span>}
    </span>
  )
}

// Pick the library effect for a moment (or the built-in sound), with a preview.
// Your soundboard clips are offered too (stored by URL).
function EffectPicker({ value, options, board = [], recorded, onChange }) {
  const url = value?.startsWith('http') ? value : value !== 'builtin' ? LIBRARY[value]?.url : null
  return (
    <span className="effect-picker">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Sound effect">
        <optgroup label="Sound effects">
          {options.map((id) => (
            <option key={id} value={id}>
              {id === 'builtin' ? 'Built-in beep' : id === 'none' ? 'No music (upload a song with File…)' : LIBRARY[id]?.name}
            </option>
          ))}
        </optgroup>
        {board.length > 0 && (
          <optgroup label="Your soundboard clips">
            {board.map((item) => (
              <option key={item.url} value={item.url}>
                🎤 {item.label}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <button type="button" className="secondary small-button" disabled={!url} onClick={() => url && playUrl(url)}>
        ▶
      </button>
      {recorded && <span className="muted small">(your recording plays)</span>}
    </span>
  )
}
