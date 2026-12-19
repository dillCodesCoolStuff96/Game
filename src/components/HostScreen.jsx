import { useEffect, useMemo, useRef, useState } from 'react'
import { navigate } from '../nav.js'
import { playBlip, playBuzzer, playJingle, playMoment, playUrl, setBoardMusic, setMomentSounds } from '../sounds.js'
import {
  backToBoard,
  closeBuzzers,
  expireBuzz,
  judgeAnswer,
  loadBoard,
  loadBonusDecks,
  loadFinal,
  loadHotSeat,
  loadSleighCrew,
  loadSounds,
  loadWheel,
  openBuzzers,
  reopenQuestion,
  revealAnswer,
  showQuestion,
  startBonus,
  setChristmas,
  startFinal,
  startHotSeat,
  startSanta,
  startWheel,
  undoLastScore,
} from '../storage.js'
import { teamColor } from '../teamColors.js'
import { useAnswerTimer } from '../useAnswerTimer.js'
import { useRoom } from '../useRoom.js'
import AllPlayHost from './AllPlayHost.jsx'
import { BonusTV } from './Bonus.jsx'
import { Match3TV } from './Match3.jsx'
import BoardView from './BoardView.jsx'
import DrawingHost from './Drawing.jsx'
import BuzzList from './BuzzList.jsx'
import SpotDiffImages from './SpotDiffImages.jsx'
import TeamSidebar from './TeamSidebar.jsx'
import { WheelTV } from './Wheel.jsx'
import { HotSeatTV } from './HotSeat.jsx'
import { hotSeatChance, newHotSeat, openHotSeatQuestions } from '../hotseat.js'
import { SANTA_DELAY_MS, SANTA_VISITS, pickSantaSquares, santaChance } from '../santa.js'
import { SantaArrival } from './Santa.jsx'
import { FinalTV } from './FinalJeopardy.jsx'
import { SleighFlyby, Snowfall, SnowPile, StringLights, WinnerOverlay } from './Festive.jsx'
import { remember, useChristmasClass } from '../theme.js'
import { wheelChance } from '../wheel.js'

// A buzz still waiting for the host's verdict (not timed out or judged).
const waiting = (b) => !b.expired && !b.result

// The TV view, driven from the host's PC. Keys:
// Space buzzers open/close · C correct · W wrong · A reveal answer · B back to board
// S stop timer · N time the next team · U undo last score
export default function HostScreen({ code }) {
  const { status, state, error, refresh } = useRoom(code)
  const [board, setBoard] = useState(null)
  const [wheelSetup, setWheelSetup] = useState(null)
  const [bonusDecks, setBonusDecks] = useState([])
  const [sleighCrew, setSleighCrew] = useState([])
  const [hotSeatSetup, setHotSeatSetup] = useState({})
  const [finalSetup, setFinalSetup] = useState({})
  const [soundboard, setSoundboard] = useState([])
  const [soundsLoaded, setSoundsLoaded] = useState(0)
  const [musicMuted, setMusicMuted] = useState(false)

  // Keyboard soundboard: 1-9 and 0 play soundboard clips 1-10, any time
  // (but not while typing in a box).
  useEffect(() => {
    function onKey(event) {
      if (event.target.closest?.('input, textarea, select, [contenteditable]')) return
      const match = /^(?:Digit|Numpad)(\d)$/.exec(event.code)
      if (!match) return
      const index = match[1] === '0' ? 9 : Number(match[1]) - 1
      const item = soundboard[index]
      if (!item) return
      event.preventDefault()
      playUrl(item.url)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [soundboard])
  const [actionError, setActionError] = useState('')

  const room = state?.room
  const buzzes = state?.buzzes
  const christmas = useChristmasClass(room, { tv: true })
  // For the buzz effect, which shouldn't re-run when the mode changes.
  const christmasRef = useRef(christmas)
  useEffect(() => {
    christmasRef.current = christmas
  }, [christmas])
  const [showWinner, setShowWinner] = useState(false)

  // Soundboard: the admin phone sets room.sound_cue; play each new one.
  const lastCue = useRef(undefined)
  const cue = room?.sound_cue
  useEffect(() => {
    if (lastCue.current !== undefined && cue?.id && cue.id !== lastCue.current) {
      // Bonus Correct / Pass from the admin phone (BonusTV listens for it).
      if (typeof cue.mark === 'boolean') window.dispatchEvent(new CustomEvent('bonus-mark', { detail: cue.mark }))
      else if (cue.url) playUrl(cue.url)
    }
    lastCue.current = cue?.id ?? null
  }, [cue?.id, cue?.url, cue?.mark])

  useEffect(() => {
    if (!room?.board_id) return
    loadSleighCrew(room.board_id).then(setSleighCrew)
    loadHotSeat(room.board_id).then(setHotSeatSetup)
    loadFinal(room.board_id).then(setFinalSetup)
    loadSounds(room.board_id).then((sounds) => {
      setMomentSounds(sounds)
      setSoundboard(sounds.board ?? [])
      setSoundsLoaded((n) => n + 1)
    })
    Promise.all([loadBoard(room.board_id), loadWheel(room.board_id), loadBonusDecks(room.board_id)])
      .then(([nextBoard, nextWheel, nextDecks]) => {
        setBoard(nextBoard)
        setWheelSetup(nextWheel)
        setBonusDecks(nextDecks)
      })
      .catch((err) => setActionError(err.message))
  }, [room?.board_id])

  // Board music: loops quietly while the board is up (M mutes it).
  const musicPlaying = Boolean(
    soundsLoaded && room && !musicMuted && room.phase === 'board' &&
      !room.wheel && !room.bonus && !room.match3 && !room.hotseat && !room.final,
  )
  useEffect(() => {
    setBoardMusic(musicPlaying)
  }, [musicPlaying, soundsLoaded])
  useEffect(() => () => setBoardMusic(false), [])

  const questions = useMemo(() => {
    const byId = new Map()
    for (const category of board ?? []) {
      for (const q of category.questions) byId.set(q.id, { ...q, category: category.name })
    }
    return byId
  }, [board])
  const question = room?.current_question_id ? questions.get(room.current_question_id) : null
  // All-play and drawing questions: every team at once, with their own views and keys.
  const isAllPlay = room?.phase !== 'board' && ['allplay', 'drawing'].includes(question?.kind)
  const EveryoneView = question?.kind === 'drawing' ? DrawingHost : AllPlayHost

  // When time runs out the alarm plays and the team stays on the clock until
  // the host picks Correct, Wrong or Next team.
  const timer = useAnswerTimer(room?.buzz_round)
  // For the automatic Next team after a wrong answer.
  const AUTO_NEXT_DELAY_MS = 1000
  const autoNext = useRef(null)
  const latestTimer = useRef(null)
  useEffect(() => {
    latestTimer.current = timer.current
  })
  useEffect(() => () => clearTimeout(autoNext.current), [])

  // Buzz ids already heard; null until the first load, so opening the screen
  // mid-round doesn't replay old buzzes.
  const heard = useRef(null)
  useEffect(() => {
    if (!buzzes) return
    const fresh = heard.current ? buzzes.filter((b) => !heard.current.has(b.id)) : []
    heard.current = new Set(buzzes.map((b) => b.id))
    if (fresh.length === 0) return
    // A new buzz that's now first in line (the very first buzz, or a re-buzz
    // when nobody else is waiting) goes straight on the clock.
    const first = buzzes.findIndex(waiting)
    if (first !== -1 && fresh.includes(buzzes[first]) && timer.current?.status !== 'running') {
      playMoment('buzz', playBuzzer)
      if (christmasRef.current) playJingle(2)
      timer.start(first, question?.answer_seconds)
    } else playBlip()
    // Only new buzzes should trigger this, not timer re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buzzes])

  // The buzz being judged: the team on the clock (until judged; Next team moves
  // the clock on). With no clock yet, the first team still waiting.
  const onClock = timer.current && buzzes?.[timer.current.index]
  let judgeIndex = buzzes?.findIndex(waiting) ?? -1
  if (onClock) judgeIndex = waiting(onClock) ? timer.current.index : -1

  // Next team in line after the one being timed (or the first, if nobody has
  // been timed yet), skipping buzzes that timed out or were judged.
  const nextAfter = (index) => buzzes?.findIndex((b, i) => i > index && waiting(b)) ?? -1
  const nextIndex = nextAfter(timer.current ? timer.current.index : -1)

  async function run(action) {
    setActionError('')
    try {
      await action()
    } catch (err) {
      setActionError(err.message)
    }
    refresh()
  }

  // Santa's 2X: decided when the timer fires, from the latest state.
  const latest = useRef(null)
  useEffect(() => {
    latest.current = { state, board }
  })
  const santaTimer = useRef(null)
  useEffect(() => () => clearTimeout(santaTimer.current), [])
  function maybeSanta(force = false) {
    const { state: now, board: currentBoard } = latest.current ?? {}
    const r = now?.room
    if (!r || !currentBoard || r.phase !== 'board' || r.santa) return
    if (r.wheel || r.bonus || r.match3 || r.hotseat) return
    const squares = currentBoard.reduce((n, c) => n + c.questions.length, 0)
    const squaresLeft = squares - now.played.size
    const used = r.santa_used ?? 0
    if (!force && Math.random() >= santaChance(SANTA_VISITS - used, squaresLeft, now.teams, r.picking_team_id)) return
    const marked = pickSantaSquares(currentBoard, now.played)
    if (marked.length) run(() => startSanta(r.id, marked, used + 1))
  }

  // Starts a hot seat if there's a player and an unused question.
  async function startHot() {
    const used = room.hotseat_used ?? []
    // Read the latest setup, so edits to the names/questions apply without a reload.
    const setup = await loadHotSeat(room.board_id).catch(() => hotSeatSetup)
    setHotSeatSetup(setup)
    const hot = newHotSeat(state.players, setup, used, state.teams)
    if (hot) await startHotSeat(room.id, hot, [...used, hot.index])
  }

  const actions = {
    toggleBuzzers: () =>
      run(() => (room.buzz_open ? closeBuzzers(room.id) : openBuzzers(room))),
    pick: (q) => run(() => showQuestion(room, q, state.teams)),
    reopen: (q) => {
      if (window.confirm(`Reopen "${q.category}" for ${q.value}?`)) {
        run(() => reopenQuestion(room.id, q.id))
      }
    },
    correct: () => {
      if (judgeIndex === -1) return
      timer.stop()
      const { id, team_id: teamId } = buzzes[judgeIndex]
      run(async () => {
        await judgeAnswer(id, true)
        playMoment('correct')
        if (christmas) playJingle()
        // Sometimes a correct answer lands the team on the wheel.
        const value = question?.value ?? 0
        const score = (state.teams.find((t) => t.id === teamId)?.score ?? 0) + value
        if (wheelSetup?.slices.length && Math.random() < wheelChance(wheelSetup, value, state.teams, teamId, score)) {
          await startWheel(room.id, teamId)
        }
      })
    },
    // Wheel on demand, for the team that last answered right.
    wheel: () => {
      if (room.wheel || room.bonus || room.match3 || !room.picking_team_id || !wheelSetup?.slices.length) return
      run(() => startWheel(room.id, room.picking_team_id))
    },
    // Penalty, then (after a 1 s pause so their time isn't eaten by the buzzer
    // sound) the next team in line goes on the clock automatically.
    wrong: () => {
      if (judgeIndex === -1) return
      timer.stop()
      playMoment('wrong')
      const judged = judgeIndex
      let next = nextAfter(judged)
      if (next === -1) next = buzzes.findIndex((b, i) => i !== judged && waiting(b))
      run(() => judgeAnswer(buzzes[judged].id, false))
      clearTimeout(autoNext.current)
      if (next === -1) return
      const round = room.buzz_round
      autoNext.current = setTimeout(() => {
        const now = latestTimer.current
        // Skip if the host already moved on (Next team, a new round, back to board…).
        if (latest.current?.state?.room?.phase !== 'question') return
        if (!now || now.round !== round || now.index !== judged || now.status === 'running') return
        timer.start(next, question?.answer_seconds)
      }, AUTO_NEXT_DELAY_MS)
    },
    reveal: () => {
      timer.stop()
      run(() => revealAnswer(room.id))
    },
    backToBoard: () => {
      timer.stop()
      run(async () => {
        await backToBoard(room.id)
        // Sometimes a hot seat follows (spread so all the questions get used).
        const used = room.hotseat_used ?? []
        const left = openHotSeatQuestions(hotSeatSetup, used).length
        const squares = board ? board.reduce((n, c) => n + c.questions.length, 0) : 0
        const squaresLeft = squares - state.played.size
        if (!room.wheel && !room.bonus && !room.match3 && Math.random() < hotSeatChance(left, squaresLeft)) {
          await startHot()
          return
        }
        // Otherwise, maybe Santa drops in 5-10 s later with 2X squares.
        clearTimeout(santaTimer.current)
        const delay = SANTA_DELAY_MS[0] + Math.random() * (SANTA_DELAY_MS[1] - SANTA_DELAY_MS[0])
        santaTimer.current = setTimeout(() => maybeSanta(), delay)
      })
    },
    // Hot seat on demand (J).
    hotseat: () => {
      if (room.hotseat || room.wheel || room.bonus || room.match3) return
      run(startHot)
    },
    undo: () => run(() => undoLastScore(room.id)),
    // Time the next team in line. If the team on the clock wasn't judged, they're
    // skipped without a penalty (and may buzz again).
    timeNext: () => {
      const skipped = onClock && waiting(onClock) ? onClock : null
      if (nextIndex !== -1) timer.start(nextIndex, question?.answer_seconds)
      else timer.stop()
      if (skipped) run(() => expireBuzz(skipped.id))
    },
  }

  // Full screen (F, or the corner button). Works on every screen of the TV.
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement)
    function onKey(event) {
      if (event.code !== 'KeyF' || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target.closest?.('input, textarea, select')) return
      event.preventDefault()
      toggleFullscreen()
    }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  useEffect(() => {
    function onKey(event) {
      if (!room || event.target.closest?.('input, textarea')) return
      // The wheel, bonus game and hot seat have their own keys.
      if (room.wheel || room.bonus || room.match3 || room.hotseat || room.final) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      // All-play questions handle their own keys (see AllPlayHost).
      const inQuestion = room.phase === 'question' && !isAllPlay
      const keys = {
        Space: inQuestion && actions.toggleBuzzers,
        KeyC: inQuestion && actions.correct,
        KeyW: inQuestion && actions.wrong,
        KeyA: inQuestion && actions.reveal,
        KeyB: room.phase !== 'board' && actions.backToBoard,
        KeyS: timer.stop,
        KeyN: actions.timeNext,
        KeyU: actions.undo,
        KeyH: actions.wheel,
        KeyJ: actions.hotseat,
        // Santa on demand (testing / for fun).
        KeyK: () => room.phase === 'board' && maybeSanta(true),
        KeyM: () => setMusicMuted((m) => !m),
      }
      const handler = keys[event.code]
      if (!handler) return
      event.preventDefault()
      handler()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (status === 'missing') {
    return (
      <div className="screen">
        <p>No game found with code {code}.</p>
        <button type="button" className="link" onClick={() => navigate('?host')}>
          ← Back
        </button>
      </div>
    )
  }
  if (!state) return <div className="screen muted">{error || 'Loading…'}</div>

  const { teams } = state
  // How much of the board is played, for the snow piling up.
  const squares = board ? board.reduce((n, c) => n + c.questions.length, 0) : 0
  const playedLevel = squares ? state.played.size / squares : 0
  const pickingTeam = teams.find((t) => t.id === room.picking_team_id)
  // For trying out bonus games without playing a question first: starts the
  // chosen deck for the team that's picking (or the first team).
  const testTeam = pickingTeam ?? teams[0]
  const testBonus = room.phase === 'board' && testTeam && bonusDecks.length > 0 &&
    !room.wheel && !room.bonus && !room.match3 && (
    <select
      className="secondary test-bonus"
      value=""
      onChange={(e) => e.target.value && run(() => startBonus(room.id, testTeam.id, e.target.value))}
    >
      <option value="">Test a bonus game for {testTeam.name}…</option>
      {bonusDecks.filter((d) => d.items.length > 0).map((d) => (
        <option key={d.id} value={d.id}>{d.name}</option>
      ))}
    </select>
  )
  const wheelButton = pickingTeam && !room.wheel && !room.bonus && !room.match3 && (
    <button type="button" className="secondary" onClick={actions.wheel}>
      Spin the wheel for {pickingTeam.name} (H)
    </button>
  )

  return (
    <div className="tv">
      {christmas && (
        <>
          <Snowfall />
          <SleighFlyby onFly={playJingle} crew={sleighCrew} />
          <SnowPile level={playedLevel} />
        </>
      )}
      {showWinner && teams.length > 0 && (
        <WinnerOverlay
          teams={teams}
          colorOf={(id) => teamColor(teams, id)}
          christmas={christmas}
          onClose={() => setShowWinner(false)}
        />
      )}
      <TeamSidebar code={code} state={state} refresh={refresh} />
      {!fullscreen && (
        <button type="button" className="fullscreen-button" onClick={toggleFullscreen} title="Full screen (F)">
          ⛶ Full screen (F)
        </button>
      )}

      <main className="tv-main">
        {!room.board_id ? (
          <p className="muted">This game has no board. Start a new game from the host page.</p>
        ) : room.phase === 'board' || !question ? (
          <>
            <h2 className="tv-heading">
              {pickingTeam ? (
                <>
                  <span style={{ color: teamColor(teams, pickingTeam.id) }}>{pickingTeam.name}</span>
                  's pick
                </>
              ) : (
                'Pick a question'
              )}
            </h2>
            {board ? (
              <>
              {christmas && <StringLights />}
              {room.santa && <SantaArrival key={room.santa.id} santa={room.santa} />}
              <BoardView
                festive={christmas}
                doubled={room.santa?.squares ?? []}
                board={board}
                played={state.played}
                onPick={actions.pick}
                onReopen={(q) => actions.reopen(questions.get(q.id))}
              />
              </>
            ) : (
              <p className="muted">Loading board…</p>
            )}
          </>
        ) : isAllPlay && !room.allplay ? (
          // Opened without its all-play/drawing setup (e.g. by an older version of
          // the app): reopening the square sets it up properly.
          <div className="question-view">
            <p className="question-prompt small">{question.prompt}</p>
            <p className="muted">This question needs a restart to work properly.</p>
            <div className="host-controls">
              <button type="button" className="primary big" onClick={() => actions.pick(question)}>
                Restart this question
              </button>
              <button type="button" className="secondary" onClick={actions.backToBoard}>
                Back to board (B)
              </button>
            </div>
          </div>
        ) : isAllPlay ? (
          <EveryoneView
            key={room.buzz_round}
            question={question}
            state={state}
            run={run}
            controls={
              <>
                <button
                  type="button"
                  className={room.phase === 'answer' ? 'primary big' : 'secondary'}
                  onClick={actions.backToBoard}
                >
                  Back to board (B)
                </button>
                <button type="button" className="secondary" onClick={actions.undo}>
                  Undo last score (U)
                </button>
                {wheelButton}
                <button type="button" className="link" onClick={() => navigate('?host')}>
                  ← Games
                </button>
              </>
            }
          />
        ) : (
          <QuestionView
            question={question}
            phase={room.phase}
            state={state}
            timer={timer}
          />
        )}

        {!isAllPlay && (
          <div className="host-controls">
            {room.phase === 'question' && (
              <>
                <button type="button" className="primary big" onClick={actions.toggleBuzzers}>
                  {room.buzz_open ? 'Close buzzers' : 'Open buzzers'} (Space)
                </button>
                {judgeIndex !== -1 && (
                  <>
                    <button type="button" className="judge correct" onClick={actions.correct}>
                      ✓ Correct (C)
                    </button>
                    <button type="button" className="judge wrong" onClick={actions.wrong}>
                      ✗ Wrong (W)
                    </button>
                  </>
                )}
                {timer.current?.status === 'running' && (
                  <button type="button" className="secondary" onClick={timer.stop}>
                    Stop timer (S)
                  </button>
                )}
                {(nextIndex !== -1 || (onClock && waiting(onClock))) && (
                  <button type="button" className="secondary" onClick={actions.timeNext}>
                    {timer.current ? 'Next team' : 'Start timer'} (N)
                  </button>
                )}
                <button type="button" className="secondary" onClick={actions.reveal}>
                  Reveal answer (A)
                </button>
                {/* Leaves the question unplayed, e.g. after picking the wrong square. */}
                <button type="button" className="secondary" onClick={actions.backToBoard}>
                  Back to board (B)
                </button>
              </>
            )}
            {room.phase === 'answer' && (
              <button type="button" className="primary big" onClick={actions.backToBoard}>
                Back to board (B)
              </button>
            )}
            <button type="button" className="secondary" onClick={actions.undo}>
              Undo last score (U)
            </button>
            {wheelButton}
            {testBonus}
            <span className="answer-time">
              <span className="muted small">Answer time</span>
              <button
                type="button"
                aria-label="Less time"
                onClick={() => timer.setSeconds(timer.seconds - 1)}
              >
                −
              </button>
              <strong>{timer.seconds}s</strong>
              {question?.answer_seconds && (
                <span className="muted small">(this question: {question.answer_seconds}s)</span>
              )}
              <button
                type="button"
                aria-label="More time"
                onClick={() => timer.setSeconds(timer.seconds + 1)}
              >
                +
              </button>
            </span>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                const cats = (finalSetup.categories ?? []).filter((c) => c.name?.trim() && c.prompt?.trim())
                if (!cats.length) return setActionError('Add your Final Jeopardy categories in Set up questions first')
                const all = (finalSetup.categories ?? []).filter((c) => c.name?.trim() && c.prompt?.trim())
                const choice = Math.floor(Math.random() * all.length)
                run(() => startFinal(room.id, { status: 'pick', options: all.map((c) => c.name), choice }))
              }}
            >
              🎯 Final Jeopardy
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                playMoment('winner')
                setShowWinner(true)
              }}
            >
              🏆 Crown the winner
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                run(async () => {
                  remember(!christmas)
                  await setChristmas(room.id, !christmas)
                })
              }
            >
              🎄 Christmas mode: {christmas ? 'on' : 'off'}
            </button>
            <button type="button" className="link" onClick={() => navigate('?host')}>
              ← Games
            </button>
          </div>
        )}
        {(actionError || error) && <p className="error">{actionError || error}</p>}
        {room.wheel && wheelSetup && (
          <WheelTV
            room={room}
            teams={teams}
            slices={room.wheel.slices ?? wheelSetup.slices}
            decks={bonusDecks}
            run={run}
          />
        )}
        {room.final && (
          <FinalTV
            room={room}
            teams={teams}
            entries={state.finalEntries ?? []}
            setup={{ categories: (finalSetup.categories ?? []).filter((c) => c.name?.trim() && c.prompt?.trim()) }}
            run={run}
            onCrown={() => {
              playMoment('winner')
              setShowWinner(true)
            }}
          />
        )}
        {room.hotseat && (
          <HotSeatTV
            room={room}
            teams={teams}
            odds={wheelSetup?.boost_odds}
            run={run}
          />
        )}
        {room.bonus && <BonusTV room={room} teams={teams} decks={bonusDecks} run={run} />}
        {room.match3 && <Match3TV room={room} teams={teams} run={run} />}
      </main>
    </div>
  )
}

// A picture that starts very blurred and gets clearer while `running`.
function FuzzyPicture({ src, seconds, running, clear }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!running || clear) return
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      setElapsed((e) => Math.min(seconds, e + (now - last) / 1000))
      last = now
    }, 100)
    return () => clearInterval(id)
  }, [running, clear, seconds])
  const left = clear ? 0 : 1 - elapsed / seconds
  // Eases out: very fuzzy for a while, then the last details snap in.
  const blur = 48 * left ** 1.6
  return (
    <div className="fuzzy-frame">
      <img
        className="question-image"
        src={src}
        alt=""
        style={{ filter: `blur(${blur.toFixed(1)}px)`, transform: `scale(${1 + 0.08 * left})` }}
      />
    </div>
  )
}

// The question text appears a few seconds after the pick, so the host can
// read it out loud first.
const PROMPT_DELAY_MS = 3000

function QuestionView({ question, phase, state, timer }) {
  const { room, buzzes } = state
  const [shownId, setShownId] = useState(null)
  useEffect(() => {
    const id = setTimeout(() => setShownId(question.id), PROMPT_DELAY_MS)
    return () => clearTimeout(id)
  }, [question.id])
  const promptShown = shownId === question.id || phase === 'answer'
  const winner = buzzes.find((b) => b.result === 'correct')
  const winnerTeam = winner && state.teams.find((t) => t.id === winner.team_id)

  return (
    <div className={`question-view ${question.spotdiff ? 'with-spotdiff' : ''}`}>
      <p className="question-meta">
        {question.category} · <strong>{question.value}</strong>
        {room.question_multiplier > 1 && (
          <span className="double-badge inline">🎅 2X = {question.value * room.question_multiplier}</span>
        )}
      </p>
      <p className={`question-prompt ${phase === 'answer' ? 'small' : ''} ${promptShown ? '' : 'hidden'}`}>
        {question.prompt}
      </p>
      {question.spotdiff ? (
        <>
          {/* How many to find, from the markers set up in the editor. */}
          {question.spotdiff.spots?.length > 0 && (
            <p className="spotdiff-count">
              Find <strong>{question.spotdiff.spots.length}</strong>{' '}
              {question.spotdiff.spots.length === 1 ? 'difference' : 'differences'}
            </p>
          )}
          <SpotDiffImages spotdiff={question.spotdiff} reveal={phase === 'answer'} />
        </>
      ) : question.image_url && question.fuzzy_seconds ? (
        <FuzzyPicture
          key={question.id}
          src={question.image_url}
          seconds={question.fuzzy_seconds}
          // Sharpens only while buzzers are open and nobody is answering.
          running={room.buzz_open && !buzzes.some(waiting)}
          clear={phase === 'answer'}
        />
      ) : (
        question.image_url && <img className="question-image" src={question.image_url} alt="" />
      )}

      {phase === 'answer' ? (
        <div className="answer-reveal">
          <p className="answer-text">{question.answer}</p>
          {winnerTeam ? (
            <p style={{ color: teamColor(state.teams, winnerTeam.id) }}>
              ✓ {winnerTeam.name} +{question.value * (room.question_multiplier || 1)}
            </p>
          ) : (
            <p className="muted">Nobody got it</p>
          )}
        </div>
      ) : (
        <p className={`buzz-state small ${room.buzz_open ? 'open' : ''}`}>
          {room.buzz_open ? 'Buzzers open!' : 'Buzzers closed'}
        </p>
      )}

      <BuzzList state={state} timer={timer} value={question.value} />
    </div>
  )
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.()
  else document.documentElement.requestFullscreen?.().catch(() => {})
}
