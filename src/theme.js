import { useEffect, useState } from 'react'

// Christmas mode: a `christmas` class on <html> switches on the festive
// palette and decorations. In a game it follows the room's setting (on unless
// the host turned it off); elsewhere it remembers this device's last choice.

const KEY = 'christmas-mode'

function remembered() {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function remember(on) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Storage blocked: the room setting still works.
  }
}

export const roomIsChristmas = (room) => (room ? room.christmas !== false : remembered())

export const isChristmas = () => document.documentElement.classList.contains('christmas')

// Applies the class for this screen. `tv` marks the big screen (its own snow).
export function useChristmasClass(room, { tv = false } = {}) {
  const on = roomIsChristmas(room)
  useEffect(() => {
    const html = document.documentElement
    html.classList.toggle('christmas', on)
    html.classList.toggle('tv-screen', tv)
    return () => html.classList.remove('tv-screen')
  }, [on, tv])
  return on
}

// Watches the <html> class, for components outside a room screen.
export function useChristmasWatch() {
  const [on, setOn] = useState(isChristmas)
  useEffect(() => {
    const observer = new MutationObserver(() => setOn(isChristmas()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  return on
}

// Start in the remembered mode before any screen loads.
document.documentElement.classList.toggle('christmas', remembered())
