import { useState } from 'react'
import { playUnwrap } from '../sounds.js'

// The category grid. Played questions are blank; clicking one offers to reopen it.
// tag(question), if given, labels a cell (the setup screen shows question types).
// onRename(category, name), if given, makes the category names editable.
// festive: squares are presents that tear open (with a sound) before the pick.
// doubled: question ids Santa marked 2X (shown with a badge).
export default function BoardView({ board, played, onPick, onReopen, tag, onRename, festive = false, doubled = [] }) {
  const rows = Math.max(0, ...board.map((c) => c.questions.length))
  const [opening, setOpening] = useState(null)

  function pick(q) {
    if (!festive) return onPick(q)
    if (opening) return
    setOpening(q.id)
    playUnwrap()
    setTimeout(() => {
      setOpening(null)
      onPick(q)
    }, 650)
  }

  return (
    <div className="board" style={{ '--columns': board.length }}>
      {board.map((category) => (
        <div key={category.id} className="board-category">
          {onRename ? <CategoryName category={category} onRename={onRename} /> : category.name}
        </div>
      ))}
      {Array.from({ length: rows }, (_, row) =>
        board.map((category, col) => {
          const q = category.questions[row]
          if (!q) return <div key={`${category.id}-${row}`} className="board-cell empty" />
          const done = played.has(q.id)
          return (
            <button
              key={q.id}
              type="button"
              className={`board-cell ${done ? 'played' : ''} ${(row + col) % 2 ? 'gift-green' : ''} ${opening === q.id ? 'unwrapping' : ''} ${!done && doubled.includes(q.id) ? 'doubled' : ''}`}
              onClick={() => (done ? onReopen(q) : pick(q))}
              aria-label={`${category.name} for ${q.value}${done ? ' (played)' : ''}`}
            >
              {done ? '' : q.value}
              {tag?.(q) && <span className="cell-tag">{tag(q)}</span>}
              {!done && doubled.includes(q.id) && <span className="double-badge">2X</span>}
            </button>
          )
        }),
      )}
    </div>
  )
}

// An editable category name; saves when you click away or press Enter.
function CategoryName({ category, onRename }) {
  const [name, setName] = useState(category.name)
  function save() {
    const next = name.trim()
    if (!next) setName(category.name)
    else if (next !== category.name) onRename(category, next)
  }
  return (
    <input
      className="category-name"
      aria-label="Category name"
      value={name}
      maxLength={60}
      onChange={(e) => setName(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') { setName(category.name); setTimeout(() => e.target.blur()) }
      }}
    />
  )
}
