import { useEffect, useState } from 'react'
import { playBoom, playJingle, playMoment } from '../sounds.js'

// Santa flies in with a sack, "HO HO HO! 2X", then the marked squares glow.
// Shown on the TV for a few seconds each time a new Santa visit starts.
export function SantaArrival({ santa }) {
  const [showing, setShowing] = useState(true)
  useEffect(() => {
    playMoment('santa', () => {
      playJingle(6)
      playBoom()
      setTimeout(() => playBoom(true), 900)
    })
    const done = setTimeout(() => setShowing(false), 4200)
    return () => clearTimeout(done)
  }, [santa.id])
  if (!showing) return null
  return (
    <div className="santa-arrival" aria-hidden="true">
      <span className="santa-flyer">🎅🛷</span>
      <p className="santa-banner">
        <span>HO HO HO!</span>
        <strong>{santa.squares.length} squares are now worth 2X!</strong>
        <small>Pick one quick — they vanish after the next pick</small>
      </p>
    </div>
  )
}
