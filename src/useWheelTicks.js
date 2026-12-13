import { useEffect } from 'react'
import { playTick } from './sounds.js'

// Clicks each time a slice edge passes the pointer while a wheel spins, by
// reading the wheel's actual angle every frame (so the clicks slow down with
// it). `groupRef` is the rotating <g> of a WheelGraphic.
export function useWheelTicks(groupRef, active, sliceCount, ms) {
  useEffect(() => {
    if (!active) return
    const step = 360 / Math.max(sliceCount, 1)
    let last = null
    let frame
    const loop = () => {
      const el = groupRef.current
      if (el) {
        const m = new DOMMatrixReadOnly(getComputedStyle(el).transform)
        const angle = (Math.atan2(m.b, m.a) * 180) / Math.PI
        const edge = Math.floor((((angle % 360) + 360) % 360) / step)
        if (last != null && edge !== last) playTick()
        last = edge
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    const stop = setTimeout(() => cancelAnimationFrame(frame), ms + 1000)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(stop)
    }
  }, [groupRef, active, sliceCount, ms])
}
