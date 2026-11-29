import { useEffect, useRef, useState } from 'react'
import { playBuzzer, playDing } from '../sounds.js'
import {
  chooseBonus,
  closeWheel,
  offerBonusChoice,
  resolveWheel,
  spinWheel,
  startBonus,
  startMatch3,
  wheelShots,
  wheelSteal,
} from '../storage.js'
import { teamColor } from '../teamColors.js'
import { sliceColor, sliceLabel } from '../wheel.js'

const SPIN_MS = 6000

// The wheel drawing. Slice 0 starts at the top and slices go clockwise; the
// pointer is at the top. `rotation` turns the whole wheel clockwise.
export function WheelGraphic({ slices, rotation = 0, spinning = false }) {
  const step = 360 / Math.max(slices.length, 1)
  const point = (angle, radius) => {
    const rad = (angle * Math.PI) / 180
    return [radius * Math.sin(rad), -radius * Math.cos(rad)]
  }
  const fontSize = slices.length > 12 ? 7 : 9

  return (
    <svg className="wheel-graphic" viewBox="-105 -112 210 217" role="img" aria-label="Wheel">
      <g
        style={{
          transform: `rotate(${rotation}deg)`,
          // Turn around the wheel centre (0,0 in the viewBox).
          transformBox: 'view-box',
          transformOrigin: '0px 0px',
          transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.6, 0.1, 1)` : 'none',
        }}
      >
        {slices.map((slice, i) => {
          const [x1, y1] = point(i * step, 98)
          const [x2, y2] = point((i + 1) * step, 98)
          const mid = (i + 0.5) * step
          return (
            <g key={i}>
              <path
                d={`M0 0 L${x1} ${y1} A98 98 0 ${step > 180 ? 1 : 0} 1 ${x2} ${y2} Z`}
                fill={sliceColor(slice, i)}
                stroke="#0b1020"
                strokeWidth="1.2"
              />
              <text
                // Flip labels on the left half so none are upside down.
                transform={`rotate(${mid - 90}) translate(60 0)${mid > 180 ? ' rotate(180)' : ''}`}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={fontSize}
                fontWeight="800"
                fill="#fff"
              >
                {sliceLabel(slice)}
              </text>
            </g>
          )
        })}
        <circle r="98" fill="none" stroke="#f5c542" strokeWidth="3" />
        <circle r="12" fill="#0b1020" stroke="#f5c542" strokeWidth="3" />
      </g>
      {/* Pointer, fixed at the top. */}
      <polygon points="-9,-111 9,-111 0,-92" fill="#f5c542" stroke="#0b1020" strokeWidth="1.5" />
    </svg>
  )
}

// What a deck is worth to this team, from the points they'd trade to play
// (same maths as start_bonus / bonus_finish).
function deckStats(option, value = 0) {
  if (option.points_per == null) return null
  const per = Math.max(1, Math.floor(value / 100)) * option.points_per
  return {
    per,
    count: option.count,
    seconds: option.seconds,
    breakEven: value > 0 && per > 0 ? Math.ceil(value / per) : null,
    max: per * option.count,
  }
}

export function DeckStats({ option, value, rows = false }) {
  const stats = deckStats(option, value)
  if (!stats) return null
  if (rows) {
    const list = [
      ['Per right', `${stats.per} pts`],
      ['Items', stats.count],
      ['Time', `${stats.seconds}s`],
      ...(stats.breakEven != null ? [['Break even', `${stats.breakEven} right`]] : []),
      ['Max', `${stats.max.toLocaleString()} pts`],
    ]
    return (
      <dl className="deck-stats rows">
        {list.map(([label, val]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
    )
  }
  return (
    <small className="deck-stats">
      {stats.per} pts each · {stats.count} items · {stats.seconds}s
      {stats.breakEven != null && ` · break even ${stats.breakEven}`} · max {stats.max.toLocaleString()}
    </small>
  )
}

// The bonus game room: every bonus game as a card. Played ones are greyed out;
// the host can click one for the team.
function BonusGameRoom({ wheel, onPick }) {
  const options = wheel.options ?? []
  return (
    <div className="bonus-game-room">
      <h2>Bonus game!</h2>
      {/* 3 per row up to 6 games, then 4 so 7–8 still fit in two rows. */}
      <ul style={{ '--cols': options.length > 6 ? 4 : Math.min(options.length, 3) || 1 }}>
        {options.map((option, i) => {
          const chosen = wheel.status === 'chosen' && wheel.choice === i
          return (
            <li key={i}>
              <button
                type="button"
                className={`bonus-game-card ${option.played ? 'played' : ''} ${chosen ? 'chosen' : ''}`}
                disabled={option.played || wheel.status !== 'pick'}
                onClick={() => onPick(i)}
              >
                <strong>{option.name}</strong>
                {option.played ? <span>Played</span> : <DeckStats option={option} value={wheel.value} rows />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// How far to turn so slice `index` stops under the pointer, after a few full turns.
function landingRotation(index, count) {
  const step = 360 / count
  return 360 * 6 - (index + 0.5) * step
}

// TV overlay: wheel for the team that's spinning, then the result.
export function WheelTV({ room, teams, slices, decks = [], run }) {
  const wheel = room.wheel
  const team = teams.find((t) => t.id === wheel.team_id)
  const landed = wheel.slice != null ? landingRotation(wheel.slice, slices.length) : 0
  // Start at rest so the spin animates; jump straight to the result if the
  // TV was opened after the spin.
  const [rotation, setRotation] = useState(wheel.status === 'spinning' ? 0 : landed)

  useEffect(() => {
    if (wheel.status !== 'spinning') return
    const frame = requestAnimationFrame(() => setRotation(landed))
    // Apply the slice once the wheel stops.
    const done = setTimeout(() => {
      playDing()
      run(() => resolveWheel(room.id))
    }, SPIN_MS + 200)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(done)
    }
    // Only a new spin should restart this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel.status, wheel.slice])

  // Announce the wheel when it first appears.
  useEffect(() => {
    if (wheel.status === 'ready') playBuzzer()
  }, [wheel.status])

  const finished = wheel.status === 'done' || wheel.status === 'bonus_room'
  const picking = ['bonus', 'pick', 'chosen'].includes(wheel.status)
  // The Bonus room slice goes straight into the room on Continue.
  const finish = () =>
    run(async () => {
      if (wheel.status === 'bonus_room') await startMatch3(room.id, wheel.team_id)
      await closeWheel(room.id)
    })

  // The Bonus game slice: put up the list of bonus games for the team to pick
  // from. Each rapid-fire deck is one entry; new kinds of bonus game get added here.
  const offered = useRef(false)
  useEffect(() => {
    if (wheel.status !== 'bonus' || offered.current) return
    offered.current = true
    const played = room.bonus_played ?? []
    const options = decks
      .filter((d) => d.items.length > 0)
      .map((d) => ({
        kind: 'deck',
        id: d.id,
        name: d.name,
        played: played.includes(d.id),
        count: d.items.length,
        points_per: d.points_per,
        seconds: d.seconds,
      }))
    run(() => offerBonusChoice(room.id, options))
  }, [wheel.status, decks, room.id, room.bonus_played, run])

  // Once picked, start that game and close the wheel.
  const started = useRef(false)
  useEffect(() => {
    if (wheel.status !== 'chosen' || started.current) return
    started.current = true
    const option = wheel.options?.[wheel.choice]
    run(async () => {
      if (option?.kind === 'deck') await startBonus(room.id, wheel.team_id, option.id)
      await closeWheel(room.id)
    })
  }, [wheel.status, wheel.choice, wheel.options, wheel.team_id, room.id, run])

  // Shots slice: the host counts drinks as the team knocks them back.
  const [drinks, setDrinks] = useState(0)
  const awardDrinks = () => run(() => wheelShots(room.id, drinks))

  useEffect(() => {
    function onKey(event) {
      if (wheel.status === 'shots') {
        if (['ArrowUp', 'ArrowRight', '+', '='].includes(event.key)) setDrinks((d) => Math.min(d + 1, 50))
        else if (['ArrowDown', 'ArrowLeft', '-'].includes(event.key)) setDrinks((d) => Math.max(d - 1, 0))
        else if (event.key === 'Enter') awardDrinks()
        else return
        event.preventDefault()
        return
      }
      if (!finished || !['Escape', 'Enter'].includes(event.key)) return
      event.preventDefault()
      finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="wheel-overlay" style={{ '--team': teamColor(teams, wheel.team_id) }}>
      <p className="wheel-title">
        <span>WHEEL!</span> {team?.name}
      </p>

      {picking ? (
        <BonusGameRoom wheel={wheel} onPick={(i) => run(() => chooseBonus(room.id, i))} />
      ) : (
        <WheelGraphic slices={slices} rotation={rotation} spinning={wheel.status === 'spinning'} />
      )}

      <div className="wheel-status">
        {wheel.status === 'ready' && <p>Spin it on your phone!</p>}
        {wheel.status === 'spinning' && <p>Spinning…</p>}
        {(wheel.status === 'choose' || wheel.status === 'shots' || finished) && (
          <p className="wheel-result">{wheel.result}</p>
        )}
        {wheel.status === 'shots' && (
          <div className="shot-counter">
            <button type="button" className="secondary" aria-label="One less" onClick={() => setDrinks((d) => Math.max(d - 1, 0))}>
              −
            </button>
            <p>
              <strong>{drinks}</strong> {drinks === 1 ? 'drink' : 'drinks'} = <strong>+{drinks * wheel.amount}</strong>
            </p>
            <button type="button" className="secondary" aria-label="One more" onClick={() => setDrinks((d) => Math.min(d + 1, 50))}>
              +
            </button>
          </div>
        )}
        {picking && <p>Pick one on your phone</p>}
      </div>

      <div className="host-controls">
        {wheel.status === 'ready' && (
          <button type="button" className="secondary" onClick={() => run(() => spinWheel(room.id))}>
            Spin for them
          </button>
        )}
        {wheel.status === 'choose' &&
          teams
            .filter((t) => t.id !== wheel.team_id)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                className="secondary"
                onClick={() => run(() => wheelSteal(room.id, t.id))}
              >
                Steal from {t.name}
              </button>
            ))}
        {wheel.status === 'shots' && (
          <button type="button" className="primary big" onClick={awardDrinks}>
            Award {drinks * wheel.amount} (Enter)
          </button>
        )}
        {finished && (
          <button type="button" className="primary big" onClick={finish}>
            {wheel.status === 'bonus_room' ? 'Enter the bonus room' : 'Continue'} (Enter)
          </button>
        )}
        {!finished && (
          <button type="button" className="link" onClick={() => run(() => closeWheel(room.id))}>
            Cancel wheel
          </button>
        )}
      </div>
    </div>
  )
}
