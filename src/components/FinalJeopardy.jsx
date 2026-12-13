import { useEffect, useRef, useState } from 'react'
import { useNow } from '../allplay.js'
import { playAlarm, playBoom, playDing, playMoment, playTick } from '../sounds.js'
import { finalAnswer, finalJudge, finalWager, setFinal } from '../storage.js'
import { teamColor } from '../teamColors.js'

// Final Jeopardy. The TV drives rooms.final:
//   pick (3 category boxes, one chosen at random) -> wager (phones) ->
//   question (60 s, phones type answers) -> reveal (lowest score first) -> done.
// Wagers and answers live in final_entries (each team sees only its own).

export const FINAL_SECONDS = 60

const entryFor = (entries, teamId) => entries.find((e) => e.team_id === teamId)

// TV overlay.
export function FinalTV({ room, teams, entries, setup, run, onCrown }) {
  const fin = room.final
  const update = (patch) => run(() => setFinal(room.id, { ...fin, ...patch }))
  const categories = setup?.categories ?? []
  const chosen = categories[fin.choice]

  // Pick: a highlight bounces between the boxes, slowing down, then lands.
  const [lit, setLit] = useState(fin.status === 'pick' ? 0 : fin.choice)
  const [landed, setLanded] = useState(fin.status !== 'pick')
  useEffect(() => {
    if (fin.status !== 'pick') return
    playMoment('final', () => playBoom(true))
    const count = fin.options.length
    // Steps get longer as it slows; it ends on the chosen box.
    const steps = 14 + ((fin.choice - (14 % count) + count) % count)
    const timers = []
    let t = 0
    for (let s = 0; s <= steps; s++) {
      t += 90 + (s / steps) ** 2.4 * 520
      timers.push(
        setTimeout(() => {
          setLit(s % count)
          playTick()
          if (s === steps) {
            setLanded(true)
            playDing()
          }
        }, t),
      )
    }
    return () => timers.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fin.status, fin.choice])

  // Question: 60 s with think music; time's up moves to the reveal.
  const now = useNow(fin.status === 'question', 250)
  const left = fin.ends_at ? Math.max(0, Math.ceil((fin.ends_at - now) / 1000)) : FINAL_SECONDS
  useEffect(() => {
    if (fin.status === 'question') playMoment('final_think')
  }, [fin.status])
  const toReveal = () => {
    // Lowest score first, like the show.
    const order = [...teams].sort((a, b) => a.score - b.score).map((t) => t.id)
    update({ status: 'reveal', order, idx: 0, step: 'answer' })
  }
  const timedOut = useRef(false)
  useEffect(() => {
    if (fin.status === 'question' && left === 0 && !timedOut.current) {
      timedOut.current = true
      playMoment('timesup', playAlarm)
      setTimeout(toReveal, 1500)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, fin.status])

  // Reveal: answer -> judge -> wager shown -> next team.
  const order = fin.order ?? []
  const current = teams.find((t) => t.id === order[fin.idx])
  const currentEntry = current && entryFor(entries, current.id)
  const judge = (correct) =>
    run(async () => {
      playMoment(correct ? 'correct' : 'wrong')
      await finalJudge(room.id, current.id, correct)
      await setFinal(room.id, { ...fin, step: 'wager', last: correct })
    })
  const next = () =>
    fin.idx + 1 < order.length ? update({ idx: fin.idx + 1, step: 'answer' }) : update({ status: 'done' })

  // Enter moves things along; C / W judge.
  useEffect(() => {
    function onKey(event) {
      let handler = null
      if (event.key === 'Enter') {
        if (fin.status === 'pick' && landed) handler = () => update({ status: 'wager', category: chosen?.name })
        if (fin.status === 'wager') handler = () => update({ status: 'question', prompt: chosen?.prompt, ends_at: Date.now() + FINAL_SECONDS * 1000 })
        if (fin.status === 'reveal' && fin.step === 'answer') handler = () => update({ step: 'judge' })
        if (fin.status === 'reveal' && fin.step === 'wager') handler = next
      }
      if (fin.status === 'reveal' && fin.step === 'judge' && current) {
        if (event.code === 'KeyC') handler = () => judge(true)
        if (event.code === 'KeyW') handler = () => judge(false)
      }
      if (!handler) return
      event.preventDefault()
      handler()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const close = () => run(() => setFinal(room.id, null))

  return (
    <div className="wheel-overlay final-overlay">
      <p className="final-title">FINAL JEOPARDY!</p>

      {fin.status === 'pick' && (
        <>
          <div className="final-boxes">
            {fin.options.map((name, i) => (
              <div key={i} className={`final-box ${lit === i ? 'lit' : ''} ${landed && i === fin.choice ? 'chosen' : ''} ${landed && i !== fin.choice ? 'out' : ''}`}>
                {name}
              </div>
            ))}
          </div>
          <div className="host-controls">
            {landed && (
              <button type="button" className="primary big" onClick={() => update({ status: 'wager', category: chosen?.name })}>
                Open wagers (Enter)
              </button>
            )}
          </div>
        </>
      )}

      {fin.status === 'wager' && (
        <>
          <p className="final-category">{fin.category}</p>
          <p className="final-instruction">Lock in your wager on your phones! (0 up to your score)</p>
          <TeamChecks teams={teams} entries={entries} done={(e) => e?.wager != null} label="Wager in" />
          <div className="host-controls">
            <button
              type="button"
              className="primary big"
              onClick={() => update({ status: 'question', prompt: chosen?.prompt, ends_at: Date.now() + FINAL_SECONDS * 1000 })}
            >
              Show the question (Enter)
            </button>
          </div>
        </>
      )}

      {fin.status === 'question' && (
        <>
          <p className="final-category small">{fin.category}</p>
          <p className="final-prompt">{fin.prompt}</p>
          <p className={`allplay-clock ${left <= 10 ? 'urgent' : ''}`}>{left}s</p>
          <TeamChecks teams={teams} entries={entries} done={(e) => Boolean(e?.answer?.trim())} label="Answered" />
          <div className="host-controls">
            <button type="button" className="secondary" onClick={toReveal}>
              Skip to the reveal
            </button>
          </div>
        </>
      )}

      {fin.status === 'reveal' && current && (
        <>
          <p className="final-category small">
            {fin.category} · {fin.idx + 1} of {order.length}
          </p>
          <div className="final-reveal" style={{ '--team': teamColor(teams, current.id) }}>
            <p className="final-team">{current.name}</p>
            <p className="final-answer">
              {fin.step === 'answer' ? '???' : currentEntry?.answer?.trim() || '(no answer)'}
            </p>
            {fin.step === 'wager' && (
              <p className={`final-wager ${fin.last ? 'right' : 'wrong'}`}>
                {fin.last ? '✓ Correct!' : '✗ Wrong'} · Wagered {currentEntry?.wager ?? 0} ·{' '}
                {fin.last ? '+' : '−'}
                {currentEntry?.wager ?? 0}
              </p>
            )}
          </div>
          <div className="host-controls">
            {fin.step === 'answer' && (
              <button type="button" className="primary big" onClick={() => update({ step: 'judge' })}>
                Reveal answer (Enter)
              </button>
            )}
            {fin.step === 'judge' && (
              <>
                <button type="button" className="judge correct" onClick={() => judge(true)}>
                  ✓ Correct (C)
                </button>
                <button type="button" className="judge wrong" onClick={() => judge(false)}>
                  ✗ Wrong (W)
                </button>
              </>
            )}
            {fin.step === 'wager' && (
              <button type="button" className="primary big" onClick={next}>
                {fin.idx + 1 < order.length ? 'Next team (Enter)' : 'Final scores (Enter)'}
              </button>
            )}
          </div>
        </>
      )}

      {fin.status === 'done' && (
        <>
          <p className="final-category small">The answer was</p>
          <p className="final-prompt">{chosen?.answer}</p>
          <ol className="final-standings">
            {[...teams].sort((a, b) => b.score - a.score).map((t) => (
              <li key={t.id} style={{ color: teamColor(teams, t.id) }}>
                {t.name} <strong>{t.score.toLocaleString()}</strong>
              </li>
            ))}
          </ol>
          <div className="host-controls">
            <button
              type="button"
              className="primary big"
              onClick={() =>
                run(async () => {
                  await setFinal(room.id, null)
                  onCrown()
                })
              }
            >
              🏆 Crown the winner
            </button>
          </div>
        </>
      )}

      <div className="host-controls">
        <button type="button" className="link" onClick={close}>
          Close Final Jeopardy
        </button>
      </div>
    </div>
  )
}

// A row of team chips with a check once each team has done its part.
function TeamChecks({ teams, entries, done, label }) {
  return (
    <ul className="final-checks">
      {teams.map((t) => {
        const ok = done(entryFor(entries, t.id))
        return (
          <li key={t.id} className={ok ? 'ok' : ''} style={{ '--team': teamColor(teams, t.id) }}>
            {ok ? '✓' : '…'} {t.name}
            <small>{ok ? label : 'waiting'}</small>
          </li>
        )
      })}
    </ul>
  )
}

// Phone: wager, then answer; everything else says to watch the TV.
export function FinalPhone({ state, me, refresh }) {
  const { room, teams } = state
  const fin = room.final
  const team = teams.find((t) => t.id === me.team_id)
  const mine = (state.finalEntries ?? []).find((e) => e.team_id === me.team_id)
  const max = Math.max(team?.score ?? 0, 0)
  const [wager, setWager] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const now = useNow(fin.status === 'question', 250)
  const left = fin.ends_at ? Math.max(0, Math.ceil((fin.ends_at - now) / 1000)) : FINAL_SECONDS

  async function act(fn) {
    setBusy(true)
    setError('')
    try {
      await fn()
      await refresh()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  let body
  if (fin.status === 'pick') body = <p className="caption">Picking the category… watch the TV!</p>
  else if (fin.status === 'wager') {
    body = (
      <form
        className="stack final-form"
        onSubmit={(e) => {
          e.preventDefault()
          act(() => finalWager(room.id, Math.min(max, Math.max(0, Math.floor(Number(wager) || 0)))))
        }}
      >
        <p className="caption">
          Category: <strong>{fin.category}</strong>
        </p>
        <p className="muted">Wager 0 to {max.toLocaleString()} (your team only needs one)</p>
        <input type="number" inputMode="numeric" min="0" max={max} value={wager} placeholder="0" onChange={(e) => setWager(e.target.value)} />
        <button type="submit" className="primary big" disabled={busy}>
          {mine?.wager != null ? `Change wager (now ${mine.wager})` : 'Lock in wager'}
        </button>
        {mine?.wager != null && <p className="caption">✓ Locked in: {mine.wager}</p>}
      </form>
    )
  } else if (fin.status === 'question') {
    body = (
      <form
        className="stack final-form"
        onSubmit={(e) => {
          e.preventDefault()
          act(() => finalAnswer(room.id, answer))
        }}
      >
        <p className="muted">{fin.category}</p>
        <p className="caption">{fin.prompt}</p>
        <p className={`allplay-clock ${left <= 10 ? 'urgent' : ''}`}>{left}s</p>
        <input value={answer} maxLength={120} placeholder="Your answer" onChange={(e) => setAnswer(e.target.value)} disabled={left === 0} />
        <button type="submit" className="primary big" disabled={busy || left === 0}>
          {mine?.answer ? 'Update answer' : 'Submit answer'}
        </button>
        {mine?.answer && <p className="caption">✓ Saved: “{mine.answer}”</p>}
      </form>
    )
  } else {
    body = (
      <>
        <p className="caption">Watch the TV for the reveal! 📺</p>
        {mine && (
          <p className="muted">
            Your wager: {mine.wager ?? 0} · Your answer: “{mine.answer || '—'}”
          </p>
        )}
      </>
    )
  }

  return (
    <div className="player" style={{ '--team': teamColor(teams, me.team_id) }}>
      <header className="player-header">
        <span className="team-name">{team?.name}</span>
        <span className="team-score">{team?.score} pts</span>
      </header>
      <p className="allplay-badge">Final Jeopardy</p>
      {body}
      {error && <p className="error">{error}</p>}
    </div>
  )
}
