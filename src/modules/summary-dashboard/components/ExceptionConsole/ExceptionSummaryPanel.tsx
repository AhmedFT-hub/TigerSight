import { useMemo, useState } from 'react'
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
ChartJS.register(ArcElement)

export type LeftPanelView = 'exceptions' | 'vehicles'

// Figma Control Tower tokens for exceptions panel
const FIGMA = {
  bgPrimary: '#000000',
  bgSecondary: '#1a1a1a',
  borderPrimary: '#404040',
  borderSecondary: '#202020',
  primary: '#f0f0f0',
  secondary: '#d0d0d0',
  tertiary: '#a0a0a0',
}

interface ExceptionSummaryPanelProps {
  severitySummary: SeveritySummary | null
  categorySummary: CategorySummary[]
  trends: TrendItem[]
  isLoading: boolean
  activeSeverityFilter: Severity | null
  activeCategoryFilter: ExceptionCategory | null
  activeDelayBucket?: '0-6' | '6-12' | '12+' | null
  activeDimensionFilter?: { type: 'branch' | 'transporter' | 'route'; value: string } | null
  activeStatusTab?: string
  onSeverityFilter: (severity: Severity | null) => void
  onCategoryFilter: (category: ExceptionCategory | null) => void
  onDelayBucketFilter?: (bucket: '0-6' | '6-12' | '12+' | null) => void
  onDimensionFilter?: (filter: { type: 'branch' | 'transporter' | 'route'; value: string } | null) => void
  onStatusTabFilter?: (tab: string) => void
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

const STATUS_TABS = ['All', 'En route to loading', 'At Plant', 'In-Transit', 'At Destination'] as const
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

export default function ExceptionSummaryPanel({
  severitySummary,
  categorySummary,
  trends,
  isLoading,
  activeSeverityFilter,
  activeCategoryFilter,
  activeDelayBucket = null,
  activeDimensionFilter = null,
  activeStatusTab = 'All',
  onSeverityFilter,
  onCategoryFilter,
  onDelayBucketFilter,
  onDimensionFilter,
  onStatusTabFilter,
  leftPanelView = 'exceptions',
  onLeftPanelViewChange,
  exceptions = [],
  exceptionsForSlice = [],
  liveLiteJourneyCount = null,
  totalDelayed: realTotalDelayed,
  delayBuckets: realDelayBuckets,
  transporterBreakdown: realTransporterBreakdown,
  branchBreakdown: realBranchBreakdown,
  routeBreakdown: realRouteBreakdown,
}: ExceptionSummaryPanelProps) {
  const [sliceTab, setSliceTab] = useState<(typeof SLICE_TABS)[number]>('Branches')
  const [sliceOn, setSliceOn] = useState(false)
  const statusTab = activeStatusTab

  const total = useMemo(
    () =>
      severitySummary
        ? severitySummary.critical + severitySummary.high + severitySummary.medium + severitySummary.low
        : exceptions.length || 0,
    [severitySummary, exceptions.length]
  )

  /** Journeys at risk = sum of all exception category counts + delayed count */
  const journeysAtRiskTotal = useMemo(
    () => categorySummary.reduce((sum, c) => sum + c.count, 0) + (realTotalDelayed ?? 0),
    [categorySummary, realTotalDelayed]
  )

  /** First card: in "All Vehicles" = live-lite count (Active journeys); in "Exceptions" = sum of exception counts (Journeys at risk) */
  const firstCardValue = leftPanelView === 'vehicles'
    ? (liveLiteJourneyCount ?? 0)
    : (journeysAtRiskTotal > 0 ? journeysAtRiskTotal : total)
  const firstCardLabel = leftPanelView === 'vehicles' ? 'Active journeys' : 'Journeys at risk'

  const delayedBuckets = useMemo(() => {
    // Prefer real API delay buckets when available
    // All buckets are delay breakdowns by duration (0-6h, 6-12h, 12h+)
    if (realDelayBuckets && (realDelayBuckets['0-6h'] > 0 || realDelayBuckets['6-12h'] > 0 || realDelayBuckets['12h+'] > 0)) {
      return { '0-6': realDelayBuckets['0-6h'], '6-12': realDelayBuckets['6-12h'], '12+': realDelayBuckets['12h+'] }
    }
    if (exceptions.length === 0) {
      const delayed = total > 0 ? Math.floor(total * 0.3) : 0
      const half = Math.floor(delayed * 0.5)
      return { '0-6': half, '6-12': Math.floor(delayed * 0.3), '12+': delayed - half - Math.floor(delayed * 0.3) }
    }
    const m360 = 360
    const m720 = 720
    let a = 0,
      b = 0,
      c = 0
    exceptions.forEach((e) => {
      const d = e.durationMins ?? 0
      if (d < m360) a++
      else if (d < m720) b++
      else c++
    })
    return { '0-6': a, '6-12': b, '12+': c }
  }, [exceptions, total, realDelayBuckets])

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
      return top.map(d => ({ name: d.name, count: d.count, fillPercent: Math.round((d.count / max) * 100), dimensionValue: d.name }))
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

      {/* Status tabs: All, En route to loading, At Plant, In-Transit, At Destination */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', flexShrink: 0 }}>
        {STATUS_TABS.map((tab) => {
          const isActive = statusTab === tab
          return (
            <button
              key={tab}
              type="button"
              onClick={() => onStatusTabFilter?.(tab)}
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
              <div style={{ fontSize: '14px', fontWeight: 500, color: FIGMA.tertiary }}>Delayed by</div>
              <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
                {[
                  { key: '0-6' as const, label: '0-6 hrs', color: '#F59E0B' },
                  { key: '6-12' as const, label: '6-12 hrs', color: '#FF6B00' },
                  { key: '12+' as const, label: '12+ hrs', color: '#EF4444' },
                ].map(({ key, label, color }) => {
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
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
                        <span style={{ fontSize: '13px', color: FIGMA.secondary, fontWeight: 400 }}>{label}</span>
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: 600, color: FIGMA.primary, fontVariantNumeric: 'tabular-nums' }}>
                        {String(delayedBuckets[key]).padStart(2, '0')}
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
              {sliceListItems.map((b) => {
                const dimType = SLICE_DIMENSION[sliceTab]
                const isActive = activeDimensionFilter?.type === dimType && activeDimensionFilter?.value === b.dimensionValue
                return (
                  <button
                    key={b.dimensionValue}
                    type="button"
                    onClick={() => onDimensionFilter?.(isActive ? null : { type: dimType, value: b.dimensionValue })}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                      borderRadius: '4px',
                      borderLeft: isActive ? `3px solid ${FIGMA.primary}` : '3px solid transparent',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '16px' }}>
                      <span style={{ color: FIGMA.primary, fontWeight: 400 }}>{b.name}</span>
                      <span style={{ color: FIGMA.secondary, fontWeight: 600 }}>{b.count}</span>
                    </div>
                    <div
                      style={{
                        height: '16px',
                        borderRadius: '4px',
                        overflow: 'hidden',
                        background: FIGMA.borderSecondary,
                      }}
                    >
                      <div
                        style={{
                          width: `${b.fillPercent}%`,
                          height: '100%',
                          background: b.fillPercent > 70 ? '#FF3533' : '#1890FF',
                          borderRadius: '4px',
                        }}
                      />
                    </div>
                  </button>
                )
              })}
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
              {sliceListItems.map((b) => {
                const dimType = SLICE_DIMENSION[sliceTab]
                const isActive = activeDimensionFilter?.type === dimType && activeDimensionFilter?.value === b.dimensionValue
                return (
                  <button
                    key={b.dimensionValue}
                    type="button"
                    onClick={() => onDimensionFilter?.(isActive ? null : { type: dimType, value: b.dimensionValue })}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                      borderRadius: '4px',
                      borderLeft: isActive ? `3px solid ${FIGMA.primary}` : '3px solid transparent',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '16px' }}>
                      <span style={{ color: FIGMA.primary, fontWeight: 400 }}>{b.name}</span>
                      <span style={{ color: FIGMA.secondary, fontWeight: 600 }}>{b.count}</span>
                    </div>
                    <div style={{ height: '16px', borderRadius: '4px', overflow: 'hidden', background: FIGMA.borderSecondary }}>
                      <div
                        style={{
                          width: `${b.fillPercent}%`,
                          height: '100%',
                          background: b.fillPercent > 70 ? '#FF3533' : '#1890FF',
                          borderRadius: '4px',
                        }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
