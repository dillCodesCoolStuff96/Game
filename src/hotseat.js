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

const norm = (s) => (s ?? '').trim().toLowerCase()

// "Sarah = Reindeer" lines -> [{ name, team }] (team optional).
export function parsePeople(text) {
  return text
    .split('\n')
    .map((line) => {
      const [name, team = ''] = line.split('=').map((s) => s.trim())
      return name ? { name, ...(team && { team }) } : null
    })
    .filter(Boolean)
}

export const peopleText = (people = []) =>
  people.map((p) => (p.team ? `${p.name} = ${p.team}` : p.name)).join('\n')

// Who goes on the name wheel: the host's list from setup if there is one (so
// people without phones can play), otherwise every player with a team. A
// listed name gets its team from the list, else from a phone player with the
// same name; no team = the host picks it on the TV after a right answer.
export function hotSeatRoster(players, setup, teams = []) {
  const people = setup?.people ?? []
  if (people.length === 0) {
    return players.filter((p) => p.team_id).map((p) => ({ user_id: p.user_id, name: p.name, team_id: p.team_id }))
  }
  return people.map((person) => {
    const player = players.find((p) => norm(p.name) === norm(person.name))
    const team = person.team && teams.find((t) => norm(t.name) === norm(person.team))
    return { user_id: player?.user_id ?? null, name: person.name, team_id: team?.id ?? player?.team_id ?? null }
  })
}

// The live state to start a Hot Seat, or null if there's nobody or nothing to ask.
// Everyone on the roster goes on the name wheel (repeats allowed).
export function newHotSeat(players, setup, used = [], teams = []) {
  const open = openHotSeatQuestions(setup, used)
  const named = hotSeatRoster(players, setup, teams)
  if (open.length === 0 || named.length === 0) return null
  const question = open[Math.floor(Math.random() * open.length)]
  const slice = Math.floor(Math.random() * named.length)
  const pick = named[slice]
  return {
    status: 'spinning',
    names: named,
    slice,
    user_id: pick.user_id,
    name: pick.name,
    team_id: pick.team_id,
    index: question.i,
    prompt: question.prompt,
    base: Number(setup.base) || 50,
  }
}
