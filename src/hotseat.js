// Hot Seat helpers (the TV/phone screens are in components/HotSeat.jsx).

// Chance of a Hot Seat when going back to the board: questions left / squares
// left, so all of them get used, spread across the game.
export function hotSeatChance(questionsLeft, squaresLeft) {
  if (questionsLeft <= 0) return 0
  return Math.min(1, questionsLeft / Math.max(squaresLeft, 1))
}

// Questions that still have a prompt and haven't been used this game.
export function openHotSeatQuestions(setup, used = []) {
  return (setup?.questions ?? [])
    .map((q, i) => ({ ...q, i }))
    .filter((q) => q.prompt?.trim() && !used.includes(q.i))
}

// The live state to start a Hot Seat, or null if there's nobody or nothing to ask.
// Every player with a team goes on the name wheel (repeats allowed).
export function newHotSeat(players, setup, used = []) {
  const open = openHotSeatQuestions(setup, used)
  const named = players.filter((p) => p.team_id)
  if (open.length === 0 || named.length === 0) return null
  const question = open[Math.floor(Math.random() * open.length)]
  const slice = Math.floor(Math.random() * named.length)
  const pick = named[slice]
  return {
    status: 'spinning',
    names: named.map((p) => ({ user_id: p.user_id, name: p.name, team_id: p.team_id })),
    slice,
    user_id: pick.user_id,
    name: pick.name,
    team_id: pick.team_id,
    index: question.i,
    prompt: question.prompt,
    base: Number(setup.base) || 50,
  }
}
