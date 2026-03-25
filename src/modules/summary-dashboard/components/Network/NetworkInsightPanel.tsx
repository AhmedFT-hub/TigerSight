import { useState, useMemo } from 'react'
import type { NetworkFacility, NetworkConsignee, NetworkLane } from '../../data/networkData'
import type { BranchForNetwork } from '../../data/branchApiService'
import type { JourneyCountResponse, ActiveJourneyForBranch } from '../../data/journeyRisksApiService'
interface NetworkInsightPanelProps {
  selectedFacility: (NetworkFacility | BranchForNetwork) | null
  consignees: NetworkConsignee[]
  lanes: NetworkLane[]
  totalFacilities: number
  activeTripsInNetwork: number
  facilitiesAtRisk: number
  networkHealthScore: number
  journeyCount?: JourneyCountResponse | null
  loadingJourneyCount?: boolean
  journeyDirection?: 'outbound' | 'inbound'
  servedCountFromJourneys?: number
  selectedConsigneeKey?: string | null
  journeysForSelectedArc?: ActiveJourneyForBranch[]
  showAtRiskOnly?: boolean
  showDelayedOnly?: boolean
  showServedConsignees?: boolean
  onClose?: () => void
}

const MILESTONE_LABEL: Record<string, string> = {
  PLANNED: 'Planned',
  PENDING_PICKUP: 'Pending Pickup',
  BEFORE_ORIGIN: 'Before origin',
  AT_ORIGIN: 'At origin',
  IN_TRANSIT: 'In transit',
  AT_DESTINATION: 'At destination',
  IN_RETURN: 'In return',
  AFTER_DESTINATION: 'After destination',
  CLOSED: 'Closed',
}

const JOURNEY_STATES_OUTBOUND = [
  { key: 'AT_ORIGIN', label: 'At loading', shortLabel: 'Loading' },
  { key: 'IN_TRANSIT', label: 'In transit', shortLabel: 'Transit' },
  { key: 'AT_DESTINATION', label: 'At destination', shortLabel: 'Dest.' },
] as const

const JOURNEY_STATES_INBOUND = [
  { key: 'PENDING_PICKUP', label: 'Pending Pickup', shortLabel: 'Pickup' },
  { key: 'IN_TRANSIT', label: 'In Transit', shortLabel: 'Transit' },
  { key: 'CLOSED', label: 'Delivered', shortLabel: 'Delivered' },
] as const

const JOURNEY_STATES = JOURNEY_STATES_OUTBOUND

function getJourneyStates(direction: 'outbound' | 'inbound') {
  return direction === 'inbound' ? JOURNEY_STATES_INBOUND : JOURNEY_STATES_OUTBOUND
}

const ALERT_LABEL: Record<string, string> = {
  long_stoppage: 'Long stoppage',
  route_deviation: 'Route deviation',
  eway_bill: 'E-way bill',
}

const FACILITY_TYPE_LABEL: Record<string, string> = {
  plant: 'Manufacturing',
  warehouse: 'Warehouse',
  dc: 'Distribution Center',
  consignee: 'Consignee',
  branch: 'Branch',
  port: 'Port',
}

const HEALTH_COLOR: Record<string, string> = {
  green: '#22C55E',
  yellow: '#EAB308',
  red: '#EF4444',
  critical: '#DC2626',
}

/* ── Design tokens ── */
const T = {
  bg: '#000000',
  card: 'rgba(255,255,255,0.03)',
  cardBorder: 'rgba(255,255,255,0.06)',
  cardHover: 'rgba(255,255,255,0.05)',
  text: 'rgba(255,255,255,0.92)',
  textMd: 'rgba(255,255,255,0.6)',
  textDim: 'rgba(255,255,255,0.35)',
  accent: '#818CF8',
  accentDim: 'rgba(129,140,248,0.15)',
  critical: '#EF4444',
  criticalDim: 'rgba(239,68,68,0.12)',
  success: '#22C55E',
  warn: '#F97316',
  divider: 'rgba(255,255,255,0.05)',
  r: '10px',
  rSm: '6px',
} as const

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10,
      fontWeight: 600,
      color: T.textDim,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      marginBottom: 10,
      paddingLeft: 2,
    }}>
      {children}
    </div>
  )
}

function Divider() {
  return <div style={{ height: 1, background: T.divider, margin: '16px 0' }} />
}

function StatPill({ label, value, color, large }: { label: string; value: string | number; color?: string; large?: boolean }) {
  return (
    <div style={{
      flex: 1,
      minWidth: 0,
      padding: large ? '14px 12px' : '10px 12px',
      borderRadius: T.r,
      background: T.card,
      border: `1px solid ${T.cardBorder}`,
    }}>
      <div style={{ fontSize: 10, color: T.textDim, fontWeight: 500, marginBottom: large ? 6 : 4 }}>{label}</div>
      <div style={{
        fontSize: large ? 28 : 18,
        fontWeight: 700,
        color: color || T.text,
        fontVariantNumeric: 'tabular-nums',
        letterSpacing: '-0.02em',
        lineHeight: 1.1,
      }}>
        {value}
      </div>
    </div>
  )
}

/* ── Mini progress bar ── */
function MiniBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div style={{ width: '100%', height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
      <div style={{
        width: `${pct}%`,
        height: '100%',
        borderRadius: 2,
        background: color,
        transition: 'width 0.4s ease',
      }} />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════
   Consignee Overview View
   Shows when showServedConsignees=true and no arc selected
   ══════════════════════════════════════════════════════════ */
function ConsigneeOverviewView({
  facilityName,
  consignees,
  journeyDirection,
  selectedConsigneeKey,
}: {
  facilityName: string
  consignees: NetworkConsignee[]
  journeyDirection: 'outbound' | 'inbound'
  selectedConsigneeKey?: string | null
}) {
  const entityLabel = journeyDirection === 'inbound' ? 'Origins' : 'Consignees'

  const stats = useMemo(() => {
    let totalJourneys = 0
    let totalDelayed = 0
    consignees.forEach((c) => {
      totalJourneys += c.activeShipments
      totalDelayed += (c as NetworkConsignee & { delayedCount?: number }).delayedCount ?? 0
    })
    const onTimePct = totalJourneys > 0 ? Math.round(((totalJourneys - totalDelayed) / totalJourneys) * 100) : 100
    return { totalJourneys, totalDelayed, onTimePct }
  }, [consignees])

  const maxJourneys = useMemo(() => Math.max(1, ...consignees.map((c) => c.activeShipments)), [consignees])

  return (
    <>
      {/* Route summary header */}
      <div style={{
        padding: '14px 16px',
        borderRadius: T.r,
        background: 'linear-gradient(135deg, rgba(129,140,248,0.08), rgba(20,184,166,0.06))',
        border: `1px solid rgba(129,140,248,0.12)`,
        marginBottom: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
          </svg>
          <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{facilityName}</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.textDim} strokeWidth="2" strokeLinecap="round">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
          <span style={{ fontSize: 11, color: T.textMd }}>
            {consignees.length} {entityLabel.toLowerCase()}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 16 }}>
          <div>
            <div style={{ fontSize: 9, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Journeys</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: T.text, fontVariantNumeric: 'tabular-nums' }}>{stats.totalJourneys}</div>
          </div>
          <div>
            <div style={{ fontSize: 9, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Delayed</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: stats.totalDelayed > 0 ? T.critical : T.success, fontVariantNumeric: 'tabular-nums' }}>{stats.totalDelayed}</div>
          </div>
          <div>
            <div style={{ fontSize: 9, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>On-time</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: stats.onTimePct >= 80 ? T.success : stats.onTimePct >= 50 ? T.warn : T.critical, fontVariantNumeric: 'tabular-nums' }}>{stats.onTimePct}%</div>
          </div>
        </div>
      </div>

      {/* Consignee ratio bar */}
      <SectionHeader>Ratio — {entityLabel}</SectionHeader>
      <div style={{
        padding: '12px',
        borderRadius: T.r,
        background: T.card,
        border: `1px solid ${T.cardBorder}`,
        marginBottom: 16,
      }}>
        {/* Stacked bar showing on-time vs delayed */}
        <div style={{ display: 'flex', gap: 4, height: 6, borderRadius: 3, overflow: 'hidden', marginBottom: 8 }}>
          <div style={{
            flex: stats.totalJourneys - stats.totalDelayed,
            background: T.success,
            borderRadius: 3,
            minWidth: stats.totalJourneys - stats.totalDelayed > 0 ? 4 : 0,
          }} />
          <div style={{
            flex: stats.totalDelayed,
            background: T.critical,
            borderRadius: 3,
            minWidth: stats.totalDelayed > 0 ? 4 : 0,
          }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 10, color: T.success }}>
            {stats.totalJourneys - stats.totalDelayed} on-time
          </span>
          <span style={{ fontSize: 10, color: T.critical }}>
            {stats.totalDelayed} delayed
          </span>
        </div>
      </div>

      {/* Consignee detail cards */}
      <SectionHeader>{entityLabel} ({consignees.length})</SectionHeader>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {consignees.map((c) => {
          const delayedCount = (c as NetworkConsignee & { delayedCount?: number }).delayedCount ?? 0
          const onTime = c.activeShipments - delayedCount
          const onTimePct = c.activeShipments > 0 ? Math.round((onTime / c.activeShipments) * 100) : 100
          const isSelected = selectedConsigneeKey != null && c.id === selectedConsigneeKey
          return (
            <div
              key={c.id}
              style={{
                padding: '12px 14px',
                borderRadius: T.r,
                background: isSelected ? T.accentDim : T.card,
                border: `1px solid ${isSelected ? 'rgba(129,140,248,0.25)' : T.cardBorder}`,
                transition: 'background 0.15s, border-color 0.15s',
              }}
            >
              {/* Name and on-time % */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: T.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }}>
                  {c.name}
                </span>
                <span style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: onTimePct >= 80 ? T.success : onTimePct >= 50 ? T.warn : T.critical,
                  flexShrink: 0,
                  marginLeft: 8,
                }}>
                  {onTimePct}%
                </span>
              </div>

              {/* Bar */}
              <MiniBar value={c.activeShipments} max={maxJourneys} color={delayedCount > 0 ? T.warn : T.accent} />

              {/* Stats row */}
              <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div style={{ width: 5, height: 5, borderRadius: '50%', background: T.accent, flexShrink: 0 }} />
                  <span style={{ fontSize: 10, color: T.textMd, fontVariantNumeric: 'tabular-nums' }}>{c.activeShipments} journeys</span>
                </div>
                {delayedCount > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <div style={{ width: 5, height: 5, borderRadius: '50%', background: T.critical, flexShrink: 0 }} />
                    <span style={{ fontSize: 10, color: T.critical, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{delayedCount} delayed</span>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div style={{ width: 5, height: 5, borderRadius: '50%', background: T.success, flexShrink: 0 }} />
                  <span style={{ fontSize: 10, color: T.textMd, fontVariantNumeric: 'tabular-nums' }}>{onTime} on-time</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

/* ══════════════════════════════════════════════════════════
   Route Detail View
   Shows when a specific arc/consignee is selected
   ══════════════════════════════════════════════════════════ */
function RouteDetailView({
  facilityName,
  consigneeName,
  consignees,
  journeys,
  journeyDirection,
  showAtRiskOnly,
  showDelayedOnly,
}: {
  facilityName: string
  consigneeName: string
  consignees: NetworkConsignee[]
  journeys: ActiveJourneyForBranch[]
  journeyDirection: 'outbound' | 'inbound'
  showAtRiskOnly: boolean
  showDelayedOnly: boolean
}) {
  const [listFilter, setListFilter] = useState<'all' | 'delayed' | 'at_risk'>('all')
  const [listSort, setListSort] = useState<'delay' | 'origin' | 'destination'>('delay')

  const routeStats = useMemo(() => {
    let delayed = 0
    let totalDelayMin = 0
    let alertCount = 0
    const milestones: Record<string, number> = {}

    journeys.forEach((j) => {
      const delayMin = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
      if (typeof delayMin === 'number' && delayMin > 0) {
        delayed++
        totalDelayMin += delayMin
      }
      if ((j as any).primary_alert) alertCount++
      const ms = (j as any).current_milestone as string | undefined
      if (ms) milestones[ms] = (milestones[ms] ?? 0) + 1
    })

    const onTimePct = journeys.length > 0 ? Math.round(((journeys.length - delayed) / journeys.length) * 100) : 100
    const avgDelay = delayed > 0 ? Math.round(totalDelayMin / delayed) : 0
    return { total: journeys.length, delayed, onTimePct, avgDelay, alertCount, milestones }
  }, [journeys])

  const allConsigneeStats = useMemo(() => {
    let totalJourneys = 0
    let totalDelayed = 0
    consignees.forEach((c) => {
      totalJourneys += c.activeShipments
      totalDelayed += (c as NetworkConsignee & { delayedCount?: number }).delayedCount ?? 0
    })
    return { totalJourneys, totalDelayed }
  }, [consignees])

  const filteredJourneys = useMemo(() => {
    let list = [...journeys]

    if (listFilter === 'delayed') {
      list = list.filter((j) => {
        const d = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
        return typeof d === 'number' && d > 0
      })
    } else if (listFilter === 'at_risk') {
      list = list.filter((j) => {
        const d = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
        return (typeof d === 'number' && d > 0) || !!(j as any).primary_alert
      })
    }

    if (listSort === 'delay') {
      list.sort((a, b) => {
        const da = (a as any).delay_in_minutes ?? (a as any).actual_delay_in_minutes ?? 0
        const db = (b as any).delay_in_minutes ?? (b as any).actual_delay_in_minutes ?? 0
        return db - da
      })
    } else if (listSort === 'origin') {
      list.sort((a, b) => (a.origin_city ?? '').localeCompare(b.origin_city ?? ''))
    } else if (listSort === 'destination') {
      list.sort((a, b) => (a.destination_city ?? '').localeCompare(b.destination_city ?? ''))
    }
    return list
  }, [journeys, listFilter, listSort])

  const routeShare = allConsigneeStats.totalJourneys > 0
    ? Math.round((routeStats.total / allConsigneeStats.totalJourneys) * 100)
    : 0

  return (
    <>
      {/* Route header: Facility → Consignee */}
      <div style={{
        padding: '14px 16px',
        borderRadius: T.r,
        background: 'linear-gradient(135deg, rgba(129,140,248,0.08), rgba(20,184,166,0.06))',
        border: `1px solid rgba(129,140,248,0.12)`,
        marginBottom: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
          </svg>
          <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>
            {journeyDirection === 'outbound' ? facilityName : consigneeName}
          </span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.textDim} strokeWidth="2" strokeLinecap="round">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
          <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>
            {journeyDirection === 'outbound' ? consigneeName : facilityName}
          </span>
        </div>
        <div style={{ fontSize: 10, color: T.textDim, paddingLeft: 22 }}>
          {routeShare}% of total network volume
        </div>
      </div>

      {/* Route metrics */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        <StatPill label="Journeys" value={routeStats.total} color={T.accent} />
        <StatPill label="Delayed" value={routeStats.delayed} color={routeStats.delayed > 0 ? T.critical : T.success} />
        <StatPill label="On-time" value={`${routeStats.onTimePct}%`} color={routeStats.onTimePct >= 80 ? T.success : T.warn} />
      </div>

      {/* Performance bar */}
      <div style={{
        padding: '10px 14px',
        borderRadius: T.r,
        background: T.card,
        border: `1px solid ${T.cardBorder}`,
        marginBottom: 16,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 11, color: T.textDim, fontWeight: 500 }}>Route Performance</span>
          <span style={{
            fontSize: 11,
            fontWeight: 700,
            color: routeStats.onTimePct >= 80 ? T.success : routeStats.onTimePct >= 50 ? '#EAB308' : T.critical,
          }}>
            {routeStats.onTimePct}%
          </span>
        </div>
        <div style={{ display: 'flex', gap: 3, height: 5, borderRadius: 3, overflow: 'hidden' }}>
          <div style={{
            flex: routeStats.total - routeStats.delayed,
            background: T.success,
            borderRadius: 3,
            minWidth: routeStats.total - routeStats.delayed > 0 ? 3 : 0,
          }} />
          <div style={{
            flex: routeStats.delayed,
            background: T.critical,
            borderRadius: 3,
            minWidth: routeStats.delayed > 0 ? 3 : 0,
          }} />
        </div>
        {routeStats.avgDelay > 0 && (
          <div style={{ fontSize: 10, color: T.textDim, marginTop: 6 }}>
            Avg. delay: <span style={{ color: T.critical, fontWeight: 600 }}>{routeStats.avgDelay} min</span>
          </div>
        )}
      </div>

      {/* Milestone breakdown */}
      {Object.keys(routeStats.milestones).length > 0 && (
        <>
          <SectionHeader>Journey Stages</SectionHeader>
          <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
            {getJourneyStates(journeyDirection).map(({ key, shortLabel }) => {
              const count = routeStats.milestones[key] ?? 0
              return (
                <div key={key} style={{
                  flex: 1,
                  padding: '10px 8px',
                  borderRadius: T.rSm,
                  background: T.card,
                  border: `1px solid ${T.cardBorder}`,
                  textAlign: 'center',
                }}>
                  <div style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: count > 0 ? T.text : T.textDim,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.1,
                    marginBottom: 3,
                  }}>
                    {String(count).padStart(2, '0')}
                  </div>
                  <div style={{ fontSize: 9, color: T.textDim, fontWeight: 500 }}>{shortLabel}</div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Alerts for this route */}
      {routeStats.alertCount > 0 && (
        <div style={{
          padding: '10px 12px',
          borderRadius: T.rSm,
          background: T.criticalDim,
          border: '1px solid rgba(239,68,68,0.15)',
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.critical} strokeWidth="2" strokeLinecap="round">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span style={{ fontSize: 11, color: T.critical, fontWeight: 600 }}>
            {routeStats.alertCount} active alert{routeStats.alertCount !== 1 ? 's' : ''} on this route
          </span>
        </div>
      )}

      <Divider />

      {/* Journey list */}
      <SectionHeader>Journeys ({filteredJourneys.length})</SectionHeader>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {(['all', 'delayed', 'at_risk'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setListFilter(f)}
            style={{
              fontSize: 10,
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 20,
              border: `1px solid ${listFilter === f ? 'rgba(129,140,248,0.3)' : T.cardBorder}`,
              background: listFilter === f ? T.accentDim : 'transparent',
              color: listFilter === f ? T.accent : T.textDim,
              cursor: 'pointer',
              transition: 'all 0.15s',
              textTransform: 'capitalize',
            }}
          >
            {f === 'at_risk' ? 'At Risk' : f}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <select
          value={listSort}
          onChange={(e) => setListSort(e.target.value as 'delay' | 'origin' | 'destination')}
          style={{
            fontSize: 10,
            padding: '3px 8px',
            borderRadius: T.rSm,
            background: 'rgba(255,255,255,0.03)',
            border: `1px solid ${T.cardBorder}`,
            color: T.textMd,
            cursor: 'pointer',
            outline: 'none',
          }}
        >
          <option value="delay">By delay</option>
          <option value="origin">By origin</option>
          <option value="destination">By dest.</option>
        </select>
      </div>

      {(showAtRiskOnly || showDelayedOnly) && (
        <div style={{ marginBottom: 8, fontSize: 10, color: T.textDim, fontStyle: 'italic' }}>
          Filtered: {showDelayedOnly ? 'Delayed only' : 'At-risk only'}
        </div>
      )}

      {filteredJourneys.length === 0 ? (
        <div style={{ padding: '20px 0', color: T.textDim, fontSize: 12, textAlign: 'center' }}>
          {journeys.length === 0
            ? 'No journeys for this route.'
            : 'No journeys match the current filter.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {filteredJourneys.map((j) => {
            const delayMin = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
            const isDelayed = typeof delayMin === 'number' && delayMin > 0
            const milestone = (j as any).current_milestone as string | undefined
            const alert = (j as any).primary_alert as string | undefined
            return (
              <div
                key={j.journey_id}
                style={{
                  padding: '10px 12px',
                  borderRadius: T.rSm,
                  background: T.card,
                  border: `1px solid ${isDelayed ? 'rgba(239,68,68,0.12)' : T.cardBorder}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                {/* Status indicator */}
                <div style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: isDelayed ? T.critical : T.success,
                  flexShrink: 0,
                  marginTop: 1,
                }} />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <span style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: T.text,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}>
                      {j.journey_id.slice(0, 14)}{j.journey_id.length > 14 ? '...' : ''}
                    </span>
                    {milestone && MILESTONE_LABEL[milestone] && (
                      <span style={{
                        fontSize: 9,
                        fontWeight: 500,
                        padding: '1px 6px',
                        borderRadius: 20,
                        background: 'rgba(255,255,255,0.04)',
                        color: T.textDim,
                        flexShrink: 0,
                      }}>
                        {MILESTONE_LABEL[milestone]}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 10, color: T.textDim }}>
                      {j.origin_city ?? '—'} → {j.destination_city ?? '—'}
                    </span>
                    {alert && (
                      <span style={{
                        fontSize: 9,
                        fontWeight: 500,
                        padding: '1px 6px',
                        borderRadius: 20,
                        background: T.criticalDim,
                        color: T.critical,
                        flexShrink: 0,
                      }}>
                        {ALERT_LABEL[alert] ?? alert}
                      </span>
                    )}
                  </div>
                </div>

                {/* Delay badge */}
                {isDelayed && (
                  <span style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: T.critical,
                    flexShrink: 0,
                    fontVariantNumeric: 'tabular-nums',
                  }}>
                    +{delayMin}m
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

/* ══════════════════════════════════════════════════════════
   Main Component
   ══════════════════════════════════════════════════════════ */
export default function NetworkInsightPanel({
  selectedFacility,
  consignees,
  lanes,
  totalFacilities,
  activeTripsInNetwork: _activeTripsInNetwork,
  facilitiesAtRisk,
  networkHealthScore,
  journeyCount = null,
  loadingJourneyCount = false,
  journeyDirection = 'outbound',
  servedCountFromJourneys = 0,
  selectedConsigneeKey = null,
  journeysForSelectedArc = [],
  showAtRiskOnly = false,
  showDelayedOnly = false,
  showServedConsignees = false,
  onClose,
}: NetworkInsightPanelProps) {
  const [journeyListSort, setJourneyListSort] = useState<'delay' | 'eta' | 'origin' | 'destination'>('delay')
  const [journeyListFilter, setJourneyListFilter] = useState<'all' | 'delayed' | 'at_risk'>('all')

  const journeysListFilteredAndSorted = useMemo(() => {
    const rawList = journeysForSelectedArc ?? []
    const filtered =
      journeyListFilter === 'all'
        ? rawList
        : rawList.filter((j) => {
            const delayMin = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
            const hasDelay = typeof delayMin === 'number' && delayMin > 0
            const hasAlert = !!(j as any).primary_alert
            if (journeyListFilter === 'delayed') return hasDelay
            return hasDelay || hasAlert
          })
    const list = [...filtered]
    if (journeyListSort === 'delay') {
      list.sort((a, b) => {
        const da = (a as any).delay_in_minutes ?? (a as any).actual_delay_in_minutes ?? 0
        const db = (b as any).delay_in_minutes ?? (b as any).actual_delay_in_minutes ?? 0
        return (db ?? 0) - (da ?? 0)
      })
    } else if (journeyListSort === 'origin') {
      list.sort((a, b) => (a.origin_city ?? '').localeCompare(b.origin_city ?? ''))
    } else if (journeyListSort === 'destination') {
      list.sort((a, b) => (a.destination_city ?? '').localeCompare(b.destination_city ?? ''))
    }
    return list
  }, [journeysForSelectedArc, journeyListFilter, journeyListSort])

  const facilityLanes = selectedFacility ? lanes.filter((l) => l.facilityId === selectedFacility.id) : []

  if (!selectedFacility) return null

  const type = 'type' in selectedFacility ? (selectedFacility as NetworkFacility).type : 'branch'
  const health = 'health' in selectedFacility ? (selectedFacility as NetworkFacility).health : 'green'
  const status = 'status' in selectedFacility ? (selectedFacility as NetworkFacility).status : 'active'
  const healthColor = health ? HEALTH_COLOR[health] ?? HEALTH_COLOR.green : HEALTH_COLOR.green

  // Journey snapshot data
  const milestoneData = journeyCount?.data?.milestone
  const activeStates = getJourneyStates(journeyDirection)
  const journeyTotal = milestoneData
    ? activeStates.reduce((sum, { key }) => sum + (milestoneData[key]?.count ?? 0), 0)
    : 0

  // Alert aggregation
  const alertTotals = useMemo(() => {
    const totals: Record<string, number> = { long_stoppage: 0, route_deviation: 0, eway_bill: 0 }
    if (!milestoneData) return totals
    activeStates.forEach(({ key }) => {
      const m = milestoneData[key]
      const alerts = m?.alerts && typeof m.alerts === 'object' ? m.alerts : {}
      ;[
        { k: 'long_stoppage', c: (alerts as any).long_stoppage?.count },
        { k: 'route_deviation', c: (alerts as any).route_deviation?.count },
        { k: 'eway_bill', c: (alerts as any).eway_bill?.count },
      ].forEach(({ k, c }) => {
        if (c != null && c > 0) totals[k] += c
      })
    })
    return totals
  }, [milestoneData, journeyDirection])
  const totalAlerts = alertTotals.long_stoppage + alertTotals.route_deviation + alertTotals.eway_bill

  // Delay distribution
  const delayByStage = useMemo(() => {
    if (!milestoneData) return []
    const stages: { stage: string; count: number }[] = []
    activeStates.forEach(({ key, label }) => {
      const m = milestoneData[key]
      const count = (m?.analytics && (m.analytics as any).delay_in_minutes?.count) ?? 0
      if (count > 0) stages.push({ stage: label, count })
    })
    return stages
  }, [milestoneData])

  // Determine view mode
  const selectedConsignee = selectedConsigneeKey
    ? consignees.find((c) => c.id === selectedConsigneeKey)
    : null
  const isRouteDetailView = showServedConsignees && selectedConsigneeKey != null
  const isConsigneeOverview = showServedConsignees && !selectedConsigneeKey

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      overflow: 'hidden',
      background: 'transparent',
    }}>

      {/* ── Header ── */}
      <div style={{ padding: '20px 20px 16px', flexShrink: 0 }}>
        {/* Top row: type badge + close */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* Health dot */}
            <div style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: healthColor,
              boxShadow: `0 0 8px ${healthColor}50`,
              flexShrink: 0,
            }} />
            {/* Type + status */}
            <span style={{ fontSize: 11, color: T.textDim, fontWeight: 500 }}>
              {isRouteDetailView ? 'Route Detail' : isConsigneeOverview ? (journeyDirection === 'inbound' ? 'Origins' : 'Consignees') : FACILITY_TYPE_LABEL[type] ?? type}
            </span>
            <span style={{
              fontSize: 10,
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: 20,
              background: status === 'active' ? 'rgba(34,197,94,0.1)' : 'rgba(255,255,255,0.04)',
              color: status === 'active' ? T.success : T.textDim,
              border: `1px solid ${status === 'active' ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.06)'}`,
            }}>
              {status === 'active' ? 'Active' : 'Inactive'}
            </span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(255,255,255,0.04)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: T.textMd,
                transition: 'background 0.15s',
                flexShrink: 0,
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>

        {/* Facility name */}
        <h3 style={{
          margin: 0,
          fontSize: 20,
          fontWeight: 700,
          color: T.text,
          letterSpacing: '-0.02em',
          lineHeight: 1.3,
        }}>
          {selectedFacility.name}
        </h3>

        {/* Coordinates */}
        <div style={{ fontSize: 11, color: T.textDim, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
          {selectedFacility.latitude?.toFixed(4)}, {selectedFacility.longitude?.toFixed(4)}
        </div>
      </div>

      <div style={{ height: 1, background: T.divider, margin: '0 20px', flexShrink: 0 }} />

      {/* ── Scrollable content ── */}
      <div className="exc-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '16px 20px 20px' }}>



        {/* ═══ VIEW: Route Detail (specific arc selected) ═══ */}
        {isRouteDetailView && (
          <RouteDetailView
            facilityName={selectedFacility.name}
            consigneeName={selectedConsignee?.name ?? selectedConsigneeKey ?? '—'}
            consignees={consignees}
            journeys={journeysForSelectedArc}
            journeyDirection={journeyDirection}
            showAtRiskOnly={showAtRiskOnly}
            showDelayedOnly={showDelayedOnly}
          />
        )}

        {/* ═══ VIEW: Consignee Overview (consignees toggled, no arc) ═══ */}
        {isConsigneeOverview && (
          <ConsigneeOverviewView
            facilityName={selectedFacility.name}
            consignees={consignees}
            journeyDirection={journeyDirection}
            selectedConsigneeKey={selectedConsigneeKey}
          />
        )}

        {/* ═══ VIEW: Default Facility Overview ═══ */}
        {!isRouteDetailView && !isConsigneeOverview && (
          <>
            {/* ── Key Metrics row ── */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              <StatPill
                label={journeyDirection === 'inbound' ? 'Inbound' : 'Outbound'}
                value={journeyTotal}
                color={T.accent}
                large
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                <StatPill
                  label={journeyDirection === 'inbound' ? 'Origins' : 'Consignees'}
                  value={servedCountFromJourneys}
                />
                <StatPill
                  label="At Risk"
                  value={facilitiesAtRisk}
                  color={facilitiesAtRisk > 0 ? T.warn : T.success}
                />
              </div>
            </div>

            {/* Network health bar */}
            <div style={{
              padding: '10px 14px',
              borderRadius: T.r,
              background: T.card,
              border: `1px solid ${T.cardBorder}`,
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 11, color: T.textDim, fontWeight: 500 }}>Network Health</span>
                  <span style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: networkHealthScore >= 80 ? T.success : networkHealthScore >= 50 ? '#EAB308' : T.critical,
                  }}>
                    {networkHealthScore}%
                  </span>
                </div>
                <div style={{ width: '100%', height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                  <div style={{
                    width: `${networkHealthScore}%`,
                    height: '100%',
                    borderRadius: 2,
                    background: networkHealthScore >= 80
                      ? 'linear-gradient(90deg, #22C55E, #4ADE80)'
                      : networkHealthScore >= 50
                      ? 'linear-gradient(90deg, #EAB308, #FACC15)'
                      : 'linear-gradient(90deg, #EF4444, #F87171)',
                    transition: 'width 0.6s ease',
                  }} />
                </div>
              </div>
            </div>

            {/* ── Journey Snapshot ── */}
            {(type === 'branch' || type === 'warehouse' || type === 'consignee') && (
              <>
                <SectionHeader>
                  {journeyDirection === 'inbound' ? 'Journey Snapshot (Inbound)' : 'Journey Snapshot (Outbound)'}
                </SectionHeader>

                {loadingJourneyCount && (
                  <div style={{
                    padding: '32px 0',
                    textAlign: 'center',
                    color: T.textDim,
                    fontSize: 12,
                  }}>
                    <div style={{
                      width: 20,
                      height: 20,
                      border: '2px solid rgba(255,255,255,0.08)',
                      borderTop: `2px solid ${T.accent}`,
                      borderRadius: '50%',
                      animation: 'orbital-spin 0.8s linear infinite',
                      margin: '0 auto 8px',
                    }} />
                    Loading journey data...
                  </div>
                )}

                {!loadingJourneyCount && milestoneData && (
                  <>
                    {/* Stage cards */}
                    <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                      {activeStates.map(({ key, shortLabel }) => {
                        const m = milestoneData[key]
                        const count = m?.count ?? 0
                        return (
                          <div key={key} style={{
                            flex: 1,
                            padding: '12px 10px',
                            borderRadius: T.rSm,
                            background: T.card,
                            border: `1px solid ${T.cardBorder}`,
                            textAlign: 'center',
                          }}>
                            <div style={{
                              fontSize: 22,
                              fontWeight: 700,
                              color: T.text,
                              fontVariantNumeric: 'tabular-nums',
                              lineHeight: 1.1,
                              marginBottom: 4,
                            }}>
                              {String(count).padStart(2, '0')}
                            </div>
                            <div style={{ fontSize: 9, color: T.textDim, fontWeight: 500 }}>{shortLabel}</div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Alerts */}
                    {totalAlerts > 0 && (
                      <div style={{
                        padding: '10px 12px',
                        borderRadius: T.rSm,
                        background: T.criticalDim,
                        border: '1px solid rgba(239,68,68,0.15)',
                        marginBottom: 12,
                      }}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: T.critical, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 8 }}>
                          Alerts
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {(['long_stoppage', 'route_deviation', 'eway_bill'] as const).map((k) =>
                            alertTotals[k] > 0 ? (
                              <span key={k} style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '3px 10px',
                                borderRadius: 20,
                                background: 'rgba(239,68,68,0.1)',
                                color: T.critical,
                                border: '1px solid rgba(239,68,68,0.2)',
                              }}>
                                {ALERT_LABEL[k]}: {alertTotals[k]}
                              </span>
                            ) : null
                          )}
                        </div>
                      </div>
                    )}

                    {/* Delay distribution */}
                    {delayByStage.length > 0 && (
                      <div style={{
                        padding: '10px 12px',
                        borderRadius: T.rSm,
                        background: T.card,
                        border: `1px solid ${T.cardBorder}`,
                        marginBottom: 12,
                      }}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: T.textDim, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 8 }}>
                          Delayed
                        </div>
                        {delayByStage.map(({ stage, count }, i) => (
                          <div key={stage} style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '4px 0',
                            borderTop: i > 0 ? `1px solid ${T.divider}` : undefined,
                          }}>
                            <span style={{ fontSize: 11, color: T.textMd }}>{stage}</span>
                            <span style={{ fontSize: 11, fontWeight: 700, color: T.critical, fontVariantNumeric: 'tabular-nums' }}>{count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {!loadingJourneyCount && !milestoneData && (
                  <div style={{ padding: '20px 0', color: T.textDim, fontSize: 12, textAlign: 'center' }}>
                    No journey data available.
                  </div>
                )}

                <Divider />
              </>
            )}

            {/* ── Consignees / Origins list ── */}
            {(type === 'branch' || type === 'warehouse' || type === 'consignee') && consignees.length > 0 && (
              <>
                <SectionHeader>
                  {journeyDirection === 'inbound' ? 'By Origin' : 'By Consignee'}
                </SectionHeader>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                  {consignees.map((c) => {
                    const delayedCount = (c as NetworkConsignee & { delayedCount?: number }).delayedCount ?? 0
                    const isSelected = selectedConsigneeKey != null && c.id === selectedConsigneeKey
                    return (
                      <div
                        key={c.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: T.rSm,
                          background: isSelected ? T.accentDim : T.card,
                          border: `1px solid ${isSelected ? 'rgba(129,140,248,0.25)' : T.cardBorder}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          transition: 'background 0.15s, border-color 0.15s',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: T.text, marginBottom: 2 }}>{c.name}</div>
                          <div style={{ fontSize: 10, color: T.textDim }}>
                            {c.activeShipments} journeys
                          </div>
                        </div>
                        {delayedCount > 0 && (
                          <span style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 20,
                            background: T.criticalDim,
                            color: T.critical,
                            flexShrink: 0,
                            fontVariantNumeric: 'tabular-nums',
                          }}>
                            {delayedCount} delayed
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>

                <Divider />
              </>
            )}

            {/* ── Journey list (when arc selected, fallback for non-consignee mode) ── */}
            {(type === 'branch' || type === 'warehouse' || type === 'consignee') && selectedConsigneeKey != null && (
              <>
                <SectionHeader>Journeys</SectionHeader>

                {/* Filters */}
                <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                  {(['all', 'delayed', 'at_risk'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setJourneyListFilter(f)}
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        padding: '4px 10px',
                        borderRadius: 20,
                        border: `1px solid ${journeyListFilter === f ? 'rgba(129,140,248,0.3)' : T.cardBorder}`,
                        background: journeyListFilter === f ? T.accentDim : 'transparent',
                        color: journeyListFilter === f ? T.accent : T.textDim,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                        textTransform: 'capitalize',
                      }}
                    >
                      {f === 'at_risk' ? 'At Risk' : f}
                    </button>
                  ))}
                  <div style={{ flex: 1 }} />
                  <select
                    value={journeyListSort}
                    onChange={(e) => setJourneyListSort(e.target.value as 'delay' | 'eta' | 'origin' | 'destination')}
                    style={{
                      fontSize: 10,
                      padding: '3px 8px',
                      borderRadius: T.rSm,
                      background: 'rgba(255,255,255,0.03)',
                      border: `1px solid ${T.cardBorder}`,
                      color: T.textMd,
                      cursor: 'pointer',
                      outline: 'none',
                    }}
                  >
                    <option value="delay">By delay</option>
                    <option value="origin">By origin</option>
                    <option value="destination">By dest.</option>
                  </select>
                </div>

                {(showAtRiskOnly || showDelayedOnly) && (
                  <div style={{ marginBottom: 8, fontSize: 10, color: T.textDim, fontStyle: 'italic' }}>
                    Filtered: {showDelayedOnly ? 'Delayed only' : 'At-risk only'}
                  </div>
                )}

                {journeysListFilteredAndSorted.length === 0 ? (
                  <div style={{ padding: '20px 0', color: T.textDim, fontSize: 12, textAlign: 'center' }}>
                    {(journeysForSelectedArc?.length ?? 0) === 0
                      ? 'No journeys for this route.'
                      : 'No journeys match the current filter.'}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {journeysListFilteredAndSorted.map((j) => {
                      const delayMin = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
                      const isDelayed = typeof delayMin === 'number' && delayMin > 0
                      const label =
                        journeyDirection === 'outbound'
                          ? j.destination_city ?? 'Destination'
                          : j.origin_city ?? 'Origin'
                      const milestone = (j as any).current_milestone as string | undefined
                      return (
                        <div
                          key={j.journey_id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: T.rSm,
                            background: T.card,
                            border: `1px solid ${isDelayed ? 'rgba(239,68,68,0.12)' : T.cardBorder}`,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          {/* Status indicator */}
                          <div style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: isDelayed ? T.critical : T.success,
                            flexShrink: 0,
                            marginTop: 1,
                          }} />

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                              <span style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: T.text,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}>
                                {j.journey_id.slice(0, 14)}{j.journey_id.length > 14 ? '...' : ''}
                              </span>
                              {milestone && MILESTONE_LABEL[milestone] && (
                                <span style={{
                                  fontSize: 9,
                                  fontWeight: 500,
                                  padding: '1px 6px',
                                  borderRadius: 20,
                                  background: 'rgba(255,255,255,0.04)',
                                  color: T.textDim,
                                  flexShrink: 0,
                                }}>
                                  {MILESTONE_LABEL[milestone]}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 10, color: T.textDim }}>{label}</div>
                          </div>

                          {/* Delay badge */}
                          {isDelayed && (
                            <span style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: T.critical,
                              flexShrink: 0,
                              fontVariantNumeric: 'tabular-nums',
                            }}>
                              +{delayMin}m
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                <Divider />
              </>
            )}

            {/* ── Summary footer ── */}
            <SectionHeader>Summary</SectionHeader>
            <div style={{
              padding: '10px 12px',
              borderRadius: T.rSm,
              background: T.card,
              border: `1px solid ${T.cardBorder}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}>
              {[
                { label: journeyDirection === 'inbound' ? 'Origins' : 'Consignees', value: servedCountFromJourneys },
                { label: 'Lanes', value: facilityLanes.length },
                { label: 'Network facilities', value: totalFacilities },
              ].map(({ label, value }) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: T.textDim }}>{label}</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: T.text, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Spacer at bottom */}
        <div style={{ height: 20 }} />
      </div>
    </div>
  )
}
