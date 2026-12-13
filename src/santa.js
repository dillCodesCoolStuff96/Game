// Santa's 2X squares (the TV pieces are in components/Santa.jsx).

export const SANTA_VISITS = 2 // per game, at most
export const SANTA_DELAY_MS = [5000, 10000] // after going back to the board

// Chance Santa shows up this time: spread so about SANTA_VISITS happen per
// game, more likely when the team picking next is behind (a comeback boost),
// less likely when they're winning.
export function santaChance(visitsLeft, squaresLeft, teams, pickingTeamId) {
  if (visitsLeft <= 0 || squaresLeft < 2) return 0
  const base = visitsLeft / Math.max(squaresLeft, 1)
  const picking = teams.find((t) => t.id === pickingTeamId)
  const others = teams.filter((t) => t.id !== pickingTeamId).map((t) => t.score)
  let weight = 1
  if (picking && others.length) {
    const best = Math.max(...others)
    if (picking.score < best) weight = 2.5 // behind: Santa's coming to help
    else if (picking.score > best) weight = 0.4 // leading: less likely
  }
  return Math.min(1, base * weight)
}

// 4 or 5 random unplayed squares to mark 2X.
export function pickSantaSquares(board, played) {
  const open = board.flatMap((c) => c.questions).filter((q) => !played.has(q.id))
  const count = Math.min(open.length, 4 + Math.floor(Math.random() * 2))
  return open
    .map((q) => [Math.random(), q.id])
    .sort((a, b) => a[0] - b[0])
    .slice(0, count)
    .map(([, id]) => id)
}
