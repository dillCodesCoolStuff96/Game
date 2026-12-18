import { useEffect, useState } from 'react'
import { navigate } from '../nav.js'
import { ensureBoard, loadBoard, renameCategory, updateQuestion, uploadQuestionImage } from '../storage.js'
import BoardView from './BoardView.jsx'
import BonusEditor from './BonusEditor.jsx'
import Match3Editor from './Match3Editor.jsx'
import SleighEditor from './SleighEditor.jsx'
import SoundsEditor from './SoundsEditor.jsx'
import HotSeatEditor from './HotSeatEditor.jsx'
import FinalEditor from './FinalEditor.jsx'
import SpotDiffImages from './SpotDiffImages.jsx'
import WheelEditor from './WheelEditor.jsx'

const typeTag = (q) => {
  if (q.kind === 'allplay') return 'All play'
  if (q.kind === 'drawing') return 'AI drawing'
  if (q.spotdiff) return 'Spot diff'
  return null
}

// Question setup: pick a square, then edit its question. A first piece of the
// full game editor; for now it covers buzz-in and spot-the-difference questions.
export default function BoardEditor() {
  const [boardId, setBoardId] = useState(null)
  const [board, setBoard] = useState(null)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')

  async function reload() {
    try {
      setBoard(await loadBoard(await ensureBoard()))
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    let active = true
    ensureBoard()
      .then(async (id) => {
        const next = await loadBoard(id)
        if (!active) return
        setBoardId(id)
        setBoard(next)
      })
      .catch((err) => active && setError(err.message))
    return () => {
      active = false
    }
  }, [])

  const category = (q) => board.find((c) => c.questions.some((x) => x.id === q.id))?.name

  return (
    <div className="editor">
      <header className="editor-header">
        <button type="button" className="link" onClick={() => navigate('?host')}>
          ← Host
        </button>
        <h1>Question setup</h1>
      </header>

      {error && <p className="error">{error}</p>}

      {editing ? (
        <QuestionForm
          key={editing.id}
          question={editing}
          category={category(editing)}
          onDone={async (saved) => {
            if (saved) await reload()
            setEditing(null)
          }}
        />
      ) : board ? (
        <>
          <p className="muted">Click a square to edit it, or click a category name to rename it.</p>
          <BoardView
            board={board}
            played={new Set()}
            onPick={setEditing}
            onReopen={setEditing}
            tag={typeTag}
            onRename={async (c, name) => {
              setError('')
              try {
                await renameCategory(c.id, name)
                await reload()
              } catch (err) {
                setError(err.message)
              }
            }}
          />
          {boardId && <WheelEditor boardId={boardId} />}
          {boardId && <BonusEditor boardId={boardId} />}
          {boardId && <Match3Editor boardId={boardId} />}
          {boardId && <SleighEditor boardId={boardId} />}
          {boardId && <FinalEditor boardId={boardId} />}
          {boardId && <HotSeatEditor boardId={boardId} />}
          {boardId && <SoundsEditor boardId={boardId} />}
        </>
      ) : (
        <p className="muted">Loading board…</p>
      )}
    </div>
  )
}

// All-play answer keys are edited as text: one answer per line, "a/b" to accept
// either, and "box label = answer" lines for fill-in-the-boxes questions.
function keyToText(allplay) {
  const items = allplay?.items ?? []
  if (allplay?.format === 'blanks' || allplay?.format === 'order') return items.map((i) => `${i.label ?? ''} = ${i.answer}`).join('\n')
  return items.map((i) => i.answer).join('\n')
}

function textToKey(format, text) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  if (format === 'blanks' || format === 'order') {
    return lines.map((line) => {
      const at = line.indexOf('=')
      return at === -1
        ? { label: line, answer: '' }
        : { label: line.slice(0, at).trim(), answer: line.slice(at + 1).trim() }
    })
  }
  if (format === 'single') return lines.length ? [{ answer: lines.join('/') }] : []
  return lines.map((answer) => ({ answer }))
}

const formats = {
  list: {
    name: 'Name as many as you can',
    keyLabel: 'Answer key, one per line (use / for other accepted spellings)',
    placeholder: 'Dasher\nDancer\nRudolph/Rudolf',
  },
  pictures: {
    name: 'Name the pictures',
    keyLabel: '',
    placeholder: '',
  },
  order: {
    name: 'Put in order',
    keyLabel: 'One box per line, in the right order: box label = answer (same label twice = either order)',
    placeholder: '2024 = UCLA\n2024 = USC\n2014 = Maryland\n2014 = Rutgers\n2011 = Nebraska',
  },
  blanks: {
    name: 'Fill in the boxes',
    keyLabel: 'One box per line: what the box says = its answer',
    placeholder: 'Feliz Navidad = José Feliciano\nBlue Christmas = Elvis Presley/Elvis',
  },
  single: {
    name: 'One answer',
    keyLabel: 'The answer (one per line for other accepted answers)',
    placeholder: 'Paris',
  },
}

function initialMode(question) {
  if (question.kind === 'drawing') return 'drawing'
  if (question.kind === 'allplay') return 'allplay'
  if (question.spotdiff) return 'spotdiff'
  return 'buzz'
}

function QuestionForm({ question, category, onDone }) {
  const isDrawing = question.kind === 'drawing'
  const isAllPlay = question.kind === 'allplay'
  const [mode, setMode] = useState(initialMode(question))
  const [prompt, setPrompt] = useState(question.prompt)
  const [answer, setAnswer] = useState(question.answer)
  const [spotdiff, setSpotdiff] = useState(question.spotdiff ?? { left: '', right: '', spots: [] })
  const [drawSeconds, setDrawSeconds] = useState(isDrawing ? (question.allplay?.seconds ?? 180) : 180)
  const [drawPrompts, setDrawPrompts] = useState(
    isDrawing ? (question.allplay?.prompts ?? []).join('\n') : '',
  )
  const [format, setFormat] = useState(
    isAllPlay
      ? question.allplay?.pictures
        ? 'pictures'
        : question.allplay?.order
          ? 'order'
          : (question.allplay?.format ?? 'list')
      : 'list',
  )
  // Name-the-pictures boxes: [{ image_url, answer }].
  const [pics, setPics] = useState(
    isAllPlay && question.allplay?.pictures
      ? question.allplay.items.map(({ image_url, answer }) => ({ image_url, answer }))
      : [],
  )
  const [keyText, setKeyText] = useState(
    isAllPlay ? keyToText({ ...question.allplay, format: question.allplay?.order ? 'order' : question.allplay?.format }) : '',
  )
  const [allSeconds, setAllSeconds] = useState(isAllPlay ? (question.allplay?.seconds ?? 60) : 60)
  const [penalty, setPenalty] = useState(isAllPlay && Boolean(question.allplay?.penalty))
  // List questions: each team can only add as many answers as the key has.
  const [limit, setLimit] = useState(isAllPlay && Boolean(question.allplay?.limit))
  const [imageUrl, setImageUrl] = useState(question.image_url ?? '')
  const [fuzzy, setFuzzy] = useState(Boolean(question.fuzzy_seconds))
  const [fuzzySeconds, setFuzzySeconds] = useState(question.fuzzy_seconds ?? 20)
  // Answer time just for this question; '' = the TV's usual time.
  const [answerSeconds, setAnswerSeconds] = useState(question.answer_seconds ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Each picture's file name becomes its answer (e.g. "Tickle Me Elmo.jpg").
  async function addPictures(files) {
    if (!files.length) return
    setBusy(true)
    setError('')
    try {
      const added = []
      for (const file of files) {
        const answer = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
        added.push({ image_url: await uploadQuestionImage(file), answer })
      }
      setPics((p) => [...p, ...added])
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  async function upload(file, apply) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      apply(await uploadQuestionImage(file))
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  // The columns saved for the chosen question type.
  function fields() {
    const base = {
      prompt,
      answer,
      allplay: null,
      spotdiff: null,
      image_url: null,
      fuzzy_seconds: null,
      // Buzz-in questions (incl. spot the difference) can have their own answer time.
      answer_seconds: (mode === 'buzz' || mode === 'spotdiff') && answerSeconds ? Number(answerSeconds) : null,
    }
    if (mode === 'drawing') {
      return {
        ...base,
        answer: answer || 'Judged by the AI',
        kind: 'drawing',
        allplay: {
          seconds: drawSeconds,
          prompts: drawPrompts.split('\n').map((line) => line.trim()).filter(Boolean),
        },
      }
    }
    if (mode === 'spotdiff') return { ...base, kind: 'buzz', spotdiff }
    if (mode === 'allplay') {
      return {
        ...base,
        kind: 'allplay',
        image_url: imageUrl || null,
        // Name-the-pictures is fill-in-the-boxes with a numbered picture per box.
        allplay: format === 'pictures' ? {
          format: 'blanks',
          pictures: true,
          seconds: allSeconds,
          items: pics.map((p, i) => ({ label: String(i + 1), image_url: p.image_url, answer: p.answer.trim() })),
          penalty,
        } :
        // Put-in-order is fill-in-the-boxes with a bank of names to place.
        {
          format: format === 'order' ? 'blanks' : format,
          ...(format === 'order' && { order: true }),
          seconds: allSeconds,
          items: textToKey(format, keyText),
          penalty,
          ...(format === 'list' && limit && { limit: true }),
        },
      }
    }
    return {
      ...base,
      kind: 'buzz',
      image_url: imageUrl || null,
      fuzzy_seconds: imageUrl && fuzzy ? fuzzySeconds : null,
    }
  }

  async function handleSave(event) {
    event.preventDefault()
    if (mode === 'spotdiff' && !(spotdiff.left && spotdiff.right)) {
      setError('Add both pictures, or switch to another question type.')
      return
    }
    if (mode === 'allplay' && format === 'pictures') {
      if (!pics.length) {
        setError('Add some pictures.')
        return
      }
      if (pics.some((p) => !p.answer.trim())) {
        setError('Every picture needs an answer.')
        return
      }
    } else if (mode === 'allplay') {
      const items = textToKey(format, keyText)
      if (!items.length) {
        setError('Add the answer key.')
        return
      }
      if ((format === 'blanks' || format === 'order') && items.some((i) => !i.label || !i.answer)) {
        setError('Every box line needs "what the box says = its answer".')
        return
      }
    }
    setBusy(true)
    setError('')
    try {
      await updateQuestion(question.id, fields())
      onDone(true)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const spots = spotdiff.spots ?? []
  const picture = (mode === 'buzz' || (mode === 'allplay' && format !== 'pictures')) && (
    <div className="field">
      <span>Picture (optional)</span>
      {imageUrl && (
        <div className="editor-picture">
          <img src={imageUrl} alt="" />
          <button type="button" className="link danger-link" onClick={() => setImageUrl('')}>
            Remove picture
          </button>
        </div>
      )}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        disabled={busy}
        onChange={(e) => upload(e.target.files[0], setImageUrl)}
      />
      {imageUrl && mode === 'buzz' && (
        <label className="check">
          <input type="checkbox" checked={fuzzy} onChange={(e) => setFuzzy(e.target.checked)} />
          <span>
            Start fuzzy and sharpen over{' '}
            <input
              type="number"
              className="inline-number"
              min="3"
              max="120"
              value={fuzzySeconds}
              onChange={(e) => setFuzzySeconds(Math.min(120, Math.max(3, Number(e.target.value) || 20)))}
            />{' '}
            seconds (only while buzzers are open; pauses while a team answers)
          </span>
        </label>
      )}
    </div>
  )

  const answerTime = (mode === 'buzz' || mode === 'spotdiff') && (
    <label className="check">
      <span>
        Answer time for this question:{' '}
        <input
          type="number"
          className="inline-number"
          min="1"
          max="60"
          placeholder="usual"
          value={answerSeconds}
          onChange={(e) =>
            setAnswerSeconds(e.target.value === '' ? '' : Math.min(60, Math.max(1, Number(e.target.value) || 1)))
          }
        />{' '}
        seconds (leave empty for the usual time)
      </span>
    </label>
  )

  const promptPlaceholder = {
    drawing: 'Secret drawing challenge!',
    spotdiff: 'Spot the 4 differences!',
    allplay: 'Name all 9 reindeer',
    buzz: '',
  }[mode]

  return (
    <form className="card stack editor-form" onSubmit={handleSave}>
      <h2>
        {category} · {question.value}
      </h2>

      <div className="segmented">
        {[
          ['buzz', 'Buzz-in'],
          ['spotdiff', 'Spot the difference'],
          ['allplay', 'All play'],
          ['drawing', 'AI drawing'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={mode === key ? 'selected' : ''}
            onClick={() => setMode(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="field">
        <span>
          {mode === 'drawing'
            ? 'Title on the TV (or the one prompt for everyone)'
            : mode === 'spotdiff'
              ? 'Text shown above the pictures'
              : 'Question'}
        </span>
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={promptPlaceholder}
          required
        />
      </label>

      {mode === 'allplay' && (
        <>
          <div className="field">
            <span>Format</span>
            <div className="segmented">
              {Object.entries(formats).map(([key, f]) => (
                <button
                  key={key}
                  type="button"
                  className={format === key ? 'selected' : ''}
                  onClick={() => setFormat(key)}
                >
                  {f.name}
                </button>
              ))}
            </div>
          </div>
          {format === 'pictures' ? (
            <div className="field">
              <span>Pictures, numbered in this order; the file name becomes the answer</span>
              <ol className="pics-editor">
                {pics.map((p, i) => (
                  <li key={i}>
                    <span className="muted">{i + 1}</span>
                    <img src={p.image_url} alt="" />
                    <input
                      aria-label={`Answer for picture ${i + 1}`}
                      value={p.answer}
                      onChange={(e) =>
                        setPics((all) => all.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))
                      }
                    />
                    <button
                      type="button"
                      className="remove"
                      aria-label={`Remove picture ${i + 1}`}
                      onClick={() => setPics((all) => all.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ol>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                disabled={busy}
                onChange={(e) => addPictures([...e.target.files])}
              />
              <span className="muted small">
                Use / in an answer for other accepted names (e.g. Tickle Me Elmo/Elmo).
              </span>
            </div>
          ) : (
          <label className="field">
            <span>{formats[format].keyLabel}</span>
            <textarea
              rows={format === 'single' ? 2 : 8}
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              placeholder={formats[format].placeholder}
            />
            <span className="muted small">
              The TV suggests ✓/✗ from this key; you can still tap any answer to change it.
            </span>
          </label>
          )}
          <label className="field">
            <span>Answering time (seconds)</span>
            <input
              type="number"
              min="10"
              max="600"
              step="10"
              value={allSeconds}
              onChange={(e) => setAllSeconds(Number(e.target.value))}
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={penalty} onChange={(e) => setPenalty(e.target.checked)} />
            <span>Wrong answers count −1 (+1 for each right, −1 for each wrong; best total wins)</span>
          </label>
          {format === 'list' && (
            <label className="check">
              <input type="checkbox" checked={limit} onChange={(e) => setLimit(e.target.checked)} />
              <span>
                Limit answers to how many are in the key
                {limit && textToKey('list', keyText).length > 0 && ` (${textToKey('list', keyText).length})`}
                {' '}(phones show "3 of 10" and stop there, so teams can't just list everything)
              </span>
            </label>
          )}
        </>
      )}

      {mode === 'drawing' && (
        <>
          <label className="field">
            <span>Secret prompts, one per line (each team gets a different one)</span>
            <textarea
              rows={5}
              value={drawPrompts}
              onChange={(e) => setDrawPrompts(e.target.value)}
              placeholder={'Santa on summer vacation\nA reindeer at the gym\nThe Grinch doing his taxes'}
            />
            <span className="muted small">
              Leave empty to give every team the title above as their prompt.
            </span>
          </label>
          <label className="field">
            <span>Drawing time (seconds)</span>
            <input
              type="number"
              min="30"
              max="600"
              step="30"
              value={drawSeconds}
              onChange={(e) => setDrawSeconds(Number(e.target.value))}
            />
            <span className="muted small">
              Teams photograph their paper drawing; the AI judge scores them and the best wins.
            </span>
          </label>
        </>
      )}

      {mode === 'spotdiff' && (
        <>
          <div className="editor-uploads">
            {[
              ['left', 'Original picture'],
              ['right', 'Changed picture'],
            ].map(([side, label]) => (
              <label key={side} className="field">
                <span>{label}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  disabled={busy}
                  onChange={(e) =>
                    upload(e.target.files[0], (url) => setSpotdiff((current) => ({ ...current, [side]: url })))
                  }
                />
              </label>
            ))}
          </div>
          <p className="muted small">
            Click each difference on either picture to mark it. Click a numbered marker to remove
            it. {spots.length} marked.
          </p>
          <SpotDiffImages
            spotdiff={spotdiff}
            onAddSpot={(spot) => setSpotdiff((current) => ({ ...current, spots: [...spots, spot] }))}
            onRemoveSpot={(index) =>
              setSpotdiff((current) => ({ ...current, spots: spots.filter((_, i) => i !== index) }))
            }
          />
        </>
      )}

      {picture}
      {answerTime}

      {mode !== 'drawing' && (
        <label className="field">
          <span>
            {mode === 'spotdiff'
              ? 'The differences (shown on your admin phone)'
              : mode === 'allplay'
                ? 'Answer shown on the TV afterwards (and on your admin phone)'
                : 'Answer'}
          </span>
          <textarea rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} required />
        </label>
      )}

      {error && <p className="error">{error}</p>}

      <div className="editor-actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Working…' : 'Save'}
        </button>
        <button type="button" className="secondary" onClick={() => onDone(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}
