import { useMemo, useState, useRef, useEffect } from 'react'
import { Chart as ChartJS, ArcElement } from 'chart.js'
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
ChartJS.register(ArcElement)

export type LeftPanelView = 'exceptions' | 'vehicles'

// Theme-aware tokens for exceptions panel (resolved via CSS variables)
const FIGMA = {
  bgPrimary: 'var(--background)',
  bgSecondary: 'var(--border)',
  borderPrimary: 'var(--border)',
  borderSecondary: 'var(--input)',
  primary: 'var(--foreground)',
  secondary: 'var(--muted-foreground)',
  tertiary: 'var(--muted-foreground)',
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
  routeBreakdown?: DimensionCount[] | null
}

const STATUS_TABS = ['All', 'En route to loading', 'At Plant', 'In-Transit', 'At Destination', 'Last Mile'] as const
const SLICE_TABS = ['Branches', 'Transporters', 'Routes'] as const
const SLICE_DIMENSION: Record<(typeof SLICE_TABS)[number], 'branch' | 'transporter' | 'route'> = {
  Branches: 'branch',
  Transporters: 'transporter',
  Routes: 'route',
}
// Fallback when no exception data (Figma sample)
const MOCK_BRANCHES = [
  { name: 'Gachibowli Station', count: 12, fillPercent: 100 },
  { name: 'Kondapur Circle', count: 12, fillPercent: 85 },
  { name: 'Hitech City', count: 12, fillPercent: 72 },
  { name: 'Madhapur', count: 12, fillPercent: 58 },
  { name: 'Jubilee Hills Checkpost', count: 12, fillPercent: 42 },
  { name: 'Banjara Hills', count: 12, fillPercent: 38 },
]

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
          background: '#111',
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
                background: '#0a0a0a',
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
    border: `1px solid ${FIGMA.borderPrimary}`, background: '#0a0a0a', color: FIGMA.primary,
    textAlign: 'center', outline: 'none',
  }

  return (
    <div style={{
      background: '#111', border: `1px solid ${FIGMA.borderPrimary}`, borderRadius: '8px',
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
  routeBreakdown: realRouteBreakdown,
}: ExceptionSummaryPanelProps) {
  const [sliceTab, setSliceTab] = useState<(typeof SLICE_TABS)[number]>('Branches')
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
      : realRouteBreakdown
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
      else key = `${e.originName || 'Unknown'} → ${e.destinationName || 'Unknown'}`
      map.set(key, (map.get(key) || 0) + 1)
    })
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6)
    const max = Math.max(...entries.map(([, c]) => c), 1)
    return entries.map(([name, count]) => ({ name, count, fillPercent: Math.round((count / max) * 100), dimensionValue: name }))
  }, [exceptionsForSlice, sliceTab, realBranchBreakdown, realTransporterBreakdown, realRouteBreakdown])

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
      {/* Segmented: All Vehicles | Exceptions */}
      <div
        style={{
          display: 'flex',
          gap: '4px',
          padding: '8px',
          borderRadius: '8px',
          background: FIGMA.bgSecondary,
        }}
      >
        {(['vehicles', 'exceptions'] as const).map((view) => {
          const isActive = leftPanelView === view
          const label = view === 'vehicles' ? 'All Vehicles' : 'Exceptions'
          return (
            <button
              key={view}
              type="button"
              onClick={() => onLeftPanelViewChange?.(view)}
              style={{
                flex: 1,
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                padding: '8px 12px',
                borderRadius: '4px',
                border: 'none',
                background: isActive ? FIGMA.bgPrimary : 'transparent',
                color: isActive ? FIGMA.primary : FIGMA.secondary,
                fontSize: '14px',
                fontWeight: 500,
                cursor: 'pointer',
                boxShadow: isActive ? '0px 4px 4px 0px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              {label}
            </button>
          )
        })}
      </div>

      {/* Status tabs */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', flexShrink: 0, alignItems: 'center' }}>
        {STATUS_TABS.map((tab) => {
          const isActive = statusTab === tab
          const isLastMile = tab === 'Last Mile'
          return (
            <button
              key={tab}
              type="button"
              onClick={() => onStatusTabFilter?.(tab)}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: `1px solid ${isLastMile && isActive ? '#F59E0B' : FIGMA.tertiary}`,
                background: isActive ? (isLastMile ? 'rgba(245,158,11,0.12)' : FIGMA.borderSecondary) : 'transparent',
                color: isLastMile && isActive ? '#F59E0B' : FIGMA.primary,
                fontSize: '16px',
                fontWeight: isActive ? 600 : 400,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {tab}
              {isLastMile && lastMileCount != null && (
                <span style={{ fontSize: 12, fontWeight: 700, background: isActive ? '#F59E0B' : FIGMA.tertiary, color: isActive ? '#000' : FIGMA.primary, borderRadius: 10, padding: '1px 7px', minWidth: 20, textAlign: 'center' }}>{lastMileCount}</span>
              )}
            </button>
          )
        })}
        {/* Last Mile radius config — visible when Last Mile tab is active */}
        {statusTab === 'Last Mile' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 4, padding: '4px 12px', borderRadius: 8, border: `1px solid ${FIGMA.tertiary}`, background: 'rgba(245,158,11,0.06)' }}>
            <span style={{ fontSize: 13, color: FIGMA.tertiary, whiteSpace: 'nowrap' }}>Radius:</span>
            <input
              type="number"
              min={10}
              max={500}
              step={10}
              value={lastMileRadiusKm}
              onChange={e => onLastMileRadiusChange?.(Math.max(10, Math.min(500, Number(e.target.value) || 100)))}
              style={{ width: 52, padding: '4px 6px', borderRadius: 6, border: `1px solid ${FIGMA.tertiary}`, background: 'transparent', color: FIGMA.primary, fontSize: 14, fontWeight: 600, textAlign: 'center' }}
            />
            <span style={{ fontSize: 13, color: FIGMA.tertiary }}>km</span>
          </div>
        )}
      </div>

      {/* Dropdown filters: Branch, Transporter */}
      <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
        <SearchableDropdown
          options={branchFilterOptions}
          value={selectedBranchFilter}
          onChange={v => onBranchFilterChange?.(v)}
          placeholder="All Branches"
          isLoading={isDropdownFiltering && !!selectedBranchFilter}
          onSearch={q => fetchBranchChildren(q)}
        />
        <SearchableDropdown
          options={transporterFilterOptions}
          value={selectedTransporterFilter}
          onChange={v => onTransporterFilterChange?.(v)}
          placeholder="All Transporters"
          isLoading={isDropdownFiltering && !!selectedTransporterFilter}
        />
      </div>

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

          {/* SLICE row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
            <span style={{ fontSize: '16px', fontWeight: 600, color: FIGMA.tertiary }}>SLICE</span>
            <button
              type="button"
              role="switch"
              aria-checked={sliceOn}
              onClick={() => setSliceOn((o) => !o)}
              style={{
                width: '45px',
                height: '24px',
                borderRadius: '100px',
                background: sliceOn ? FIGMA.primary : FIGMA.borderPrimary,
                border: 'none',
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: sliceOn ? 'calc(100% - 20px)' : '2px',
                  transform: 'translateY(-50%)',
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  background: sliceOn ? FIGMA.bgPrimary : FIGMA.primary,
                  transition: 'left 0.2s ease',
                }}
              />
            </button>
          </div>

          {/* Branches / Transporters / Routes tabs + list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
              <div style={{ display: 'flex', gap: '4px' }}>
                {SLICE_TABS.map((tab) => {
                  const isActive = sliceTab === tab
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setSliceTab(tab)}
                      style={{
                        padding: '8px 16px',
                        borderRadius: '8px',
                        border: `1px solid ${FIGMA.tertiary}`,
                        background: isActive ? FIGMA.borderSecondary : 'transparent',
                        color: FIGMA.primary,
                        fontSize: '16px',
                        fontWeight: isActive ? 600 : 400,
                        cursor: 'pointer',
                      }}
                    >
                      {tab}
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '100px',
                  background: FIGMA.primary,
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: FIGMA.bgPrimary,
                }}
                aria-label="More"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {sliceListItems.map((b) => (
                <div
                  key={b.dimensionValue}
                  style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '16px' }}>
                    <span style={{ color: FIGMA.primary, fontWeight: 400 }}>{b.name}</span>
                    <span style={{ color: FIGMA.secondary, fontWeight: 600 }}>{b.count}</span>
                  </div>
                  <div style={{ height: '16px', borderRadius: '4px', overflow: 'hidden', background: FIGMA.borderSecondary }}>
                    <div style={{ width: `${b.fillPercent}%`, height: '100%', background: b.fillPercent > 70 ? '#FF3533' : '#1890FF', borderRadius: '4px' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* All Vehicles view: only SLICE + Branches list (simplified) */}
      {leftPanelView === 'vehicles' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
            <span style={{ fontSize: '16px', fontWeight: 600, color: FIGMA.tertiary }}>SLICE</span>
            <button
              type="button"
              role="switch"
              aria-checked={sliceOn}
              onClick={() => setSliceOn((o) => !o)}
              style={{
                width: '45px',
                height: '24px',
                borderRadius: '100px',
                background: sliceOn ? FIGMA.primary : FIGMA.borderPrimary,
                border: 'none',
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: sliceOn ? 'calc(100% - 20px)' : '2px',
                  transform: 'translateY(-50%)',
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  background: sliceOn ? FIGMA.bgPrimary : FIGMA.primary,
                  transition: 'left 0.2s ease',
                }}
              />
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', flexShrink: 0 }}>
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', flexShrink: 0 }}>
              {SLICE_TABS.map((tab) => {
                const isActive = sliceTab === tab
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSliceTab(tab)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      border: `1px solid ${FIGMA.tertiary}`,
                      background: isActive ? FIGMA.borderSecondary : 'transparent',
                      color: FIGMA.primary,
                      fontSize: '16px',
                      fontWeight: isActive ? 600 : 400,
                      cursor: 'pointer',
                    }}
                  >
                    {tab}
                  </button>
                )
              })}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {sliceListItems.map((b) => (
                <div
                  key={b.dimensionValue}
                  style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '16px' }}>
                    <span style={{ color: FIGMA.primary, fontWeight: 400 }}>{b.name}</span>
                    <span style={{ color: FIGMA.secondary, fontWeight: 600 }}>{b.count}</span>
                  </div>
                  <div style={{ height: '16px', borderRadius: '4px', overflow: 'hidden', background: FIGMA.borderSecondary }}>
                    <div style={{ width: `${b.fillPercent}%`, height: '100%', background: b.fillPercent > 70 ? '#FF3533' : '#1890FF', borderRadius: '4px' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
