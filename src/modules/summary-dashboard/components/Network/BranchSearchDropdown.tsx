import { useState, useMemo } from 'react'
import type { BranchForNetwork } from '../../data/branchApiService'

type BranchOption = BranchForNetwork & { count?: number }

interface BranchSearchDropdownProps {
  branches: BranchOption[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  placeholder?: string
}

export default function BranchSearchDropdown({
  branches,
  selectedId,
  onSelect,
  placeholder = 'Search branch…',
}: BranchSearchDropdownProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    if (!query.trim()) return branches
    const q = query.toLowerCase()
    return branches.filter((b) => b.name.toLowerCase().includes(q))
  }, [branches, query])

  const selected = useMemo(() => branches.find((b) => b.id === selectedId), [branches, selectedId])

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <input
        type="text"
        value={open ? query : (selected ? `${selected.name}${typeof selected.count === 'number' ? ` (${selected.count})` : ''}` : '')}
        onChange={(e) => {
          setQuery(e.target.value)
          if (!open) setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        style={{
          width: '100%',
          padding: '8px 12px',
          borderRadius: '6px',
          border: '1px solid var(--border-primary)',
          fontSize: '13px',
          background: 'var(--bg-primary)',
          color: 'var(--text-primary)',
        }}
      />
      {open && (
        <ul
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            margin: 0,
            padding: '4px 0',
            listStyle: 'none',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-primary)',
            borderRadius: '6px',
            maxHeight: '200px',
            overflow: 'auto',
            zIndex: 1000,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          }}
        >
          <li>
            <button
              type="button"
              onClick={() => {
                onSelect(null)
                setOpen(false)
                setQuery('')
              }}
              style={{
                width: '100%',
                padding: '8px 12px',
                textAlign: 'left',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                fontSize: '13px',
                color: 'var(--text-secondary)',
              }}
            >
              Clear selection
            </button>
          </li>
          {filtered.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(b.id)
                  setOpen(false)
                  setQuery('')
                }}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  textAlign: 'left',
                  border: 'none',
                  background: selectedId === b.id ? 'var(--bg-hover)' : 'transparent',
                  cursor: 'pointer',
                  fontSize: '13px',
                  color: 'var(--text-primary)',
                }}
              >
                {b.name}
                {typeof b.count === 'number' ? ` (${b.count})` : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
