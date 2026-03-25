import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from 'ft-design-system'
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
  return (
    <div style={{ width: '100%' }}>
      <Select
        value={selectedId || ''}
        onValueChange={(val) => onSelect(val || null)}
      >
        <SelectTrigger>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="">Clear selection</SelectItem>
          {branches.map((b) => (
            <SelectItem key={b.id} value={b.id}>
              {b.name}
              {typeof b.count === 'number' ? ` (${b.count})` : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
