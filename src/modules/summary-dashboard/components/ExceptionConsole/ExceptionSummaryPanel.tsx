import { useMemo, useState, useRef, useEffect, useCallback } from 'react'
import { Chart as ChartJS, ArcElement, Tooltip as ChartTooltip } from 'chart.js'
import { Doughnut } from 'react-chartjs-2'
import type {
  Severity,
  ExceptionCategory,
  SeveritySummary,
  CategorySummary,
  TrendItem,
  ExceptionItem,
  DelayBuckets,
  DimensionCount,
} from '../../data/exceptionCommandService'
import type { DelayBucketConfig } from './ExceptionCommandConsole'
import type { LiveVehicleLocation } from '../../data/liveVehicleService'
import { fetchBranchChildren } from '../../data/branchApiService'
ChartJS.register(ArcElement, ChartTooltip)

export type LeftPanelView = 'exceptions' | 'vehicles'

// Theme-aware tokens for exceptions panel (resolved via CSS variables)
const FIGMA = {
  bgPrimary: 'var(--bg-primary)',
  bgSecondary: 'var(--border-primary)',
  borderPrimary: 'var(--border-primary)',
  borderSecondary: 'var(--border-secondary)',
  primary: 'var(--text-primary)',
  secondary: 'var(--text-secondary)',
  tertiary: 'var(--text-secondary)',
}

interface ExceptionSummaryPanelProps {
  severitySummary: SeveritySummary | null
  categorySummary: CategorySummary[]
  trends: TrendItem[]
  isLoading: boolean
  activeSeverityFilter: Severity | null
  activeCategoryFilter: ExceptionCategory | null
  activeDelayBucket?: string | null
  activeStatusTab?: string
  onSeverityFilter: (severity: Severity | null) => void
  onCategoryFilter: (category: ExceptionCategory | null) => void
  onDelayBucketFilter?: (bucket: string | null) => void
  /** Customizable delay bucket configuration */
  delayBucketConfig?: DelayBucketConfig[]
  onBucketConfigChange?: (config: DelayBucketConfig[]) => void
  /** Whether a delay-filtered vehicle fetch is in progress */
  isDelayFiltering?: boolean
  /** All vehicles (with delayMinutes enriched) for client-side bucket counting */
  allVehicles?: LiveVehicleLocation[]
  onStatusTabFilter?: (tab: string) => void
  lastMileRadiusKm?: number
  onLastMileRadiusChange?: (km: number) => void
  lastMileCount?: number
  // Dropdown filter props
  branchFilterOptions?: { value: string; label: string }[]
  transporterFilterOptions?: { value: string; label: string }[]
  selectedBranchFilter?: string
  selectedTransporterFilter?: string
  onBranchFilterChange?: (value: string) => void
  onTransporterFilterChange?: (value: string) => void
  isDropdownFiltering?: boolean
  leftPanelView?: LeftPanelView
  onLeftPanelViewChange?: (view: LeftPanelView) => void
  /** Used for "Delayed by" buckets and total count when in exceptions view */
  exceptions?: ExceptionItem[]
  /** Used for SLICE list (branch/transporter/route) so list isn't empty when dimension filter is on */
  exceptionsForSlice?: ExceptionItem[]
  /** Total journey count from live-lite API; used for the first card in "All Vehicles" view (Active journeys) */
  liveLiteJourneyCount?: number | null
  /** Total delayed journeys from analytics.count */
  totalDelayed?: number | null
  /** Real API delay buckets — if provided, used instead of client-side calculation */
  delayBuckets?: DelayBuckets | null
  /** Real API dimension breakdowns — if provided, used instead of client-side aggregation */
  transporterBreakdown?: DimensionCount[] | null
  branchBreakdown?: DimensionCount[] | null
  consigneeBreakdown?: DimensionCount[] | null
  routeBreakdown?: DimensionCount[] | null
  /** True when desk is a group login (show Branches tab); false for branch login (hide Branches) */
  isGroupLogin?: boolean
}

const STATUS_TABS = ['All', 'En route to loading', 'At Plant', 'In-Transit', 'At Destination', 'Last Mile'] as const
const ALL_SLICE_TABS = ['Branches', 'Transporters', 'Routes', 'Consignees'] as const
type SliceTab = (typeof ALL_SLICE_TABS)[number]
const SLICE_DIMENSION: Record<SliceTab, 'branch' | 'transporter' | 'route' | 'consignee'> = {
  Branches: 'branch',
  Transporters: 'transporter',
  Routes: 'route',
  Consignees: 'consignee',
}

const CATEGORY_COLORS: Record<ExceptionCategory, string> = {
  long_stoppages: '#17B8BE',
  reporting_delays: '#E91E63',
  route_deviations: '#1890FF',
  diversions: '#1890FF',
  detention: '#9C27B0',
}

const CATEGORY_DISPLAY_LABEL: Record<ExceptionCategory, string> = {
  long_stoppages: 'Long Stoppage',
  reporting_delays: 'Transit delay',
  route_deviations: 'Route Deviation',
  diversions: 'Diversion',
  detention: 'Detention',
}

/* ── Vehicle status doughnut chart for Live View ── */
const STATUS_CHART_CONFIG = [
  { status: 'BEFORE_ORIGIN', label: 'En route to loading', color: '#F59E0B' },
  { status: 'AT_ORIGIN', label: 'At Plant', color: '#10B981' },
  { status: 'IN_TRANSIT', label: 'In-Transit', color: '#1890FF' },
  { status: 'AT_DESTINATION', label: 'At Destination', color: '#A78BFA' },
] as const

function VehicleStatusChart({ allVehicles, activeStatusTab }: {
  allVehicles: LiveVehicleLocation[]
  activeStatusTab: string
}) {
  const chartData = useMemo(() => {
    const counts = STATUS_CHART_CONFIG.map(s => ({
      ...s,
      count: allVehicles.filter(v => v.journeyStatus === s.status).length,
    }))
    return counts
  }, [allVehicles])

  const total = allVehicles.length

  const doughnutData = useMemo(() => ({
    labels: chartData.map(c => c.label),
    datasets: [{
      data: chartData.map(c => c.count),
      backgroundColor: chartData.map(c => c.color),
      borderWidth: 0,
      hoverOffset: 4,
    }],
  }), [chartData])

  const doughnutOpts = useMemo(() => ({
    cutout: '65%',
    plugins: { tooltip: { enabled: true }, legend: { display: false } },
    responsive: true,
    maintainAspectRatio: false,
  }), [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flexShrink: 0 }}>
      {/* Doughnut + center label */}
      <div style={{ position: 'relative', width: 180, height: 180, margin: '0 auto' }}>
        <Doughnut data={doughnutData} options={doughnutOpts} />
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
        }}>
          <span style={{ fontSize: 28, fontWeight: 700, color: FIGMA.primary }}>{total}</span>
          <span style={{ fontSize: 12, color: FIGMA.secondary }}>Active</span>
        </div>
      </div>
      {/* Legend */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', justifyContent: 'center' }}>
        {chartData.map(c => (
          <div key={c.status} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.color, flexShrink: 0 }} />
            <span style={{ color: FIGMA.secondary }}>{c.label}</span>
            <span style={{ fontWeight: 600, color: FIGMA.primary }}>{c.count}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Stacked milestone bars for each slice dimension item */
function VehicleSliceBars({ allVehicles, sliceTab }: {
  allVehicles: LiveVehicleLocation[]
  sliceTab: SliceTab
}) {
  const rows = useMemo(() => {
    if (allVehicles.length === 0) return []

    // Group vehicles by dimension key
    const groups = new Map<string, LiveVehicleLocation[]>()
    for (const v of allVehicles) {
      let key: string
      if (sliceTab === 'Branches') key = v.origin || ''
      else if (sliceTab === 'Transporters') key = v.transporterName || ''
      else if (sliceTab === 'Routes') {
        if (!v.origin && !v.destination) { key = '' }
        else key = `${v.origin || '?'} → ${v.destination || '?'}`
      }
      else key = v.destination || ''
      if (!key) continue // skip vehicles with no data for this dimension
      const arr = groups.get(key)
      if (arr) arr.push(v)
      else groups.set(key, [v])
    }

    // Sort by total count desc — show all
    const sorted = Array.from(groups.entries())
      .sort((a, b) => b[1].length - a[1].length)

    const maxCount = Math.max(...sorted.map(([, vs]) => vs.length), 1)

    return sorted.map(([name, vs]) => {
      const total = vs.length
      const milestones = STATUS_CHART_CONFIG.map(s => ({
        ...s,
        count: vs.filter(v => v.journeyStatus === s.status).length,
      }))
      return { name, total, milestones, fillPercent: Math.round((total / maxCount) * 100) }
    })
  }, [allVehicles, sliceTab])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {rows.map((row) => (
        <div key={row.name} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '14px' }}>
            <span style={{ color: FIGMA.primary, fontWeight: 400 }}>
              {row.name} <span style={{ fontWeight: 600 }}>{row.total}</span>
            </span>
            <span style={{ color: FIGMA.secondary, fontSize: 12 }}>
              {row.milestones.map(m => String(m.count).padStart(2, '0')).join('/')}
            </span>
          </div>
          {/* Stacked bar */}
          <div style={{ display: 'flex', height: '14px', borderRadius: '4px', overflow: 'hidden', width: `${row.fillPercent}%`, minWidth: 4 }}>
            {row.milestones.map(m => m.count > 0 ? (
              <div
                key={m.status}
                style={{
                  flex: m.count,
                  background: m.color,
                  minWidth: 2,
                }}
              />
            ) : null)}
          </div>
        </div>
      ))}
    </div>
  )
}

const BUCKET_COLORS = ['#F59E0B', '#FF6B00', '#EF4444', '#A78BFA', '#10B981', '#3B82F6']

/** Searchable dropdown — supports async server search via onSearch callback */
function SearchableDropdown({ options, value, onChange, placeholder, isLoading, onSearch }: {
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
  placeholder: string
  isLoading?: boolean
  /** If provided, called on typing with debounce. Returns results to show instead of filtering options locally. */
  onSearch?: (query: string) => Promise<{ value: string; label: string }[]>
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<{ value: string; label: string }[] | null>(null)
  const [searching, setSearching] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(0 as any)
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null)

  // Track selected label
  useEffect(() => {
    if (!value) { setSelectedLabel(null); return }
    const found = options.find(o => o.value === value)?.label
      || searchResults?.find(o => o.value === value)?.label
    if (found) setSelectedLabel(found)
  }, [value, options, searchResults])

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // Focus input when opened
  useEffect(() => {
    if (open) {
      setSearch('')
      setSearchResults(null)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  // Debounced search
  const handleSearchInput = (q: string) => {
    setSearch(q)
    clearTimeout(debounceRef.current)
    if (!q.trim()) {
      setSearchResults(null)
      setSearching(false)
      return
    }
    if (onSearch) {
      setSearching(true)
      debounceRef.current = setTimeout(() => {
        onSearch(q.trim())
          .then(results => { setSearchResults(results); setSearching(false) })
          .catch(() => { setSearchResults([]); setSearching(false) })
      }, 300)
    }
  }

  // Items to display: server search results if searching, else local filter
  const displayItems = searchResults !== null
    ? searchResults
    : (search
      ? options.filter(o => o.label.toLowerCase().includes(search.toLowerCase()))
      : options)

  return (
    <div ref={containerRef} style={{ position: 'relative', flex: 1, minWidth: 0 }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%',
          padding: '8px 28px 8px 10px',
          borderRadius: '6px',
          border: `1px solid ${value ? '#A78BFA' : FIGMA.borderPrimary}`,
          background: value ? 'rgba(167,139,250,0.08)' : FIGMA.bgSecondary,
          color: selectedLabel ? FIGMA.primary : FIGMA.tertiary,
          fontSize: '13px',
          fontWeight: 500,
          cursor: 'pointer',
          textAlign: 'left',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        {isLoading ? (
          <span style={{ width: 12, height: 12, border: '2px solid #A78BFA', borderTopColor: 'transparent', borderRadius: '50%', animation: 'exc-shimmer 0.6s linear infinite', display: 'inline-block', flexShrink: 0 }} />
        ) : null}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>
          {selectedLabel || placeholder}
        </span>
        {value ? (
          <span
            onClick={e => { e.stopPropagation(); onChange(''); setOpen(false) }}
            style={{ flexShrink: 0, color: FIGMA.tertiary, fontSize: '15px', lineHeight: 1, cursor: 'pointer', padding: '0 2px' }}
          >×</span>
        ) : (
          <svg width="10" height="6" viewBox="0 0 10 6" fill="none" style={{ flexShrink: 0, position: 'absolute', right: 10 }}>
            <path d="M1 1L5 5L9 1" stroke="#a0a0a0" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        )}
      </button>
      {open && (
        <div style={{
          position: 'absolute',
          top: 'calc(100% + 4px)',
          left: 0,
          right: 0,
          zIndex: 100,
          background: 'var(--bg-secondary)',
          border: `1px solid ${FIGMA.borderPrimary}`,
          borderRadius: '6px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          maxHeight: '260px',
          display: 'flex',
          flexDirection: 'column',
        }}>
          <div style={{ padding: '6px', borderBottom: `1px solid ${FIGMA.borderSecondary}` }}>
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={e => handleSearchInput(e.target.value)}
              placeholder="Type to search..."
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: '4px',
                border: `1px solid ${FIGMA.borderPrimary}`,
                background: 'var(--bg-primary)',
                color: FIGMA.primary,
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
          <div className="exc-scrollbar" style={{ overflowY: 'auto', flex: 1 }}>
            {!search && (
              <button
                type="button"
                onClick={() => { onChange(''); setOpen(false) }}
                style={{
                  width: '100%', padding: '8px 10px', border: 'none',
                  background: !value ? 'rgba(167,139,250,0.1)' : 'transparent',
                  color: FIGMA.tertiary, fontSize: '13px', textAlign: 'left', cursor: 'pointer', fontStyle: 'italic',
                }}
              >
                {placeholder}
              </button>
            )}
            {searching ? (
              <div style={{ padding: '16px 10px', color: FIGMA.tertiary, fontSize: '12px', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <span style={{ width: 12, height: 12, border: '2px solid #A78BFA', borderTopColor: 'transparent', borderRadius: '50%', animation: 'exc-shimmer 0.6s linear infinite', display: 'inline-block' }} />
                Searching...
              </div>
            ) : (
              <>
                {displayItems.map(o => (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => { onChange(o.value); setSelectedLabel(o.label); setOpen(false) }}
                    style={{
                      width: '100%', padding: '8px 10px', border: 'none',
                      background: o.value === value ? 'rgba(167,139,250,0.15)' : 'transparent',
                      color: o.value === value ? '#A78BFA' : FIGMA.primary,
                      fontSize: '13px', fontWeight: o.value === value ? 600 : 400,
                      textAlign: 'left', cursor: 'pointer',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}
                  >
                    {o.label}
                  </button>
                ))}
                {displayItems.length === 0 && (
                  <div style={{ padding: '12px 10px', color: FIGMA.tertiary, fontSize: '12px', textAlign: 'center' }}>
                    No matches
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Build a DelayBucketConfig from a from/to hour range */
function makeBucketFromRange(fromHrs: number, toHrs: number | null, colorIdx: number): DelayBucketConfig {
  const color = BUCKET_COLORS[colorIdx % BUCKET_COLORS.length]
  if (toHrs === null) {
    // open-ended: "72h+"
    return { key: `${fromHrs}+`, label: `${fromHrs}+ hrs`, color, apiValue: `${fromHrs}h+` }
  }
  return { key: `${fromHrs}-${toHrs}`, label: `${fromHrs}-${toHrs} hrs`, color, apiValue: `${fromHrs}-${toHrs}h` }
}

interface DraftRow { from: string; to: string; open: boolean }

function BucketEditor({ config, onChange, onClose }: {
  config: DelayBucketConfig[]
  onChange: (cfg: DelayBucketConfig[]) => void
  onClose: () => void
}) {
  // Parse existing config into editable rows
  const [rows, setRows] = useState<DraftRow[]>(() =>
    config.map(b => {
      const api = b.apiValue
      // Parse "72h+" → from=72, open=true
      const plusMatch = api.match(/^(\d+)h?\+$/)
      if (plusMatch) return { from: plusMatch[1], to: '', open: true }
      // Parse "24-48h" → from=24, to=48
      const rangeMatch = api.match(/^(\d+)-(\d+)/)
      if (rangeMatch) return { from: rangeMatch[1], to: rangeMatch[2], open: false }
      return { from: '0', to: '6', open: false }
    })
  )

  const updateRow = (i: number, field: keyof DraftRow, value: string | boolean) => {
    setRows(prev => prev.map((r, idx) => idx === i ? { ...r, [field]: value } : r))
  }

  const addRow = () => {
    // Default: next range starts where last one ends
    const lastRow = rows[rows.length - 1]
    const nextFrom = lastRow ? (lastRow.open ? lastRow.from : lastRow.to) : '0'
    setRows(prev => [...prev, { from: nextFrom, to: String(Number(nextFrom) + 24), open: false }])
  }

  const removeRow = (i: number) => {
    if (rows.length <= 1) return
    setRows(prev => prev.filter((_, idx) => idx !== i))
  }

  const handleSave = () => {
    const buckets: DelayBucketConfig[] = []
    rows.forEach((r, i) => {
      const from = parseInt(r.from)
      if (isNaN(from) || from < 0) return
      if (r.open) {
        buckets.push(makeBucketFromRange(from, null, i))
      } else {
        const to = parseInt(r.to)
        if (isNaN(to) || to <= from) return
        buckets.push(makeBucketFromRange(from, to, i))
      }
    })
    if (buckets.length > 0) onChange(buckets)
  }

  const inputStyle: React.CSSProperties = {
    width: '52px', padding: '5px 8px', borderRadius: '4px', fontSize: '13px', fontWeight: 500,
    border: `1px solid ${FIGMA.borderPrimary}`, background: 'var(--bg-primary)', color: FIGMA.primary,
    textAlign: 'center', outline: 'none',
  }

  return (
    <div style={{
      background: 'var(--bg-secondary)', border: `1px solid ${FIGMA.borderPrimary}`, borderRadius: '8px',
      padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px',
    }}>
      <div style={{ fontSize: '13px', fontWeight: 500, color: FIGMA.secondary }}>
        Customize delay ranges (hours):
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {rows.map((row, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: BUCKET_COLORS[i % BUCKET_COLORS.length], flexShrink: 0 }} />
            <input
              type="number" min="0" value={row.from} style={inputStyle}
              onChange={e => updateRow(i, 'from', e.target.value)}
            />
            <span style={{ color: FIGMA.tertiary, fontSize: '13px' }}>to</span>
            {row.open ? (
              <span style={{ fontSize: '13px', color: '#A78BFA', fontWeight: 600, width: '52px', textAlign: 'center' }}>+</span>
            ) : (
              <input
                type="number" min="0" value={row.to} style={inputStyle}
                onChange={e => updateRow(i, 'to', e.target.value)}
              />
            )}
            <span style={{ color: FIGMA.tertiary, fontSize: '12px' }}>hrs</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', marginLeft: '4px' }}>
              <input
                type="checkbox" checked={row.open}
                onChange={e => updateRow(i, 'open', e.target.checked)}
                style={{ accentColor: '#A78BFA', width: 14, height: 14 }}
              />
              <span style={{ fontSize: '11px', color: FIGMA.tertiary }}>open</span>
            </label>
            <button type="button" onClick={() => removeRow(i)} disabled={rows.length <= 1} style={{
              marginLeft: 'auto', width: 22, height: 22, borderRadius: '4px', border: 'none',
              background: rows.length <= 1 ? 'transparent' : 'rgba(239,68,68,0.15)', color: rows.length <= 1 ? FIGMA.borderPrimary : '#EF4444',
              cursor: rows.length <= 1 ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px',
            }}>×</button>
          </div>
        ))}
      </div>
      {rows.length < 6 && (
        <button type="button" onClick={addRow} style={{
          padding: '5px 0', borderRadius: '6px', border: `1px dashed ${FIGMA.borderPrimary}`,
          background: 'transparent', color: FIGMA.tertiary, fontSize: '12px', cursor: 'pointer',
        }}>+ Add range</button>
      )}
      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '2px' }}>
        <button type="button" onClick={onClose} style={{
          padding: '6px 14px', borderRadius: '6px', border: `1px solid ${FIGMA.borderPrimary}`,
          background: 'transparent', color: FIGMA.tertiary, fontSize: '12px', cursor: 'pointer',
        }}>Cancel</button>
        <button type="button" onClick={handleSave} style={{
          padding: '6px 14px', borderRadius: '6px', border: 'none',
          background: '#A78BFA', color: '#000', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
        }}>Apply</button>
      </div>
    </div>
  )
}

export default function ExceptionSummaryPanel({
  severitySummary,
  categorySummary,
  trends,
  isLoading,
  activeSeverityFilter,
  activeCategoryFilter,
  activeDelayBucket = null,
  activeStatusTab = 'All',
  onSeverityFilter,
  onCategoryFilter,
  onDelayBucketFilter,
  onStatusTabFilter,
  lastMileRadiusKm = 100,
  onLastMileRadiusChange,
  lastMileCount,
  branchFilterOptions = [],
  transporterFilterOptions = [],
  selectedBranchFilter = '',
  selectedTransporterFilter = '',
  onBranchFilterChange,
  onTransporterFilterChange,
  isDropdownFiltering = false,
  leftPanelView = 'exceptions',
  onLeftPanelViewChange,
  exceptions = [],
  exceptionsForSlice = [],
  liveLiteJourneyCount = null,
  totalDelayed: realTotalDelayed,
  delayBuckets: realDelayBuckets,
  delayBucketConfig,
  onBucketConfigChange,
  isDelayFiltering = false,
  allVehicles = [],
  transporterBreakdown: realTransporterBreakdown,
  branchBreakdown: realBranchBreakdown,
  consigneeBreakdown: realConsigneeBreakdown,
  routeBreakdown: realRouteBreakdown,
  isGroupLogin = true,
}: ExceptionSummaryPanelProps) {
  // Build available slice tabs based on login type (hide Branches for branch login)
  const sliceTabs = useMemo(() =>
    isGroupLogin ? ALL_SLICE_TABS : ALL_SLICE_TABS.filter(t => t !== 'Branches'),
  [isGroupLogin])
  const [sliceTab, setSliceTab] = useState<SliceTab>('Transporters')
  const [sliceOn, setSliceOn] = useState(false)
  const [showBucketEditor, setShowBucketEditor] = useState(false)
  const statusTab = activeStatusTab

  const total = useMemo(
    () =>
      severitySummary
        ? severitySummary.critical + severitySummary.high + severitySummary.medium + severitySummary.low
        : exceptions.length || 0,
    [severitySummary, exceptions.length]
  )

  /** Journeys at risk = sum of all exception category counts (transit delay is already included as reporting_delays) */
  const journeysAtRiskTotal = useMemo(
    () => categorySummary.reduce((sum, c) => sum + c.count, 0),
    [categorySummary]
  )

  /** First card: in "All Vehicles" = live-lite count (Active journeys); in "Exceptions" = sum of exception counts (Journeys at risk) */
  const firstCardValue = leftPanelView === 'vehicles'
    ? (liveLiteJourneyCount ?? 0)
    : (journeysAtRiskTotal > 0 ? journeysAtRiskTotal : total)
  const firstCardLabel = leftPanelView === 'vehicles' ? 'Active journeys' : 'Journeys at risk'

  /** Parse bucket apiValue (e.g. '24-48h', '72h+') into minute thresholds */
  const bucketThresholds = useMemo(() => {
    const cfg = delayBucketConfig ?? [
      { key: '0-6', label: '0-6 hrs', color: '#F59E0B', apiValue: '0-6h' },
      { key: '6-12', label: '6-12 hrs', color: '#FF6B00', apiValue: '6-12h' },
      { key: '12+', label: '12+ hrs', color: '#EF4444', apiValue: '12h+' },
    ]
    return cfg.map(b => {
      const v = b.apiValue
      const plusMatch = v.match(/^(\d+)h?\+$/)
      if (plusMatch) return { key: b.key, min: parseInt(plusMatch[1]) * 60, max: Infinity }
      const rangeMatch = v.match(/^(\d+)-(\d+)/)
      if (rangeMatch) return { key: b.key, min: parseInt(rangeMatch[1]) * 60, max: parseInt(rangeMatch[2]) * 60 }
      return { key: b.key, min: 0, max: Infinity }
    })
  }, [delayBucketConfig])

  /** Build a key→count map for delay buckets from vehicle delayMinutes (client-side) */
  const delayedBuckets = useMemo(() => {
    const counts: Record<string, number> = {}
    bucketThresholds.forEach(t => { counts[t.key] = 0 })

    // Primary: count from allVehicles using delayMinutes (enriched from search API)
    // Only use client-side counting if at least SOME vehicles have delay data
    const vehiclesWithDelay = allVehicles.filter(v => v.delayMinutes != null && v.delayMinutes > 0)
    if (vehiclesWithDelay.length > 0) {
      vehiclesWithDelay.forEach(v => {
        const d = v.delayMinutes!
        for (const t of bucketThresholds) {
          if (d >= t.min && d < t.max) { counts[t.key]++; break }
        }
      })
      return counts
    }

    // Fallback: use API delay buckets for default ranges if available
    if (realDelayBuckets) {
      const cfg = delayBucketConfig ?? []
      const apiKeyMap: Record<string, string> = {}
      cfg.forEach(b => { apiKeyMap[b.apiValue] = b.key })
      for (const [apiKey, count] of Object.entries(realDelayBuckets)) {
        const key = apiKeyMap[apiKey]
        if (key) counts[key] = count
      }
    }
    return counts
  }, [allVehicles, bucketThresholds, realDelayBuckets, delayBucketConfig])

  const doughnutChartData = useMemo(() => ({
    labels: categorySummary.map((c) => CATEGORY_DISPLAY_LABEL[c.category]),
    datasets: [
      {
        data: categorySummary.map((c) => c.count),
        backgroundColor: categorySummary.map((c) => CATEGORY_COLORS[c.category] ?? FIGMA.secondary),
        borderColor: FIGMA.bgSecondary,
        borderWidth: 2,
        hoverOffset: 4,
      },
    ],
  }), [categorySummary])

  const doughnutOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: true,
    cutout: '65%',
    plugins: {
      legend: { display: false },
      tooltip: { enabled: true },
    },
    onClick: (_event: unknown, elements: { index: number }[]) => {
      if (elements.length > 0 && categorySummary[elements[0].index]) {
        const cat = categorySummary[elements[0].index].category
        onCategoryFilter(activeCategoryFilter === cat ? null : cat)
      }
    },
  }), [categorySummary, activeCategoryFilter, onCategoryFilter])

  const sliceListItems = useMemo(() => {
    const dim = SLICE_DIMENSION[sliceTab]

    // Prefer real API breakdown data when available
    const realData = dim === 'branch' ? realBranchBreakdown
      : dim === 'transporter' ? realTransporterBreakdown
      : dim === 'route' ? realRouteBreakdown
      : realConsigneeBreakdown
    if (realData && realData.length > 0) {
      const top = realData.slice(0, 6)
      const max = Math.max(...top.map(d => d.count), 1)
      return top.map(d => ({ name: d.name, count: d.count, fillPercent: Math.round((d.count / max) * 100), dimensionValue: d.name, fteid: d.fteid }))
    }

    // Fallback: client-side aggregation from mock exceptions
    const list = exceptionsForSlice
    if (list.length === 0) return MOCK_BRANCHES.map(b => ({ name: b.name, count: b.count, fillPercent: b.fillPercent, dimensionValue: b.name }))
    const map = new Map<string, number>()
    list.forEach((e) => {
      let key: string
      if (dim === 'branch') key = e.originName || e.location || 'Unknown'
      else if (dim === 'transporter') key = e.transporterName || 'Others'
      else if (dim === 'route') key = `${e.originName || '?'} → ${e.destinationName || '?'}`
      else key = e.destinationName || 'Unknown'
      map.set(key, (map.get(key) || 0) + 1)
    })
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6)
    const max = Math.max(...entries.map(([, c]) => c), 1)
    return entries.map(([name, count]) => ({ name, count, fillPercent: Math.round((count / max) * 100), dimensionValue: name }))
  }, [exceptionsForSlice, sliceTab, realBranchBreakdown, realTransporterBreakdown, realConsigneeBreakdown, realRouteBreakdown])

  if (isLoading) {
    return (
      <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            style={{
              height: i <= 2 ? '48px' : '18px',
              borderRadius: '8px',
              background:
                'linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.03) 75%)',
              backgroundSize: '200% 100%',
              animation: `exc-shimmer 1.8s ease-in-out ${i * 0.1}s infinite`,
            }}
          />
        ))}
      </div>
    )
  }

  return (
    <div
      className="exc-scrollbar"
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        overflowX: 'hidden',
        overflowY: 'auto',
        padding: '20px',
        gap: '20px',
      }}
    >
      {/* Big number: vehicles count (All Vehicles) or exception total (Exceptions) */}
      <div
        style={{
          background: FIGMA.bgSecondary,
          padding: '12px',
          borderRadius: '4px',
          flexShrink: 0,
        }}
      >
        <div style={{ fontSize: '44px', fontWeight: 500, color: FIGMA.primary, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>
          {firstCardValue}
        </div>
        <div style={{ fontSize: '14px', fontWeight: 500, color: FIGMA.tertiary }}>{firstCardLabel}</div>
      </div>

      {/* Exceptions-only: Delay status + Exception types (doughnut + list) + SLICE */}
      {leftPanelView === 'exceptions' && (
        <>
          {/* Delay status row */}
          <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
            <div
              style={{
                background: FIGMA.bgSecondary,
                padding: '8px 12px',
                borderRadius: '4px',
                minWidth: '96px',
              }}
            >
              <div style={{ fontSize: '44px', fontWeight: 500, color: FIGMA.primary, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>
                {realTotalDelayed != null ? realTotalDelayed : (delayedBuckets['0-6'] + delayedBuckets['6-12'] + delayedBuckets['12+'])}
              </div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: FIGMA.tertiary }}>Delayed journeys</div>
            </div>
            <div
              style={{
                flex: 1,
                background: FIGMA.bgSecondary,
                padding: '8px',
                borderRadius: '4px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '14px', fontWeight: 500, color: FIGMA.tertiary }}>Delayed by</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {isDelayFiltering && (
                    <span style={{ width: 14, height: 14, border: '2px solid #A78BFA', borderTopColor: 'transparent', borderRadius: '50%', animation: 'exc-shimmer 0.6s linear infinite', display: 'inline-block' }} />
                  )}
                  <button
                    type="button"
                    onClick={() => setShowBucketEditor(v => !v)}
                    title="Customize delay buckets"
                    style={{
                      width: 24, height: 24, borderRadius: '4px', border: 'none',
                      background: showBucketEditor ? 'rgba(167,139,250,0.2)' : 'transparent',
                      color: FIGMA.tertiary, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
                    </svg>
                  </button>
                </div>
              </div>
              {/* Bucket editor inline */}
              {showBucketEditor && (
                <BucketEditor
                  config={delayBucketConfig ?? [
                    { key: '0-6', label: '0-6 hrs', color: '#F59E0B', apiValue: '0-6h' },
                    { key: '6-12', label: '6-12 hrs', color: '#FF6B00', apiValue: '6-12h' },
                    { key: '12+', label: '12+ hrs', color: '#EF4444', apiValue: '12h+' },
                  ]}
                  onChange={(cfg) => { onBucketConfigChange?.(cfg); setShowBucketEditor(false) }}
                  onClose={() => setShowBucketEditor(false)}
                />
              )}
              <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
                {(delayBucketConfig ?? [
                  { key: '0-6', label: '0-6 hrs', color: '#F59E0B', apiValue: '0-6h' },
                  { key: '6-12', label: '6-12 hrs', color: '#FF6B00', apiValue: '6-12h' },
                  { key: '12+', label: '12+ hrs', color: '#EF4444', apiValue: '12h+' },
                ]).map(({ key, label, color }) => {
                  const isActive = activeDelayBucket === key
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onDelayBucketFilter?.(isActive ? null : key)}
                      style={{
                        flex: 1,
                        border: `1px solid ${isActive ? color : FIGMA.borderSecondary}`,
                        borderRadius: '4px',
                        padding: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        justifyContent: 'center',
                        background: isActive ? 'rgba(255,255,255,0.06)' : 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                        opacity: isDelayFiltering ? 0.6 : 1,
                        transition: 'opacity 0.2s',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
                        <span style={{ fontSize: '13px', color: FIGMA.secondary, fontWeight: 400 }}>{label}</span>
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: 600, color: FIGMA.primary, fontVariantNumeric: 'tabular-nums' }}>
                        {String(delayedBuckets[key] ?? 0).padStart(2, '0')}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Exception types: doughnut + list (Figma KPI 3B) */}
          <div
            style={{
              border: `1px solid ${FIGMA.borderPrimary}`,
              borderRadius: '8px',
              padding: '12px',
              boxShadow: '0px 6px 12px 0px rgba(0,0,0,0.1)',
              display: 'flex',
              gap: '16px',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <div style={{ width: '180px', height: '180px', flexShrink: 0 }}>
              <Doughnut
                data={doughnutChartData}
                options={doughnutOptions}
              />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
              {categorySummary.map((cat) => {
                const isActive = activeCategoryFilter === cat.category
                const color = CATEGORY_COLORS[cat.category] || FIGMA.secondary
                return (
                  <button
                    key={cat.category}
                    type="button"
                    onClick={() => onCategoryFilter(isActive ? null : cat.category)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      borderRadius: '4px',
                      border: `1px solid ${FIGMA.borderSecondary}`,
                      background: isActive ? 'rgba(255,255,255,0.06)' : 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
                    <span style={{ fontSize: '16px', fontWeight: 600, color: FIGMA.secondary, fontVariantNumeric: 'tabular-nums' }}>
                      {String(cat.count).padStart(2, '0')}
                    </span>
                    <span style={{ fontSize: '14px', fontWeight: 500, color: FIGMA.tertiary }}>{CATEGORY_DISPLAY_LABEL[cat.category]}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Slice dimension tabs */}
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', flexShrink: 0 }}>
            {sliceTabs.map((tab) => {
              const isActive = sliceTab === tab
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSliceTab(tab)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: `1px solid ${FIGMA.tertiary}`,
                    background: isActive ? FIGMA.borderSecondary : 'transparent',
                    color: FIGMA.primary,
                    fontSize: '14px',
                    fontWeight: isActive ? 600 : 400,
                    cursor: 'pointer',
                  }}
                >
                  {tab}
                </button>
              )
            })}
          </div>

          {/* Stacked milestone bars */}
          <VehicleSliceBars allVehicles={allVehicles} sliceTab={sliceTab} />
        </>
      )}

      {/* All Vehicles view: pie chart + slice tabs + bar charts */}
      {leftPanelView === 'vehicles' && (
        <>
          {/* Status distribution doughnut */}
          <VehicleStatusChart allVehicles={allVehicles} activeStatusTab={statusTab} />

          {/* Slice dimension tabs */}
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', flexShrink: 0 }}>
            {sliceTabs.map((tab) => {
              const isActive = sliceTab === tab
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSliceTab(tab)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: `1px solid ${FIGMA.tertiary}`,
                    background: isActive ? FIGMA.borderSecondary : 'transparent',
                    color: FIGMA.primary,
                    fontSize: '14px',
                    fontWeight: isActive ? 600 : 400,
                    cursor: 'pointer',
                  }}
                >
                  {tab}
                </button>
              )
            })}
          </div>

          {/* Slice stacked-bar list */}
          <VehicleSliceBars allVehicles={allVehicles} sliceTab={sliceTab} />
        </>
      )}
    </div>
  )
}
