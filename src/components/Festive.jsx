import { useEffect, useRef } from 'react'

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
