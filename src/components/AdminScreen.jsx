import { useEffect, useState } from 'react'
import { bonusItem } from '../bonus.js'
import { cueBonusMark, cueSound, loadBoard, loadBonusDecks, loadFinal, loadHotSeat, loadSounds, startHotSeat, startSanta, startWheel, resetHotSeats, undoHotSeat } from '../storage.js'
import { newHotSeat, openHotSeatQuestions } from '../hotseat.js'
import { pickSantaSquares } from '../santa.js'
import { useRoom } from '../useRoom.js'
import SpotDiffImages from './SpotDiffImages.jsx'

// The host's private phone screen: just the answer to the question on the TV.
export default function AdminScreen({ code }) {
  const { status, state, error } = useRoom(code)
  const [board, setBoard] = useState(null)
  const [decks, setDecks] = useState([])
  const [soundboard, setSoundboard] = useState([])
  const [hotSeatSetup, setHotSeatSetup] = useState({})
  const [finalSetup, setFinalSetup] = useState({})
  const boardId = state?.room.board_id

  useEffect(() => {
    if (!boardId) return
    loadBoard(boardId).then(setBoard)
    loadBonusDecks(boardId).then(setDecks)
    loadSounds(boardId).then((s) => setSoundboard(s.board ?? []))
    loadHotSeat(boardId).then(setHotSeatSetup)
    loadFinal(boardId).then(setFinalSetup)
  }, [boardId])

  // Keep the phone from dimming and locking mid-game (where supported).
  useEffect(() => {
    let lock = null
    async function request() {
      try {
        lock = await navigator.wakeLock?.request('screen')
      } catch {
        // Not supported or not allowed; the screen may sleep as usual.
      }
    }
    // The lock is dropped when the page is hidden, so take it again on return.
    const onVisible = () => document.visibilityState === 'visible' && request()
    request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release()
    }
  }, [])

  if (status === 'missing') return <div className="screen">No game found with code {code}.</div>
  if (!state) return <div className="screen muted">{error || 'Loading…'}</div>

  const { bonus, hotseat, final } = state.room
  if (final && final.status !== 'pick') {
    const cats = (finalSetup.categories ?? []).filter((c) => c.name?.trim() && c.prompt?.trim())
    const cat = cats[final.choice]
    return (
      <div className="admin">
        <Soundboard items={soundboard} roomId={state.room.id} />
        <div className="admin-stack">
          <p className="muted">🎯 Final Jeopardy: {cat?.name}</p>
          <p className="muted small">{cat?.prompt}</p>
          <p className="admin-answer">{cat?.answer || '…'}</p>
        </div>
      </div>
    )
  }
  if (hotseat && hotseat.status !== 'done') {
    const answer = hotSeatSetup.questions?.[hotseat.index]?.answer
    return (
      <div className="admin">
        <Soundboard items={soundboard} roomId={state.room.id} />
        <div className="admin-stack">
          <p className="muted">🔥 Hot seat{hotseat.status === 'spinning' ? '' : `: ${hotseat.name}`}</p>
          <p className="muted small">{hotseat.prompt}</p>
          <p className="admin-answer">{answer || '…'}</p>
        </div>
        {/* Before any points: close it and put the question back (then re-start it if you like). */}
        {hotseat.status !== 'reel' && (
          <div className="admin-sneak">
            <button
              type="button"
              onClick={() => {
                navigator.vibrate?.(30)
                undoHotSeat(state.room.id, hotseat, state.room.hotseat_used ?? []).catch(() => {})
              }}
            >
              ↩ Undo hot seat (question goes back)
            </button>
          </div>
        )}
      </div>
    )
  }
  if (bonus?.status === 'playing') {
    return (
      <div className="admin">
        <Soundboard items={soundboard} roomId={state.room.id} />
        <AdminBonus key={bonus.deck_id} room={state.room} deck={decks.find((d) => d.id === bonus.deck_id)} />
      </div>
    )
  }

  const questionId = state.room.current_question_id
  const category = board?.find((c) => c.questions.some((q) => q.id === questionId))
  const question = category?.questions.find((q) => q.id === questionId)
  // All-play answer keys: every item (label = answer).
  const keyItems = question?.kind === 'allplay' ? (question.allplay?.items ?? []) : []
  // Long answers get smaller text so the whole thing fits on the phone.
  const answerSize = question?.spotdiff || question?.answer.length > 60 ? 'small' : question?.answer.length > 25 ? 'medium' : ''

  return (
    <div className="admin">
      <Soundboard items={soundboard} roomId={state.room.id} />
      <SneakIns state={state} board={board} hotSeatSetup={hotSeatSetup} />
      {question ? (
        <div className="admin-stack">
          <p className="admin-meta">
            {category.name} · {question.value}
          </p>
          {question.prompt && <p className="admin-question">{question.prompt}</p>}
          {/* For spot the difference, the circled pictures are the answer. */}
          {question.spotdiff && <SpotDiffImages spotdiff={question.spotdiff} reveal />}
          {keyItems.length > 0 ? (
            <ol className={`admin-key ${keyItems.some((item) => item.label) ? 'labeled' : ''}`}>
              {keyItems.map((item, i) => (
                <li key={i}>
                  {item.label && <span className="muted">{item.label} = </span>}
                  <strong>{item.answer}</strong>
                </li>
              ))}
            </ol>
          ) : (
            <p className={`admin-answer ${answerSize}`}>{question.answer}</p>
          )}
        </div>
      ) : (
        <p className="muted">Waiting for a question…</p>
      )}
    </div>
  )
}

// Sneak-ins from the phone, same as the TV keys: wheel (H), hot seat (J) and
// Santa's 2X squares (K). Shown on the board between questions.
function SneakIns({ state, board, hotSeatSetup }) {
  const [message, setMessage] = useState('')
  const { room, teams, players, played } = state
  const team = teams.find((t) => t.id === room.picking_team_id)
  const busy = room.wheel || room.bonus || room.match3 || room.hotseat || room.final
  if (busy || room.phase !== 'board') return null
  const usedSeats = room.hotseat_used ?? []
  const hasHotSeat = openHotSeatQuestions(hotSeatSetup, usedSeats).length > 0

  const go = (action) => {
    navigator.vibrate?.(30)
    setMessage('')
    action().catch((err) => setMessage(err.message))
  }
  const hotSeat = () =>
    go(async () => {
      const setup = await loadHotSeat(room.board_id).catch(() => hotSeatSetup)
      const hot = newHotSeat(players, setup, usedSeats, teams)
      if (!hot) throw new Error('No hot seat questions left (or nobody to pick)')
      await startHotSeat(room.id, hot, [...usedSeats, hot.index])
    })
  const santa = () =>
    go(async () => {
      const marked = board ? pickSantaSquares(board, played) : []
      if (!marked.length) throw new Error('No open squares left')
      await startSanta(room.id, marked, (room.santa_used ?? 0) + 1)
    })

  return (
    <div className="admin-sneak">
      {team && (
        <button type="button" onClick={() => go(() => startWheel(room.id, team.id))}>
          🎡 Wheel for {team.name}
        </button>
      )}
      {hasHotSeat ? (
        <button type="button" onClick={hotSeat}>
          🔥 Hot seat
        </button>
      ) : (
        // All used (or testing): make every hot seat question available again.
        <button type="button" onClick={() => go(() => resetHotSeats(room.id))}>
          ↺ Reuse all hot seat questions
        </button>
      )}
      <button type="button" disabled={Boolean(room.santa)} onClick={santa}>
        🎅 Santa 2X squares{room.santa ? ' (on the board now)' : ''}
      </button>
      {message && <p className="error small">{message}</p>}
    </div>
  )
}

// Soundboard buttons: tap one and it plays on the TV.
function Soundboard({ items, roomId }) {
  const [last, setLast] = useState(null)
  if (items.length === 0) return null
  return (
    <div className="admin-soundboard">
      {items.map((item, i) => (
        <button
          key={item.url}
          type="button"
          className={last === item.url ? 'sent' : ''}
          onClick={() => {
            navigator.vibrate?.(30)
            setLast(item.url)
            cueSound(roomId, item.url).catch(() => setLast(null))
          }}
        >
          {i < 10 && <span className="sound-key">{(i + 1) % 10}</span>}
          {item.label}
        </button>
      ))}
    </div>
  )
}

// Bonus game on the admin phone: the answer plus big Correct / Pass buttons.
// Like the TV, it moves on the moment you tap; the server catches up.
function AdminBonus({ room, deck }) {
  const bonus = room.bonus
  const [local, setLocal] = useState({ index: 0, order: [] })
  const ahead = local.index > (bonus.index ?? 0)
  const index = ahead ? local.index : (bonus.index ?? 0)
  const order = (ahead ? local.order : bonus.order) ?? []
  const item = bonusItem({ ...bonus, order }, deck, index)
  const endsAt = bonus.ends_at ? Date.parse(bonus.ends_at) : 0
  const [error, setError] = useState('')

  function mark(correct) {
    if (!item || Date.now() >= endsAt) return
    navigator.vibrate?.(correct ? 40 : 15)
    setLocal({ index: index + 1, order: correct ? order : [...order, order[index]] })
    setError('')
    cueBonusMark(room.id, correct).catch((err) => setError(err.message))
  }

  return (
    <div className="admin-stack">
      <p className="muted">{bonus.name}</p>
      {item ? <p className="admin-answer medium">{item.answer}</p> : <p className="muted">That's every item</p>}
      <div className="admin-bonus-buttons">
        <button type="button" className="judge correct" disabled={!item} onClick={() => mark(true)}>
          ✓ Correct
        </button>
        <button type="button" className="judge wrong" disabled={!item} onClick={() => mark(false)}>
          Pass
        </button>
      </div>
      {error && <p className="error small">{error}</p>}
    </div>
  )
}
