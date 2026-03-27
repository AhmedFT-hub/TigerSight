import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Badge,
  Button,
  Card,
  Icon,
  Loader,
  Typography,
} from 'ft-design-system'
import { fetchLiveVehicleLocations, type LiveVehicleLocation } from '../data/liveVehicleService'
import { isDelayedJourney } from './ExceptionConsole/delayMode'
import { useChromeMode } from './shared/chromeMode'

type TripMode = 'ftl' | 'ptl'
type DelayedView = 'alerts' | 'transporter' | 'timeline'
type DelayBucketKey = '0-6h' | '6-12h' | '12h+'

const VIEW_OPTIONS = [
  { id: 'vehicles', label: 'Live view' },
  { id: 'exceptions', label: 'Exceptions' },
  { id: 'network', label: 'Network' },
  { id: 'summary', label: 'Summary Dashboard' },
] as const

interface SummaryOverviewDashboardProps {
  onOpenFilter?: () => void
}

interface DelayBuckets {
  '0-6h': number
  '6-12h': number
  '12h+': number
}

interface AlertInsight {
  key: string
  label: string
  count: number
  buckets: DelayBuckets
  color: string
}

interface TransporterInsight {
  name: string
  count: number
  longStoppage: number
  transitDelay: number
  routeDeviation: number
}

function SummaryViewSwitcher() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { chromeMode } = useChromeMode()

  useEffect(() => {
    if (!open) return
    const handleMouseDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [open])

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--spacing-x2)',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          color: 'var(--color-primary)',
          fontSize: 'var(--font-size-lg-rem)',
          fontWeight: 600,
          fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
        }}
      >
        Summary Dashboard
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open ? (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            marginTop: 'var(--spacing-x1)',
            minWidth: 220,
            background: chromeMode === 'glass'
              ? 'color-mix(in srgb, var(--glass-bg-liquid, var(--bg-primary)) 82%, transparent)'
              : 'var(--bg-primary)',
            backdropFilter: chromeMode === 'glass' ? 'blur(var(--glass-blur-liquid, 20px)) saturate(var(--glass-saturate-liquid, 1.8))' : undefined,
            WebkitBackdropFilter: chromeMode === 'glass' ? 'blur(var(--glass-blur-liquid, 20px)) saturate(var(--glass-saturate-liquid, 1.8))' : undefined,
            border: chromeMode === 'glass'
              ? '1px solid color-mix(in srgb, var(--glass-border-soft, var(--border-primary)) 78%, transparent)'
              : '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-md)',
            boxShadow: chromeMode === 'glass'
              ? '0 12px 32px color-mix(in srgb, black 18%, transparent), inset 0 1px 0 color-mix(in srgb, white 12%, transparent)'
              : '0 8px 24px rgba(0,0,0,0.15)',
            zIndex: 100,
            overflow: 'hidden',
          }}
        >
          {VIEW_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                if (option.id === 'vehicles') navigate('/summarydashboard/execute/liveview')
                else if (option.id === 'exceptions') navigate('/summarydashboard/execute/exceptions')
                else if (option.id === 'network') navigate('/summarydashboard/execute/network')
                else if (option.id === 'summary') navigate('/summarydashboard/execute/summary')
                setOpen(false)
              }}
              style={{
                width: '100%',
                padding: 'var(--spacing-x2) var(--spacing-x4)',
                border: 'none',
                background: option.id === 'summary' ? 'var(--bg-secondary)' : 'transparent',
                color: 'var(--color-primary)',
                fontSize: 'var(--font-size-sm-rem)',
                fontWeight: option.id === 'summary' ? 600 : 400,
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              {option.label}
              {option.id === 'summary' ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** Layout tokens aligned with Control Tower Figma (node 5406:9898). */
const WR = {
  radius: 32,
  pad: 32,
  sectionGap: 40,
  tileGap: 20,
  heroH: 156,
} as const

const WR_SHADOW = '0px 6px 12px rgba(0, 0, 0, 0.1)'

/**
 * Typography scales aligned with Live View `MetricCard` / Exception summary (`--font-size-*-rem`)
 * and avoids `Typography variant="display-primary"` here — global CSS forces 16px !important on some DS classes.
 */
const typo = {
  subheaderTitle: {
    fontSize: 'var(--font-size-lg-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  heroCardTitle: {
    fontSize: 'var(--font-size-lg-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    color: 'var(--text-secondary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  sectionTitle: {
    fontSize: 'var(--font-size-xl-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  kpiValue: {
    fontSize: 'var(--font-size-4xl-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    fontVariantNumeric: 'tabular-nums' as const,
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  pctSide: {
    fontSize: 'var(--font-size-sm-rem)',
    fontWeight: 500 as const,
    lineHeight: 1.4,
    color: 'var(--text-tertiary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  body: {
    fontSize: 'var(--font-size-md-rem)',
    lineHeight: 1.4,
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  smSemibold: {
    fontSize: 'var(--font-size-sm-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  pillLabel: {
    fontSize: 'var(--font-size-xs-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  overline: {
    fontSize: 'var(--font-size-xs-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    color: 'var(--text-secondary)',
    letterSpacing: '0.04em',
    textTransform: 'uppercase' as const,
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  micro: {
    fontSize: 'var(--font-size-xs-rem)',
    lineHeight: 1.4,
    color: 'var(--text-secondary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  footnote: {
    fontSize: 'var(--font-size-sm-rem)',
    lineHeight: 1.4,
    color: 'var(--text-tertiary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  subKpi: {
    fontSize: 'var(--font-size-lg-rem)',
    fontWeight: 600 as const,
    lineHeight: 1.4,
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  subKpiPct: {
    fontSize: 'var(--font-size-xs-rem)',
    lineHeight: 1.4,
    color: 'var(--text-tertiary)',
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
  bucketAxis: {
    fontSize: 'var(--font-size-sm-rem)',
    lineHeight: 1.4,
    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  },
} as const

/**
 * Multi-segment charts (Untracked): ft-design-system theme tokens — risk / mid / positive,
 * same family as `JourneyDetailOverlay` chart colors (`critical`, `neutral`, `positive`).
 */
const CHART_SEGMENT_THREE = [
  'var(--critical)',
  'var(--neutral)',
  'var(--positive)',
] as const

const ZERO_BUCKETS: DelayBuckets = {
  '0-6h': 0,
  '6-12h': 0,
  '12h+': 0,
}

const ALERT_CONFIG = [
  { key: 'long_stoppage', label: 'Long Stoppage', color: 'var(--critical)' },
  { key: 'transit_delay', label: 'Stop Breach', color: 'var(--accent)' },
  { key: 'route_deviation', label: 'Route Deviation', color: 'var(--warning)' },
] as const

function hasAlert(vehicle: LiveVehicleLocation, alertName: string): boolean {
  return !!vehicle.alerts?.some((alert) => alert.alert_name === alertName)
}

function getDelayBucket(delayMinutes?: number | null): DelayBucketKey | null {
  if (delayMinutes == null || delayMinutes <= 0) return null
  if (delayMinutes < 360) return '0-6h'
  if (delayMinutes < 720) return '6-12h'
  return '12h+'
}

function isSameLocalDay(value: string | undefined | null, today: Date): boolean {
  if (!value) return false
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return false
  return parsed.getFullYear() === today.getFullYear()
    && parsed.getMonth() === today.getMonth()
    && parsed.getDate() === today.getDate()
}

function formatMetric(value: number | null): string {
  if (value == null) return '-'
  return value.toLocaleString()
}

/**
 * Ageing buckets for alert subsets. Live-lite often omits `delayMinutes` even when alerts exist;
 * without a fallback, badge counts disagree with buckets and bar heights collapse to the minimum.
 */
function buildBuckets(vehicles: LiveVehicleLocation[]): DelayBuckets {
  return vehicles.reduce<DelayBuckets>((acc, vehicle) => {
    const bucket = getDelayBucket(vehicle.delayMinutes) ?? '0-6h'
    acc[bucket] += 1
    return acc
  }, { ...ZERO_BUCKETS })
}

function cardShellStyle(extra?: React.CSSProperties): React.CSSProperties {
  return {
    backgroundColor: 'var(--bg-primary)',
    border: '1px solid var(--border-secondary)',
    borderRadius: WR.radius,
    boxShadow: WR_SHADOW,
    padding: WR.pad,
    ...extra,
  }
}

function HeroKpiCard({
  title,
  value,
  minHeight = WR.heroH,
}: {
  title: string
  value: number | null
  minHeight?: number
}) {
  return (
    <div
      style={{
        ...cardShellStyle({
          minHeight,
          height: minHeight,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          boxSizing: 'border-box',
        }),
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={typo.heroCardTitle}>{title}</span>
          <Icon name="info" size={24} color="var(--text-tertiary)" />
        </div>
        <Icon name="link" size={24} color="var(--text-tertiary)" />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
        <span style={typo.kpiValue}>{formatMetric(value)}</span>
      </div>
    </div>
  )
}

/** Minimum bar track height (≈ previous 72px); rem-based so it scales with root font size. */
const MINI_BUCKET_TRACK_MIN = '4.5rem'

function MiniBucketBars({ buckets, color }: { buckets: DelayBuckets; color: string }) {
  const values: Array<{ label: DelayBucketKey; value: number }> = [
    { label: '0-6h', value: buckets['0-6h'] },
    { label: '6-12h', value: buckets['6-12h'] },
    { label: '12h+', value: buckets['12h+'] },
  ]
  const max = Math.max(1, ...values.map((item) => item.value))
  const total = values.reduce((sum, item) => sum + item.value, 0)

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        height: '100%',
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gridTemplateRows: 'minmax(0, 1fr)',
        gap: 'var(--spacing-x2)',
        alignItems: 'stretch',
      }}
    >
      {values.map((item) => {
        const barPct = item.value <= 0 ? 0 : Math.max(12, (item.value / max) * 100)
        const showPlaceholder = total === 0
        return (
          <div
            key={item.label}
            style={{
              minHeight: 0,
              height: '100%',
              display: 'grid',
              gridTemplateRows: `minmax(${MINI_BUCKET_TRACK_MIN}, 1fr) auto`,
              gap: 'var(--spacing-x2)',
              alignContent: 'stretch',
            }}
          >
            {/* 1fr row gets a definite height so % bar height resolves; DS Card wrappers were breaking the flex chain. */}
            <div
              style={{
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: showPlaceholder ? '12%' : item.value <= 0 ? 2 : `${barPct}%`,
                  minHeight: showPlaceholder ? MINI_BUCKET_TRACK_MIN : item.value <= 0 ? 2 : '0.375rem',
                  borderRadius: 'var(--radius-md)',
                  background: color,
                  opacity: showPlaceholder ? 0.2 : item.value > 0 ? 0.95 : 0.12,
                }}
              />
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 'var(--spacing-x1)',
              }}
            >
              <span style={{ ...typo.bucketAxis, fontWeight: 500, color: 'var(--text-secondary)' }}>{item.label}</span>
              <span style={{ ...typo.bucketAxis, fontWeight: 600, color: 'var(--text-primary)' }}>{item.value}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SparklineCard({
  title,
  value,
  pctLabel,
  lineColor,
  donutColor,
}: {
  title: string
  value: string
  pctLabel: string
  lineColor: string
  donutColor: string
}) {
  return (
    <div style={cardShellStyle({ minHeight: 240, display: 'flex', flexDirection: 'column', gap: WR.tileGap })}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={typo.heroCardTitle}>{title}</span>
          <Icon name="info" size={24} color="var(--text-tertiary)" />
        </div>
        <Icon name="link" size={24} color="var(--text-tertiary)" />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <span style={typo.kpiValue}>{value}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, marginTop: 'auto' }}>
        <svg width="100%" height={56} viewBox="0 0 200 56" preserveAspectRatio="none" style={{ flex: 1, minWidth: 0 }}>
          <path
            d="M0,40 C30,38 40,12 60,18 S100,42 120,28 S170,8 200,22 L200,56 L0,56 Z"
            fill={`color-mix(in srgb, ${lineColor} 22%, transparent)`}
          />
          <path
            d="M0,40 C30,38 40,12 60,18 S100,42 120,28 S170,8 200,22"
            fill="none"
            stroke={lineColor}
            strokeWidth={2}
          />
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: `conic-gradient(${donutColor} 0 220deg, var(--border-secondary) 220deg 360deg)`,
            }}
          />
          <span style={{ ...typo.micro, textAlign: 'center', maxWidth: 100, display: 'block' }}>
            {pctLabel}
          </span>
        </div>
      </div>
    </div>
  )
}

export default function SummaryOverviewDashboard({ onOpenFilter }: SummaryOverviewDashboardProps) {
  const [tripMode, setTripMode] = useState<TripMode>('ftl')
  const [delayedView, setDelayedView] = useState<DelayedView>('alerts')
  const [vehicles, setVehicles] = useState<LiveVehicleLocation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadVehicles = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await fetchLiveVehicleLocations()
      setVehicles(data)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load summary dashboard data'
      setError(message)
      setVehicles([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadVehicles()
    const intervalId = window.setInterval(loadVehicles, 60_000)
    return () => window.clearInterval(intervalId)
  }, [loadVehicles])

  const today = useMemo(() => new Date(), [])

  const ftlVehicles = useMemo(() => vehicles, [vehicles])
  const delayedVehicles = useMemo(() => ftlVehicles.filter(isDelayedJourney), [ftlVehicles])
  const activeJourneys = tripMode === 'ftl' ? ftlVehicles.length : null
  const deliveringToday = useMemo(() => {
    if (tripMode !== 'ftl') return null
    const count = ftlVehicles.filter((vehicle) => isSameLocalDay(vehicle.eta, today)).length
    return count > 0 ? count : 0
  }, [ftlVehicles, today, tripMode])
  const delayedCount = tripMode === 'ftl' ? delayedVehicles.length : null
  const ewayBillExpiring = useMemo(() => {
    if (tripMode !== 'ftl') return null
    return ftlVehicles.filter((vehicle) => hasAlert(vehicle, 'eway_bill')).length
  }, [ftlVehicles, tripMode])

  const delayedPctOfActive = useMemo(() => {
    if (tripMode !== 'ftl' || activeJourneys == null || activeJourneys === 0 || delayedCount == null) return null
    return Math.min(100, Math.round((delayedCount / activeJourneys) * 100))
  }, [tripMode, activeJourneys, delayedCount])

  const ewayPctOfActive = useMemo(() => {
    if (tripMode !== 'ftl' || activeJourneys == null || activeJourneys === 0 || ewayBillExpiring == null) return null
    return Math.min(100, Math.round((ewayBillExpiring / activeJourneys) * 100))
  }, [tripMode, activeJourneys, ewayBillExpiring])

  const alertInsights = useMemo<AlertInsight[]>(() => {
    if (tripMode !== 'ftl') return []

    return ALERT_CONFIG.map((config) => {
      const matching = delayedVehicles.filter((vehicle) => hasAlert(vehicle, config.key))
      return {
        key: config.key,
        label: config.label,
        count: matching.length,
        buckets: buildBuckets(matching),
        color: config.color,
      }
    })
  }, [delayedVehicles, tripMode])

  const delayedTotals = useMemo(() => {
    const counts = {
      longStoppage: delayedVehicles.filter((vehicle) => hasAlert(vehicle, 'long_stoppage')).length,
      transitDelay: delayedVehicles.filter((vehicle) => hasAlert(vehicle, 'transit_delay')).length,
      routeDeviation: delayedVehicles.filter((vehicle) => hasAlert(vehicle, 'route_deviation')).length,
    }
    const other = Math.max(
      0,
      delayedVehicles.length - counts.longStoppage - counts.transitDelay - counts.routeDeviation,
    )
    return { ...counts, other }
  }, [delayedVehicles])

  const transporterInsights = useMemo<TransporterInsight[]>(() => {
    if (tripMode !== 'ftl') return []
    const grouped = new Map<string, TransporterInsight>()

    for (const vehicle of delayedVehicles) {
      const key = vehicle.transporterName || 'Unknown transporter'
      const existing = grouped.get(key) || {
        name: key,
        count: 0,
        longStoppage: 0,
        transitDelay: 0,
        routeDeviation: 0,
      }
      existing.count += 1
      if (hasAlert(vehicle, 'long_stoppage')) existing.longStoppage += 1
      if (hasAlert(vehicle, 'transit_delay')) existing.transitDelay += 1
      if (hasAlert(vehicle, 'route_deviation')) existing.routeDeviation += 1
      grouped.set(key, existing)
    }

    return Array.from(grouped.values()).sort((a, b) => b.count - a.count).slice(0, 6)
  }, [delayedVehicles, tripMode])

  const ftlTogglePill = (mode: TripMode, label: string) => {
    const active = tripMode === mode
    return (
      <button
        type="button"
        onClick={() => setTripMode(mode)}
        style={{
          border: active ? '1px solid var(--tertiary)' : '1px solid var(--border-primary)',
          backgroundColor: active ? 'var(--border-secondary)' : 'transparent',
          borderRadius: 100,
          padding: '8px 16px',
          cursor: 'pointer',
          fontFamily: 'inherit',
        }}
      >
        <span
          style={{
            ...typo.body,
            fontWeight: active ? 600 : 400,
            color: 'var(--text-primary)',
          }}
        >
          {label}
        </span>
      </button>
    )
  }

  const delayedToggleBtn = (view: DelayedView, label: string) => {
    const active = delayedView === view
    return (
      <button
        type="button"
        onClick={() => setDelayedView(view)}
        style={{
          width: 106,
          boxSizing: 'border-box',
          border: active ? '1px solid var(--border-primary)' : '1px solid var(--border-secondary)',
          backgroundColor: active ? 'var(--bg-primary)' : 'transparent',
          borderRadius: 5,
          padding: '8px 12px',
          cursor: 'pointer',
          fontFamily: 'inherit',
        }}
      >
        <span style={typo.smSemibold}>{label}</span>
      </button>
    )
  }

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-primary)',
        minHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Sub-header — Figma: branch title + FTL/PTL + tools */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(220px, 32%) 1fr',
          alignItems: 'center',
          gap: 'var(--spacing-x4)',
          padding: '12px var(--spacing-x5)',
          borderBottom: '1px solid var(--border-primary)',
          flexShrink: 0,
        }}
      >
        <SummaryViewSwitcher />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--spacing-x3)', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x3)' }}>
            {ftlTogglePill('ftl', 'FTL')}
            {ftlTogglePill('ptl', 'PTL')}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button variant="secondary" size="md" icon="search" iconPosition="only" aria-label="Search summary dashboard" />
            <Button
              variant="secondary"
              size="md"
              icon="filter"
              iconPosition="only"
              aria-label="Open filters"
              onClick={onOpenFilter}
            />
          </div>
        </div>
      </div>

      <div
        style={{
          padding: 'var(--spacing-x5)',
          display: 'flex',
          flexDirection: 'column',
          gap: WR.sectionGap,
        }}
      >
        {loading ? (
          <div style={{ minHeight: 420, display: 'grid', placeItems: 'center' }}>
            <Loader />
          </div>
        ) : error ? (
          <Card style={{ padding: 'var(--spacing-x6)', border: '1px solid var(--border-primary)' }}>
            <Typography variant="title-secondary">Summary dashboard data unavailable</Typography>
            <Typography variant="body-secondary-regular" style={{ marginTop: 'var(--spacing-x2)' }}>
              {error}
            </Typography>
            <div style={{ marginTop: 'var(--spacing-x4)' }}>
              <Button variant="primary" size="md" onClick={loadVehicles}>Retry</Button>
            </div>
          </Card>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: WR.tileGap }}>
              <HeroKpiCard title="Active Journeys" value={activeJourneys} />
              <HeroKpiCard title="Starred Journeys" value={null} />
              <HeroKpiCard title="Delivering Today" value={deliveringToday} />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(280px, 1fr) minmax(360px, 2fr)',
                gridTemplateRows: 'auto auto',
                gap: WR.tileGap,
                alignItems: 'stretch',
              }}
            >
              {/* Untracked — left column top */}
              <div style={{ ...cardShellStyle({ gridColumn: 1, gridRow: 1, minHeight: 357, display: 'flex' }) }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: WR.tileGap, height: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={typo.sectionTitle}>Untracked</span>
                      <Icon name="info" size={24} color="var(--text-tertiary)" />
                    </div>
                    <Icon name="link" size={24} color="var(--text-tertiary)" />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 24, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
                      <span style={typo.kpiValue}>-</span>
                      <span style={{ ...typo.pctSide, paddingBottom: 6 }}>(—%)</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', height: 43, borderRadius: 8, overflow: 'hidden', gap: 2 }}>
                    {CHART_SEGMENT_THREE.map((c) => (
                      <div key={c} style={{ flex: 1, backgroundColor: c, opacity: 0.9 }} />
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                    {['SIM Consent', 'Unknown', 'Others'].map((label, i) => (
                      <div
                        key={label}
                        style={{
                          border: '1px solid var(--border-secondary)',
                          borderRadius: 8,
                          padding: 16,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: CHART_SEGMENT_THREE[i] }} />
                          <span style={typo.subKpi}>-</span>
                          <span style={typo.subKpiPct}>(—%)</span>
                        </div>
                        <span style={{ ...typo.bucketAxis, fontWeight: 500, color: 'var(--text-tertiary)' }}>
                          {label}
                        </span>
                      </div>
                    ))}
                  </div>
                  <span style={typo.footnote}>
                    Live sources do not expose untracked breakup yet; layout matches Control Tower spec.
                  </span>
                </div>
              </div>

              {/* E Way Bill — left column bottom */}
              <div style={{ ...cardShellStyle({ gridColumn: 1, gridRow: 2, minHeight: 357, display: 'flex', flexDirection: 'column', gap: WR.tileGap }) }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={typo.sectionTitle}>E Way Bill Expiring</span>
                    <Icon name="info" size={24} color="var(--text-tertiary)" />
                  </div>
                  <Icon name="link" size={24} color="var(--text-tertiary)" />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
                      <span style={typo.kpiValue}>{formatMetric(tripMode === 'ftl' ? ewayBillExpiring : null)}</span>
                      <span style={{ ...typo.pctSide, paddingBottom: 6 }}>
                        {ewayPctOfActive != null ? `(${ewayPctOfActive}%)` : '(—%)'}
                      </span>
                    </div>
                  </div>
                  {tripMode === 'ftl' && (ewayBillExpiring ?? 0) > 0 ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '4px 8px',
                        borderRadius: 8,
                        backgroundColor: 'var(--critical-light)',
                      }}
                    >
                      <span style={{ ...typo.pillLabel, color: 'var(--critical)' }}>Expiring alerts</span>
                      <Icon name="chevron-right" size={12} color="var(--critical)" />
                    </div>
                  ) : null}
                </div>
                <span style={typo.overline}>Ageing</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {[
                    { label: 'In 4 hrs', w: 0.35 },
                    { label: 'In 4-8 hrs', w: 0.55 },
                    { label: 'In 8+ hrs', w: 0.75 },
                  ].map((row) => (
                    <div key={row.label} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      <span style={{ ...typo.micro, width: 72, flexShrink: 0 }}>{row.label}</span>
                      <div style={{ flex: 1, height: 20, backgroundColor: 'var(--bg-secondary)', borderRadius: 4, overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${row.w * 100}%`,
                            background: 'linear-gradient(90deg, var(--positive), var(--neutral))',
                            borderRadius: 4,
                          }}
                        />
                      </div>
                      <span style={{ ...typo.micro, whiteSpace: 'nowrap' }}>—</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Delayed — right, spans both rows */}
              <div
                style={{
                  gridColumn: 2,
                  gridRow: '1 / 3',
                  ...cardShellStyle({
                    backgroundColor: 'var(--bg-secondary)',
                    minHeight: 734,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: WR.tileGap,
                  }),
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={typo.sectionTitle}>Delayed</span>
                    <Icon name="info" size={24} color="var(--text-tertiary)" />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                      {delayedToggleBtn('alerts', 'Alerts')}
                      {delayedToggleBtn('transporter', 'Transporter')}
                      {delayedToggleBtn('timeline', 'Timeline')}
                    </div>
                    <Icon name="link" size={24} color="var(--text-tertiary)" />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: WR.tileGap, flex: 1, minHeight: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
                      <span style={typo.kpiValue}>{formatMetric(tripMode === 'ftl' ? delayedCount : null)}</span>
                      <span style={{ ...typo.pctSide, paddingBottom: 6 }}>
                        {delayedPctOfActive != null ? `(${delayedPctOfActive}%)` : '(—%)'}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      height: 16,
                      borderRadius: 'var(--radius-full)',
                      overflow: 'hidden',
                      backgroundColor: 'var(--bg-primary)',
                      display: 'grid',
                      gridTemplateColumns: `${Math.max(delayedTotals.longStoppage, 0.001)}fr ${Math.max(delayedTotals.transitDelay, 0.001)}fr ${Math.max(delayedTotals.routeDeviation, 0.001)}fr ${Math.max(delayedTotals.other, 0.001)}fr`,
                    }}
                  >
                    <div style={{ backgroundColor: 'var(--critical)' }} />
                    <div style={{ backgroundColor: 'var(--accent)' }} />
                    <div style={{ backgroundColor: 'var(--warning)' }} />
                    <div style={{ backgroundColor: 'var(--secondary)' }} />
                  </div>

                  {tripMode !== 'ftl' ? (
                    <Typography variant="body-secondary-regular">PTL delayed summary is not available in current live sources.</Typography>
                  ) : delayedView === 'alerts' ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gridTemplateRows: 'minmax(0, 1fr)',
                        gap: WR.tileGap,
                        flex: 1,
                        minHeight: 0,
                        alignItems: 'stretch',
                      }}
                    >
                      {alertInsights.map((insight) => (
                        <div
                          key={insight.key}
                          style={cardShellStyle({
                            padding: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            minHeight: 0,
                            height: '100%',
                            maxHeight: '100%',
                            overflow: 'hidden',
                          })}
                        >
                          <div
                            style={{
                              padding: 'var(--spacing-x5)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 'var(--spacing-x4)',
                              flex: 1,
                              minHeight: 0,
                              height: '100%',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 'var(--spacing-x2)',
                                flexShrink: 0,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
                                <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: insight.color, display: 'inline-block' }} />
                                <span style={{ ...typo.body, fontWeight: 600, color: 'var(--text-primary)' }}>{insight.label}</span>
                              </div>
                              <Badge variant="neutral">{insight.count}</Badge>
                            </div>
                            <MiniBucketBars buckets={insight.buckets} color={insight.color} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : delayedView === 'transporter' ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gridTemplateRows: 'minmax(0, 1fr)',
                        gap: WR.tileGap,
                        flex: 1,
                        minHeight: 0,
                        alignItems: 'stretch',
                      }}
                    >
                      {transporterInsights.length > 0 ? transporterInsights.map((insight) => (
                        <Card
                          key={insight.name}
                          style={{
                            padding: 'var(--spacing-x5)',
                            border: '1px solid var(--border-secondary)',
                            backgroundColor: 'var(--bg-primary)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 'var(--spacing-x4)',
                            minHeight: 0,
                            height: '100%',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--spacing-x2)' }}>
                            <span style={{ ...typo.body, fontWeight: 600, color: 'var(--text-primary)' }}>{insight.name}</span>
                            <Badge variant="neutral">{insight.count}</Badge>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--spacing-x2)' }}>
                              <span style={{ ...typo.bucketAxis, fontWeight: 500, color: 'var(--text-secondary)' }}>Long Stoppage</span>
                              <span style={{ ...typo.bucketAxis, fontWeight: 600, color: 'var(--text-primary)' }}>{insight.longStoppage}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--spacing-x2)' }}>
                              <span style={{ ...typo.bucketAxis, fontWeight: 500, color: 'var(--text-secondary)' }}>Stop Breach</span>
                              <span style={{ ...typo.bucketAxis, fontWeight: 600, color: 'var(--text-primary)' }}>{insight.transitDelay}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--spacing-x2)' }}>
                              <span style={{ ...typo.bucketAxis, fontWeight: 500, color: 'var(--text-secondary)' }}>Route Deviation</span>
                              <span style={{ ...typo.bucketAxis, fontWeight: 600, color: 'var(--text-primary)' }}>{insight.routeDeviation}</span>
                            </div>
                          </div>
                        </Card>
                      )) : (
                        <Typography variant="body-secondary-regular">—</Typography>
                      )}
                    </div>
                  ) : (
                    <Card style={{ padding: 'var(--spacing-x6)', border: '1px solid var(--border-secondary)', backgroundColor: 'var(--bg-primary)' }}>
                      <span style={typo.kpiValue}>-</span>
                      <span style={{ ...typo.footnote, display: 'block', marginTop: 'var(--spacing-x2)' }}>
                        Timeline trend data is not available in current summary-dashboard sources.
                      </span>
                    </Card>
                  )}
                </div>

              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: WR.tileGap }}>
              <SparklineCard
                title="Suspected Diversion"
                value="- (—%)"
                pctLabel="Contributing — of SLA breaches"
                lineColor="var(--critical)"
                donutColor="var(--critical)"
              />
              <SparklineCard
                title="Temperature Breached"
                value="- (—%)"
                pctLabel="Contributing — of SLA breaches"
                lineColor="var(--critical)"
                donutColor="var(--critical)"
              />
              <SparklineCard
                title="Over Speeding"
                value="- (—%)"
                pctLabel="Contributing — of SLA adherence"
                lineColor="var(--positive)"
                donutColor="var(--positive)"
              />
            </div>

            <div style={cardShellStyle({ minHeight: 200 })}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: WR.tileGap }}>
                <span style={typo.heroCardTitle}>Additional Operational Risks</span>
                <Icon name="info" size={20} color="var(--text-tertiary)" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>
                {['Untracked', 'Temperature Breach', 'Over Speeding'].map((label) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--spacing-x2)' }}>
                    <Typography variant="body-secondary-regular">{label}</Typography>
                    <Typography variant="body-primary-regular">-</Typography>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
