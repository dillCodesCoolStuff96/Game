// Wheel slice types, labels and colours (labels match wheel_slice_label in SQL).

export const sliceTypes = {
  points: { name: 'Points', hasAmount: true, label: (s) => `+${s.amount}` },
  double: { name: 'Double it!', label: () => 'Double it!' },
  lose_question: { name: 'Lose it!', label: () => 'Lose it!' },
  steal: { name: 'Steal', hasAmount: true, label: (s) => `Steal ${s.amount}` },
  lose: { name: 'Lose points', hasAmount: true, label: (s) => `−${s.amount}` },
  lose_half: { name: 'Lose half', label: () => 'Lose half' },
  bonus: { name: 'Bonus game', label: () => 'Bonus game' },
  bonus_room: { name: 'Bonus room', label: () => 'Bonus room' },
  shots: { name: 'Shots (per drink)', hasAmount: true, label: (s) => `🍻 ${s.amount}/shot` },
  // The host runs it in person; the wheel just announces it.
  pick_pack: { name: 'Pick a Pack!', label: () => 'Pick a Pack!' },
}

export const sliceLabel = (slice) => sliceTypes[slice.type]?.label(slice) ?? '?'

// Good slices green-ish, bad ones red-ish, special ones gold/purple.
const sliceColors = {
  points: ['#15803d', '#16a34a'],
  double: ['#ca8a04', '#ca8a04'],
  lose_question: ['#b91c1c', '#b91c1c'],
  steal: ['#7c3aed', '#7c3aed'],
  lose: ['#dc2626', '#991b1b'],
  lose_half: ['#7f1d1d', '#7f1d1d'],
  bonus: ['#0891b2', '#0891b2'],
  bonus_room: ['#db2777', '#db2777'],
  shots: ['#ea580c', '#ea580c'],
  pick_pack: ['#2563eb', '#2563eb'],
}

export function sliceColor(slice, index) {
  const pair = sliceColors[slice.type] ?? ['#334155', '#475569']
  return pair[index % 2]
}

// Big questions (400+) can have their own, lower chance so a big win plus a
// bonus game doesn't snowball. Wheels saved before this use the normal chance.
// Multiplier reel: slice types it boosts, and default odds for 1X..5X.
export const BOOSTED_TYPES = ['points', 'steal', 'shots']
export const DEFAULT_BOOST_ODDS = [25, 40, 20, 10, 5]
export const boostSlices = (slices, boost) =>
  boost > 1
    ? slices.map((s) => (BOOSTED_TYPES.includes(s.type) ? { ...s, amount: s.amount * boost } : s))
    : slices

export const BIG_QUESTION = 400
// A team "running away with it": past this score and at least double every other team.
export const RUNAWAY_SCORE = 1000

export const isRunaway = (teams, teamId, score) => {
  const others = teams.filter((t) => t.id !== teamId).map((t) => t.score)
  return score >= RUNAWAY_SCORE && others.length > 0 && score >= 2 * Math.max(0, ...others)
}

// Chance of the wheel after a correct answer. `score` is the team's score
// including the points they just won. The lowest chance that applies wins.
export function wheelChance(wheel, value, teams = [], teamId = null, score = 0) {
  let chance = value >= BIG_QUESTION && wheel.chance_big != null ? wheel.chance_big : wheel.chance
  if (wheel.chance_leader != null && isRunaway(teams, teamId, score)) {
    chance = Math.min(chance, wheel.chance_leader)
  }
  return chance
}

export const defaultWheel = {
  chance: 0.25,
  chance_big: 0.1,
  boost_chance: 0.1,
  boost_odds: [25, 40, 20, 10, 5],
  slices: [
    { type: 'points', amount: 100 },
    { type: 'double' },
    { type: 'lose', amount: 200 },
    { type: 'points', amount: 250 },
    { type: 'steal', amount: 200 },
    { type: 'lose_question' },
    { type: 'points', amount: 500 },
    { type: 'lose_half' },
    { type: 'bonus' },
    { type: 'points', amount: 100 },
    { type: 'bonus_room' },
  ],
}
