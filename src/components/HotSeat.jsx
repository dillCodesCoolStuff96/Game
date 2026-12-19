import { useEffect, useRef, useState } from 'react'
import { useNow } from '../allplay.js'
import { playAlarm, playBoom, playJackpot, playMoment, playReel, playRing } from '../sounds.js'
import { adjustScore, hotSeatPickup, setHotSeat, undoHotSeat } from '../storage.js'
import { teamColor } from '../teamColors.js'
import { useWheelTicks } from '../useWheelTicks.js'
import { DEFAULT_BOOST_ODDS } from '../wheel.js'
import { MultiplierReel, WheelGraphic } from './Wheel.jsx'

// Hot Seat: a wheel of every player's name picks someone for an easy solo
// question; a right answer spins the 1X-5X multiplier for base x multiplier
// points for their team. The TV (host) drives it through rooms.hotseat:
//   spinning -> question (10 s) -> reel (if right) -> done -> cleared.

const BANNER_MS = 2400 // HOT... SEAT... 🔥 before the wheel moves
const SPIN_MS = 6000
const ANSWER_SECONDS = 10
const REEL_MS = 4500 // matches the reel animation in Wheel.jsx

// Picks the multiplier from the wheel's odds (relative weights for 1X..5X).
function pickBoost(odds = DEFAULT_BOOST_ODDS) {
  const weights = odds.map((w) => Math.max(Number(w) || 0, 0))
  const total = weights.reduce((a, b) => a + b, 0)
  if (!total) return 1
  let roll = Math.random() * total
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]
    if (roll < 0) return i + 1
  }
  return weights.length
}

const landing = (index, count) => 360 * 5 - (index + 0.5) * (360 / count)

// TV overlay.
export function HotSeatTV({ room, teams, odds, run }) {
  const hot = room.hotseat
  const team = teams.find((t) => t.id === hot.team_id)
  // Whoever picked up the phone (any team) plays for their own team, for half.
  const friend = hot.friend
  const friendTeam = friend && teams.find((t) => t.id === friend.team_id)
  // Once someone picks up, they're the one on screen (name, team, color, base).
  const onCall = friend && hot.status !== 'phone'
  const shownName = onCall ? friend.name : hot.name
  const shownTeam = onCall ? friendTeam : team
  const base = friend ? Math.floor(hot.base / 2) : hot.base
  const update = (patch) => run(() => setHotSeat(room.id, { ...hot, ...patch }))

  // Spinning: banner + booms, then the name wheel turns and lands.
  const [rotation, setRotation] = useState(hot.status === 'spinning' ? 0 : landing(hot.slice, hot.names.length))
  const group = useRef(null)
  useWheelTicks(group, hot.status === 'spinning' && rotation !== 0, hot.names.length, SPIN_MS)
  useEffect(() => {
    if (hot.status !== 'spinning') return
    playMoment('hotseat')
    const timers = [
      setTimeout(() => playBoom(), 0),
      setTimeout(() => playBoom(), 800),
      setTimeout(() => playBoom(true), 1600),
      setTimeout(() => setRotation(landing(hot.slice, hot.names.length)), BANNER_MS),
      setTimeout(
        // Landed: show the rules until the host clicks Let's go.
        () => update({ status: 'rules' }),
        BANNER_MS + SPIN_MS + 1200,
      ),
    ]
    return () => timers.forEach(clearTimeout)
    // Only a new spin should restart this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hot.status])

  // Question: 10 s countdown; time's up counts as wrong.
  const now = useNow(hot.status === 'question', 200)
  const left = hot.ends_at ? Math.max(0, Math.ceil((hot.ends_at - now) / 1000)) : ANSWER_SECONDS
  const judged = useRef(false)
  function judge(correct) {
    if (hot.status !== 'question' || judged.current) return
    judged.current = true
    if (correct) {
      playMoment('correct')
      // Someone from the host's list with no team: ask which team first.
      if (!hot.team_id && !friend) update({ status: 'team' })
      else update({ status: 'reel', boost: pickBoost(odds) })
    } else if (!hot.phoned) {
      // First miss: the phone rings on everyone's phone; first to answer gets it.
      update({ status: 'phone' })
    } else {
      const who = friend ? `${friend.name} couldn't save ${hot.name}!` : 'Nobody picked up!'
      update({ status: 'done', points: 0, result: `${who} No points this time` })
    }
  }
  useEffect(() => {
    if (hot.status === 'question' && left === 0 && !judged.current) {
      playMoment('timesup', playAlarm)
      judge(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, hot.status])

  // Reel: spin, land, then pay out.
  const [reelPhase, setReelPhase] = useState('reel')
  useEffect(() => {
    if (hot.status !== 'reel') return
    playReel(REEL_MS / 1000)
    const timers = [
      setTimeout(() => {
        setReelPhase('landed')
        playJackpot(hot.boost)
      }, REEL_MS),
      setTimeout(() => {
        // A friend's answer is worth half.
        const points = base * hot.boost
        const payTeam = friend ? friendTeam : team
        run(async () => {
          await adjustScore(payTeam?.id ?? hot.team_id, points)
          await setHotSeat(room.id, {
            ...hot,
            status: 'done',
            points,
            result: `${base} × ${hot.boost}X = +${points} for ${payTeam?.name ?? 'the team'}`,
          })
        })
      }, REEL_MS + 1400),
    ]
    return () => timers.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hot.status])

  const close = () => run(() => setHotSeat(room.id, null))
  // Cancelled before the question showed: the question goes back for later.
  const cancel = () =>
    run(() =>
      ['spinning', 'rules'].includes(hot.status)
        ? undoHotSeat(room.id, hot, room.hotseat_used ?? [])
        : setHotSeat(room.id, null),
    )
  // Rules read: start the 10-second question.
  const start = () => update({ status: 'question', ends_at: Date.now() + ANSWER_SECONDS * 1000 })
  // Phone a friend: ring, then the friend gets a fresh 10 seconds on the same question.
  useEffect(() => {
    if (hot.status === 'phone') playMoment('phone_friend', () => playRing(2))
  }, [hot.status])
  // Someone picked up: show who for a moment, then their 10 seconds start.
  useEffect(() => {
    if (hot.status !== 'picked') return
    playMoment('buzz')
    const id = setTimeout(() => {
      judged.current = false
      update({ status: 'question', phoned: true, ends_at: Date.now() + ANSWER_SECONDS * 1000 })
    }, 2000)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hot.status])
  const nobody = () => update({ status: 'done', phoned: true, points: 0, result: 'Nobody picked up! No points this time' })

  useEffect(() => {
    function onKey(event) {
      let handler = null
      if (hot.status === 'question' && event.code === 'KeyC') handler = () => judge(true)
      if (hot.status === 'question' && event.code === 'KeyW') handler = () => judge(false)
      if (hot.status === 'rules' && event.key === 'Enter') handler = start
      if (hot.status === 'done' && event.key === 'Enter') handler = close
      if (!handler) return
      event.preventDefault()
      handler()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Names without a team get festive colors in turn.
  const NO_TEAM = ['#c9a227', '#7c8a9e', '#b45309', '#0f766e']
  const slices = hot.names.map((n, i) => ({
    label: n.name,
    color: n.team_id ? teamColor(teams, n.team_id) : NO_TEAM[i % NO_TEAM.length],
  }))
  const pickTeam = (teamId) => update({ status: 'reel', team_id: teamId, boost: pickBoost(odds) })

  return (
    <div className="wheel-overlay hotseat" style={{ '--team': teamColor(teams, shownTeam?.id ?? hot.team_id) }}>
      <p className="wheel-title">
        <span>🔥 HOT SEAT!</span>
      </p>

      {hot.status === 'spinning' && (
        <>
          {rotation === 0 && (
            <p className="spin-the-wheel" aria-hidden="true">
              <span>HOT...</span>
              <span>SEAT...</span>
              <span className="last">🔥🔥🔥</span>
            </p>
          )}
          <WheelGraphic
            slices={slices}
            rotation={rotation}
            spinning={rotation !== 0}
            groupRef={group}
            duration={SPIN_MS}
            labelOf={(s) => (s.label.length > 12 ? `${s.label.slice(0, 11)}…` : s.label)}
            colorOf={(s, i) => (i % 2 ? s.color : `color-mix(in srgb, ${s.color} 75%, black)`)}
          />
        </>
      )}

      {hot.status !== 'spinning' && (
        <div className="hotseat-card">
          <p className="hotseat-name">
            {shownName}
            <small>{shownTeam?.name}</small>
          </p>
          {hot.status === 'rules' && (
            <ul className="hotseat-rules">
              <li>🎤 Answer <strong>out loud</strong>, by yourself. No help from your team!</li>
              <li>⏱️ You get <strong>{ANSWER_SECONDS} seconds</strong> once the question shows</li>
              <li>✅ Get it right and the <strong>multiplier</strong> spins: {hot.base} × 1–5 for your team</li>
              <li>📞 Miss it? The phone rings: <strong>anyone, any team</strong>, can pick up and answer for half ({Math.floor(hot.base / 2)} × 1–5)</li>
              <li>❌ They miss too: no points</li>
            </ul>
          )}
          {hot.status === 'phone' && (
            <div className="phone-friend">
              <span className="phone-friend-icon" aria-hidden="true">📞</span>
              <p className="hotseat-right">Phoning a friend!</p>
              <p className="muted">
                First person to tap <strong>Answer</strong> on their phone gets it, any team! Worth half.
              </p>
            </div>
          )}
          {hot.status === 'picked' && friend && (
            <div className="phone-friend">
              <span className="phone-friend-icon picked" aria-hidden="true">📞</span>
              <p className="hotseat-right">{friend.name} picked up!</p>
              <p className="muted">{friendTeam?.name}</p>
            </div>
          )}
          {hot.status === 'question' && (
            <>
              {friend && (
                <p className="phone-friend-tag">
                  📞 Answering for {hot.name} · {base} × 1–5
                </p>
              )}
              <p className="hotseat-prompt">{hot.prompt}</p>
              <p className={`allplay-clock ${left <= 3 ? 'urgent' : ''}`}>{left}s</p>
            </>
          )}
          {hot.status === 'team' && (
            <p className="hotseat-right">Correct! Which team is {hot.name} on?</p>
          )}
          {hot.status === 'reel' && (
            <div className="hotseat-reel">
              <p className="hotseat-right">Correct! {base} × …</p>
              <MultiplierReel boost={hot.boost} phase={reelPhase} />
            </div>
          )}
          {hot.status === 'done' && <p className="wheel-result">{hot.result}</p>}
        </div>
      )}

      <div className="host-controls">
        {hot.status === 'rules' && (
          <button type="button" className="primary big" onClick={start}>
            Let's go! (Enter)
          </button>
        )}
        {hot.status === 'phone' && (
          <button type="button" className="secondary" onClick={nobody}>
            Nobody answered
          </button>
        )}
        {hot.status === 'question' && (
          <>
            <button type="button" className="judge correct" onClick={() => judge(true)}>
              ✓ Correct (C)
            </button>
            <button type="button" className="judge wrong" onClick={() => judge(false)}>
              ✗ Wrong (W)
            </button>
          </>
        )}
        {hot.status === 'team' &&
          teams.map((t) => (
            <button
              key={t.id}
              type="button"
              className="secondary big"
              style={{ borderColor: teamColor(teams, t.id) }}
              onClick={() => pickTeam(t.id)}
            >
              {t.name}
            </button>
          ))}
        {hot.status === 'done' && (
          <button type="button" className="primary big" onClick={close}>
            Continue (Enter)
          </button>
        )}
        {hot.status !== 'done' && (
          <button type="button" className="link" onClick={cancel}>
            Cancel hot seat
          </button>
        )}
      </div>
    </div>
  )
}

// Phone: the chosen player is told; everyone else watches. After a miss the
// phone "rings" on everyone else's phone, and the first to tap Answer gets it.
export function HotSeatPhone({ state, me }) {
  const { room, teams } = state
  const hot = room.hotseat
  const mine = Boolean(hot.user_id) && hot.user_id === me.user_id
  const friend = hot.friend
  const myCall = Boolean(friend) && friend.user_id === me.user_id
  const team = teams.find((t) => t.id === me.team_id)
  const [pickup, setPickup] = useState('')

  useEffect(() => {
    if (mine && (hot.status === 'rules' || hot.status === 'question')) navigator.vibrate?.([200, 100, 200])
    // Ring-ring on everyone else's phone.
    if (!mine && hot.status === 'phone') navigator.vibrate?.([400, 200, 400, 600, 400, 200, 400])
  }, [mine, hot.status])

  async function answerPhone() {
    setPickup('Picking up…')
    try {
      const got = await hotSeatPickup(room.id)
      setPickup(got ? '' : 'Too slow! Someone else picked up')
    } catch (err) {
      setPickup(err.message)
    }
  }

  let body
  if (hot.status === 'spinning') body = <p className="caption wheel-phone-spinning">🔥 Hot seat! Who's it gonna be…</p>
  else if (hot.status === 'rules' && mine) {
    body = (
      <>
        <p className="wheel-result">🔥 YOU'RE IN THE HOT SEAT!</p>
        <p className="caption">Get ready… you'll answer out loud, by yourself, in 10 seconds.</p>
      </>
    )
  } else if (hot.status === 'question' && (friend ? myCall : mine)) {
    body = (
      <>
        <p className="wheel-result">{friend ? "📞 YOU'RE ON THE PHONE!" : "🔥 YOU'RE IN THE HOT SEAT!"}</p>
        <p className="caption">{hot.prompt}</p>
        <p className="caption muted">Say your answer out loud!</p>
      </>
    )
  } else if (hot.status === 'phone') {
    body = mine ? (
      <p className="caption">📞 Phoning a friend… someone pick up!</p>
    ) : (
      <>
        <p className="wheel-result">📞 RING RING!</p>
        <p className="caption">{hot.name} needs a friend. First to answer gets the question, for half the points for your team!</p>
        <button type="button" className="buzz-button live phone-answer" disabled={Boolean(pickup)} onClick={answerPhone}>
          📞 ANSWER
        </button>
        {pickup && <p className="caption muted">{pickup}</p>}
      </>
    )
  } else if ((hot.status === 'picked' || hot.status === 'question') && friend) {
    body = myCall ? (
      <p className="wheel-result">📞 You picked up! Get ready…</p>
    ) : (
      <p className="caption">📞 {friend.name} picked up!</p>
    )
  } else if (hot.status === 'done') body = <p className="caption wheel-result">{hot.result}</p>
  else body = <p className="caption">🔥 {hot.name} is in the hot seat…</p>

  return (
    <div className="player" style={{ '--team': teamColor(teams, me.team_id) }}>
      <header className="player-header">
        <span className="team-name">{team?.name}</span>
        <span className="team-score">{team?.score} pts</span>
      </header>
      <p className="allplay-badge">Hot seat</p>
      {body}
    </div>
  )
}
