import { useEffect, useRef, useState } from 'react'
import { useNow } from '../allplay.js'
import { bonusItem } from '../bonus.js'
import { playAlarm, playBlip, playBreakEven, playBuzzer, playMoment } from '../sounds.js'
import {
  bonusChoose,
  bonusFinish,
  bonusMark,
  bonusRepick,
  bonusStart,
  closeBonus,
} from '../storage.js'
import { teamColor } from '../teamColors.js'

// How many right answers win back the points the team traded to play.
const breakEvenAt = (bonus) => {
  const per = bonus.multiplier * bonus.points_per
  return bonus.value > 0 && per > 0 ? Math.ceil(bonus.value / per) : null
}

// Confetti for the break-even celebration (fixed pattern, so no randomness in render).
const CONFETTI_COLORS = ['#f5c542', '#ef4444', '#22c55e', '#3b82f6', '#ec4899', '#ffffff']
const CONFETTI = Array.from({ length: 70 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  delay: `${((i * 53) % 60) / 100}s`,
  duration: `${1.6 + ((i * 29) % 12) / 10}s`,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  turn: `${(i % 2 ? 1 : -1) * (360 + ((i * 71) % 360))}deg`,
}))

function BreakEvenParty() {
  return (
    <div className="break-even-party" aria-hidden="true">
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          style={{ left: c.left, background: c.color, animationDelay: c.delay, animationDuration: c.duration, '--turn': c.turn }}
        />
      ))}
      <p className="break-even-banner">BREAK EVEN!</p>
    </div>
  )
}

// How long a right answer's item stays up with its answer (C/P skips it).
const FLASH_MS = 700

// What the team is playing for, e.g. "5 × 5 points per right answer".
const stakes = (bonus) => `${bonus.multiplier} × ${bonus.points_per} points per right answer`

// TV overlay for a bonus game. Keys: Space start · C correct · P pass · Enter continue.
export function BonusTV({ room, teams, decks, run }) {
  const bonus = room.bonus
  const deck = decks.find((d) => d.id === bonus.deck_id)
  const team = teams.find((t) => t.id === bonus.team_id)
  const now = useNow(bonus.status === 'playing', 200)
  const endsAt = bonus.ends_at ? Date.parse(bonus.ends_at) : null
  const remaining = endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : bonus.seconds

  // Show the next item the moment the host presses C/P; the server catches up.
  // A pass sends the item to the back of the line (same as bonus_mark).
  const [local, setLocal] = useState({ index: 0, correct: 0, order: [] })
  const ahead = local.index > (bonus.index ?? 0)
  const index = ahead ? local.index : (bonus.index ?? 0)
  const correct = ahead ? local.correct : (bonus.correct ?? 0)
  const order = (ahead ? local.order : bonus.order) ?? []
  const outOfItems = bonus.order && index >= order.length
  const nextItem = deck && bonusItem({ ...bonus, order }, deck, index)

  // After a right answer, the item stays up for a moment with its answer
  // underneath before the next one shows.
  const [flash, setFlash] = useState(null)
  const flashTimer = useRef(null)
  useEffect(() => () => clearTimeout(flashTimer.current), [])
  const breakEven = breakEvenAt(bonus)
  const [party, setParty] = useState(false)
  const partyTimer = useRef(null)
  useEffect(() => () => clearTimeout(partyTimer.current), [])
  const item = flash ?? nextItem

  // Load and decode every picture in the deck up front (from the offer on), so
  // the next one appears instantly instead of downloading when it's shown.
  const preloaded = useRef([])
  useEffect(() => {
    if (!deck) return
    preloaded.current = deck.items
      .filter((i) => i.image_url)
      .map((i) => {
        const img = new Image()
        img.src = i.image_url
        img.decode?.().catch(() => {})
        return img
      })
  }, [deck])

  function mark(isCorrect) {
    if (bonus.status !== 'playing' || outOfItems || remaining <= 0) return
    // A press during the answer flash cuts it short and moves straight on.
    clearTimeout(flashTimer.current)
    if (flash) setFlash(null)
    if (isCorrect && breakEven && correct + 1 === breakEven) {
      // They've won back what they traded: alarm and confetti.
      playMoment('break_even', playBreakEven)
      setParty(true)
      clearTimeout(partyTimer.current)
      partyTimer.current = setTimeout(() => setParty(false), 3200)
    }
    if (isCorrect) {
      playBlip()
      setFlash(nextItem)
      flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS)
    }
    setLocal({
      index: index + 1,
      correct: correct + (isCorrect ? 1 : 0),
      order: isCorrect ? order : [...order, order[index]],
    })
    run(() => bonusMark(room.id, isCorrect))
  }

  // End the round once, when time runs out or the items run out.
  const finished = useRef(false)
  useEffect(() => {
    if (bonus.status !== 'playing' || finished.current) return
    if (remaining > 0 && !outOfItems) return
    finished.current = true
    if (remaining <= 0) playMoment('timesup', playAlarm)
    // A moment for the last mark to reach the server before scoring.
    setTimeout(() => run(() => bonusFinish(room.id)), 600)
  }, [bonus.status, remaining, outOfItems, room.id, run])

  // Offered: its sound. Accepted (offer → ready): the "they're playing!" sound.
  const lastStatus = useRef(bonus.status)
  useEffect(() => {
    if (bonus.status === 'offer') playMoment('bonus', playBuzzer)
    if (bonus.status === 'ready' && lastStatus.current === 'offer') playMoment('bonus_accept', playBlip)
    lastStatus.current = bonus.status
  }, [bonus.status])

  useEffect(() => {
    function onKey(event) {
      if (event.target.closest?.('input, textarea')) return
      let handler = null
      if (event.code === 'Space' && bonus.status === 'ready') handler = () => run(() => bonusStart(room.id))
      if (event.code === 'KeyC' && bonus.status === 'playing') handler = () => mark(true)
      if (event.code === 'KeyP' && bonus.status === 'playing') handler = () => mark(false)
      if (event.key === 'Enter' && bonus.status === 'done') handler = () => run(() => closeBonus(room.id))
      if (!handler) return
      event.preventDefault()
      event.stopImmediatePropagation()
      handler()
    }
    // Capture phase, so the board's own shortcuts don't also fire.
    window.addEventListener('keydown', onKey, true)
    // Correct / Pass tapped on the admin phone.
    const onPhone = (event) => bonus.status === 'playing' && mark(event.detail)
    window.addEventListener('bonus-mark', onPhone)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('bonus-mark', onPhone)
    }
  })

  return (
    <div className="wheel-overlay bonus-overlay" style={{ '--team': teamColor(teams, bonus.team_id) }}>
      <p className="wheel-title">
        <span>BONUS GAME!</span> {team?.name}
      </p>
      <p className="bonus-category">{bonus.name}</p>

      {bonus.status === 'offer' && (
        <div className="bonus-offer">
          <p>
            Play for <strong>{stakes(bonus)}</strong> in {bonus.seconds} seconds
          </p>
          <p className="muted">
            or keep the <strong>{bonus.value}</strong> points you just won
          </p>
          <p className="muted small">Decide on your phones</p>
        </div>
      )}

      {bonus.status === 'ready' && (
        <div className="bonus-offer">
          <p>
            Get ready! {bonus.seconds} seconds · {stakes(bonus)}
          </p>
        </div>
      )}

      {bonus.status === 'playing' && (
        <div className="bonus-play">
          <p className={`allplay-clock ${remaining <= 10 ? 'urgent' : ''}`}>{remaining}s</p>
          {/* Running tally on the side: right out of how many they've seen. */}
          <div className={`bonus-tally ${breakEven && correct >= breakEven ? 'even' : ''}`}>
            <p className="tally-row correct">
              <span>Correct</span>
              <strong key={correct}>{correct}</strong>
            </p>
            <p className="tally-row passed">
              <span>Passed</span>
              <strong key={index - correct}>{index - correct}</strong>
            </p>
            <p className="tally-row total">
              <span>Total</span>
              <strong>{deck?.items.length ?? '–'}</strong>
            </p>
            {breakEven && (
              <p className="tally-row break-even">
                <span>Break even</span>
                <strong>{correct >= breakEven ? '✓' : breakEven}</strong>
              </p>
            )}
          </div>
          {party && <BreakEvenParty />}
          <div className="bonus-item">
            {outOfItems && !flash ? (
              <p className="muted">That's every item!</p>
            ) : item?.image_url ? (
              <img src={item.image_url} alt="" />
            ) : (
              <p>{item?.prompt}</p>
            )}
          </div>
          <p className={`bonus-answer ${flash ? 'show' : ''}`}>✓ {flash?.answer}</p>
          <p className="bonus-score">
            {correct} right · {bonus.multiplier * correct * bonus.points_per} points
          </p>
        </div>
      )}

      {bonus.status === 'done' && <p className="wheel-result">{bonus.result}</p>}

      <div className="host-controls">
        {bonus.status === 'offer' && (
          <>
            <button type="button" className="secondary" onClick={() => run(() => bonusChoose(room.id, true))}>
              They play
            </button>
            <button type="button" className="secondary" onClick={() => run(() => bonusChoose(room.id, false))}>
              They keep their points
            </button>
          </>
        )}
        {bonus.status === 'ready' && (
          <button type="button" className="primary big" onClick={() => run(() => bonusStart(room.id))}>
            Start (Space)
          </button>
        )}
        {bonus.status === 'playing' && (
          <>
            <button type="button" className="judge correct" onClick={() => mark(true)}>
              ✓ Correct (C)
            </button>
            <button type="button" className="judge wrong" onClick={() => mark(false)}>
              Pass (P)
            </button>
            <button type="button" className="link" onClick={() => run(() => bonusFinish(room.id))}>
              End now
            </button>
          </>
        )}
        {bonus.status === 'done' && (
          <button type="button" className="primary big" onClick={() => run(() => closeBonus(room.id))}>
            Continue (Enter)
          </button>
        )}
        {(bonus.status === 'offer' || bonus.status === 'ready') && (
          <button type="button" className="secondary" onClick={() => run(() => bonusRepick(room.id))}>
            ↩ Pick a different game
          </button>
        )}
        {bonus.status !== 'done' && bonus.status !== 'playing' && (
          <button type="button" className="link" onClick={() => run(() => closeBonus(room.id))}>
            Cancel bonus
          </button>
        )}
      </div>
    </div>
  )
}

// Phone during a bonus game: the team decides play or keep; everyone watches.
export function BonusPhone({ state, me, refresh }) {
  const { room, teams } = state
  const bonus = room.bonus
  const mine = bonus.team_id === me.team_id
  const team = teams.find((t) => t.id === me.team_id)
  const player = teams.find((t) => t.id === bonus.team_id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function choose(play) {
    setBusy(true)
    setError('')
    try {
      await bonusChoose(room.id, play)
    } catch (err) {
      setError(err.message)
    }
    await refresh()
    setBusy(false)
  }

  let body
  if (bonus.status === 'offer' && mine) {
    body = (
      <div className="stack bonus-choice">
        <p className="caption">
          Play <strong>{bonus.name}</strong> for {stakes(bonus)} in {bonus.seconds} seconds?
        </p>
        <button type="button" className="primary big" disabled={busy} onClick={() => choose(true)}>
          Play — trade our {bonus.value} points
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={() => choose(false)}>
          Keep our {bonus.value} points
        </button>
      </div>
    )
  } else if (bonus.status === 'offer') {
    body = <p className="caption">{player?.name} is deciding whether to play {bonus.name}…</p>
  } else if (bonus.status === 'ready' || bonus.status === 'playing') {
    body = (
      <p className="caption">
        {mine ? 'Shout your answers at the host!' : `${player?.name} is playing ${bonus.name}`}
      </p>
    )
  } else {
    body = <p className="caption wheel-result">{bonus.result}</p>
  }

  return (
    <div className="player" style={{ '--team': teamColor(teams, me.team_id) }}>
      <header className="player-header">
        <span className="team-name">{team?.name}</span>
        <span className="team-score">{team?.score} pts</span>
      </header>
      <p className="allplay-badge">Bonus game</p>
      {body}
      {error && <p className="error">{error}</p>}
    </div>
  )
}
