import { useState } from 'react'

// The category grid. Played questions are blank; clicking one offers to reopen it.
// tag(question), if given, labels a cell (the setup screen shows question types).
// onRename(category, name), if given, makes the category names editable.
export default function BoardView({ board, played, onPick, onReopen, tag, onRename }) {
  const rows = Math.max(0, ...board.map((c) => c.questions.length))

  return (
    <div className="board" style={{ '--columns': board.length }}>
      {board.map((category) => (
        <div key={category.id} className="board-category">
          {onRename ? <CategoryName category={category} onRename={onRename} /> : category.name}
        </div>
      ))}
      {Array.from({ length: rows }, (_, row) =>
        board.map((category) => {
          const q = category.questions[row]
          if (!q) return <div key={`${category.id}-${row}`} className="board-cell empty" />
          const done = played.has(q.id)
          return (
            <button
              key={q.id}
              type="button"
              className={`board-cell ${done ? 'played' : ''}`}
              onClick={() => (done ? onReopen(q) : onPick(q))}
              aria-label={`${category.name} for ${q.value}${done ? ' (played)' : ''}`}
            >
              {done ? '' : q.value}
              {tag?.(q) && <span className="cell-tag">{tag(q)}</span>}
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
