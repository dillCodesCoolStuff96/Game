import { useEffect, useRef, useState } from 'react'

// Gentle snow falling over the TV. A canvas behind the overlays that never
// catches clicks. Turns itself off for people who ask for reduced motion.
export function Snowfall({ flakes = 140 }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    let width = 0
    let height = 0
    const resize = () => {
      const ratio = window.devicePixelRatio || 1
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const snow = Array.from({ length: flakes }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1 + Math.random() * 3,
      speed: 0.3 + Math.random() * 0.9,
      drift: Math.random() * Math.PI * 2,
      sway: 0.3 + Math.random() * 0.7,
      alpha: 0.4 + Math.random() * 0.5,
    }))

    let frame
    let last = performance.now()
    const draw = (now) => {
      const dt = Math.min((now - last) / 16.7, 3)
      last = now
      ctx.clearRect(0, 0, width, height)
      for (const f of snow) {
        f.y += f.speed * f.r * 0.5 * dt
        f.drift += 0.01 * dt
        f.x += Math.sin(f.drift) * f.sway * 0.5 * dt
        if (f.y > height + 5) {
          f.y = -5
          f.x = Math.random() * width
        }
        if (f.x > width + 5) f.x = -5
        if (f.x < -5) f.x = width + 5
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`
        ctx.fill()
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [flakes])

  return <canvas ref={canvasRef} className="snowfall" aria-hidden="true" />
}

const BULB_COLORS = ['#ef4444', '#22c55e', '#f5c542', '#3b82f6', '#ec4899']

// A drooping string of twinkling Christmas lights.
export function StringLights({ bulbs = 22 }) {
  const width = 1000
  const sag = 26
  // The wire droops between hooks; bulbs hang off it.
  const swags = 4
  const wireY = (x) => 6 + sag * Math.abs(Math.sin((x / width) * Math.PI * swags))
  const wire = Array.from({ length: 101 }, (_, i) => {
    const x = (i / 100) * width
    return `${i ? 'L' : 'M'}${x.toFixed(1)} ${wireY(x).toFixed(1)}`
  }).join(' ')

  return (
    <svg className="string-lights" viewBox={`0 0 ${width} 60`} preserveAspectRatio="none" aria-hidden="true">
      <path d={wire} fill="none" stroke="#1f3b2a" strokeWidth="2.5" />
      {Array.from({ length: bulbs }, (_, i) => {
        const x = ((i + 0.5) / bulbs) * width
        const y = wireY(x)
        const color = BULB_COLORS[i % BULB_COLORS.length]
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <rect x="-3" y="0" width="6" height="5" rx="1" fill="#3a4a3f" />
            <ellipse
              className="bulb"
              cx="0"
              cy="13"
              rx="5.5"
              ry="9"
              fill={color}
              style={{ '--glow': color, animationDelay: `${(i * 0.37) % 2.4}s` }}
            />
          </g>
        )
      })}
    </svg>
  )
}

// A little Santa hat (SVG) to perch on things.
export function SantaHat({ className = '' }) {
  return (
    <svg className={`santa-hat ${className}`} viewBox="0 0 100 80" aria-hidden="true">
      <path d="M12 62 C 20 30, 45 6, 72 10 C 86 12, 92 30, 90 44 C 80 36, 70 40, 66 62 Z" fill="#d42a2a" />
      <path d="M72 10 C 84 12, 90 26, 88 40" fill="none" stroke="#a51d1d" strokeWidth="4" />
      <rect x="4" y="56" width="74" height="18" rx="9" fill="#fff" />
      <circle cx="90" cy="46" r="10" fill="#fff" />
    </svg>
  )
}

// Santa's sleigh flies across the top of the TV every few minutes. The emoji
// face left (on Windows), so it flies right to left, reindeer first, on a new
// random swooping path each time.
export function SleighFlyby({ onFly, crew = [] }) {
  const [flying, setFlying] = useState(0)
  useEffect(() => {
    let timer
    const next = (ms) => {
      timer = setTimeout(() => {
        setFlying((n) => n + 1)
        onFly?.()
        next(180000 + Math.random() * 180000) // every 3-6 minutes
      }, ms)
    }
    next(60000 + Math.random() * 60000) // first one after 1-2 minutes
    return () => clearTimeout(timer)
  }, [onFly])
  if (!flying) return null
  return <Sleigh key={flying} crew={crew} flight={flying} />
}

// Three pullers for this flight: random pictures from the crew (repeating if
// there are fewer than 3), or null for reindeer. The first flight is always
// reindeer, and about 1 in 3 after that.
function pickPullers(crew, flight) {
  if (crew.length === 0 || flight === 1 || Math.random() < 1 / 3) return null
  const pool = [...crew].sort(() => Math.random() - 0.5)
  return [0, 1, 2].map((i) => pool[i % pool.length])
}

function Sleigh({ crew, flight }) {
  const [pullers] = useState(() => pickPullers(crew, flight))
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el?.animate) return
    // Waypoints from off the right edge to off the left, each at a random
    // height, tilting nose-down when diving and nose-up when climbing.
    const steps = 9
    const base = 4 + Math.random() * 14 // vh from the top
    let prevY = base
    const frames = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps
      const y = i === 0 ? base : Math.max(0, base + (Math.random() - 0.5) * 22)
      const tilt = Math.max(-14, Math.min(14, (y - prevY) * 1.6))
      prevY = y
      return { transform: `translate(${105 - t * 215}vw, ${y}vh) rotate(${-tilt}deg)`, offset: t }
    })
    frames[0].transform = `translate(105vw, ${base}vh)`
    const animation = el.animate(frames, { duration: 10000 + Math.random() * 4000, easing: 'linear', fill: 'forwards' })
    return () => animation.cancel()
  }, [])
  return (
    <div ref={ref} className="sleigh" aria-hidden="true">
      {pullers ? (
        <span className="sleigh-crew-team">
          {pullers.map((url, i) => (
            <img key={i} src={url} alt="" style={{ animationDelay: `${i * 0.12}s` }} />
          ))}
        </span>
      ) : (
        <span className="sleigh-team">🦌🦌🦌</span>
      )}
      <span className="sleigh-ride">
        🛷<span className="sleigh-rider">🎅</span>
      </span>
      <span className="sleigh-sparkle">✨</span>
    </div>
  )
}

// Snow piling up along the bottom of the TV as the board gets played.
// `level` is 0 (fresh) to 1 (every square played).
export function SnowPile({ level }) {
  return <div className="snow-pile" style={{ '--pile': Math.min(Math.max(level, 0), 1) }} aria-hidden="true" />
}

// Fireworks bursting behind the winner screen.
export function Fireworks() {
  const canvasRef = useRef(null)
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)
    const colors = ['#ef4444', '#22c55e', '#f5c542', '#3b82f6', '#ec4899', '#ffffff']
    let sparks = []
    const burst = () => {
      const x = canvas.width * (0.15 + Math.random() * 0.7)
      const y = canvas.height * (0.12 + Math.random() * 0.4)
      const color = colors[Math.floor(Math.random() * colors.length)]
      for (let i = 0; i < 70; i++) {
        const angle = (i / 70) * Math.PI * 2
        const speed = 2 + Math.random() * 4
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color })
      }
    }
    const every = setInterval(burst, 450)
    burst()
    let frame
    const draw = () => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.globalCompositeOperation = 'lighter'
      for (const s of sparks) {
        s.x += s.vx
        s.y += s.vy
        s.vy += 0.05
        s.vx *= 0.985
        s.life -= 0.012
        ctx.globalAlpha = Math.max(s.life, 0)
        ctx.fillStyle = s.color
        ctx.beginPath()
        ctx.arc(s.x, s.y, 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      sparks = sparks.filter((s) => s.life > 0)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      clearInterval(every)
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [])
  return <canvas ref={canvasRef} className="fireworks" aria-hidden="true" />
}

// End of the game: the top team with fireworks (and a Santa hat dropping onto
// their name in Christmas mode). Ties share the stage.
export function WinnerOverlay({ teams, colorOf, christmas, onClose }) {
  const top = Math.max(...teams.map((t) => t.score))
  const winners = teams.filter((t) => t.score === top)
  const others = teams.filter((t) => t.score !== top).sort((a, b) => b.score - a.score)
  return (
    <div className="winner-overlay" onClick={onClose}>
      <Fireworks />
      <p className="winner-kicker">{christmas ? '🎄 Merry Christmas to the champions 🎄' : '🏆 Champions 🏆'}</p>
      <div className="winner-names">
        {winners.map((t) => (
          <p key={t.id} className="winner-name" style={{ color: colorOf(t.id) }}>
            {christmas ? <SantaHat className="winner-hat" /> : <span className="winner-crown">👑</span>}
            {t.name}
          </p>
        ))}
      </div>
      <p className="winner-score">{top.toLocaleString()} points</p>
      {others.length > 0 && (
        <ol className="winner-rest" start={2}>
          {others.map((t) => (
            <li key={t.id}>
              <span style={{ color: colorOf(t.id) }}>{t.name}</span> · {t.score.toLocaleString()}
            </li>
          ))}
        </ol>
      )}
      <p className="muted small">Click anywhere to close</p>
    </div>
  )
}
