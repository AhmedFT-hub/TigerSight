import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import type { JourneyTrackingDetails, JourneyAlert, JourneyStop } from '../../data/liveVehicleService'
import type { ExceptionCategory, Severity, AgentAction } from '../../data/exceptionCommandService'
import { triggerAiCall, getAgentLabel, pollCallResult, type TriggerCallResponse, type CallPollResult } from '../../data/ringAiService'
import { fetchAlertAgentData, type AlertAgentData, type WorkflowExecution, type WorkflowStage } from '../../data/alertTransactionService'

interface JourneyDetailOverlayProps {
  tracking: JourneyTrackingDetails | null
  alerts: JourneyAlert[]
  isOpen: boolean
  onClose: () => void
  vehicleNo?: string
  journeyId?: string
  isReplaying?: boolean
  isReplayPaused?: boolean
  onReplayPlayPause?: () => void
  onReplayStop?: () => void
  isFollowingReplay?: boolean
  onFollowToggle?: () => void
  alertTitle?: string
  alertSeverity?: Severity
  alertDurationMins?: number
  aiAssigned?: boolean
  agentActions?: AgentAction[]
  truckType?: string
  hoveredAlertId?: string | null
  onAlertHover?: (id: string | null) => void
  truePathDistanceKm?: number | null
  onRefresh?: () => void
}

/* ── Design tokens (ft-ds theme-aware) ── */
const T = {
  card: 'var(--bg-primary)',
  cardBorder: 'var(--border-secondary)',
  text: 'var(--primary)',
  textMd: 'var(--secondary)',
  textDim: 'var(--tertiary)',
  critical: 'var(--critical)',
  criticalDim: 'color-mix(in srgb, var(--critical-light) 72%, var(--bg-primary))',
  success: 'var(--positive)',
  successDim: 'color-mix(in srgb, var(--positive-light) 72%, var(--bg-primary))',
  warn: 'var(--warning)',
  warnDim: 'color-mix(in srgb, var(--warning-light) 72%, var(--bg-primary))',
  blue: 'var(--neutral)',
  blueDim: 'color-mix(in srgb, var(--neutral-light) 72%, var(--bg-primary))',
  accent: 'var(--primary)',
  accentDim: 'color-mix(in srgb, var(--bg-secondary) 85%, var(--bg-primary))',
  divider: 'var(--border-secondary)',
  r: 'var(--radius-lg)',
  rSm: 'var(--radius-md)',
} as const

const ALERT_LABELS: Record<string, string> = {
  long_stoppage: 'Long Stoppage',
  route_deviation: 'Route Deviation',
  eway_bill: 'E-Way Bill Expiry',
  ewb_expiry: 'E-Way Bill Expiry',
  sta_breach: 'STA Breach',
  eta_breach: 'ETA Breach',
  diversion: 'Diversion',
  detention: 'Detention',
  continuous_driving: 'Continuous Driving',
  night_driving: 'Night Driving',
  tracking_interrupted: 'Tracking Interrupted',
}

/** Format raw alert_name to readable label (fallback for unknown alerts) */
function formatAlertName(name: string): string {
  return ALERT_LABELS[name] || name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

const ALERT_TO_CATEGORY: Record<string, ExceptionCategory> = {
  long_stoppage: 'long_stoppages',
  route_deviation: 'route_deviations',
  eway_bill: 'reporting_delays',
  sta_breach: 'detention',
  diversion: 'diversions',
}

const JOURNEY_STATUS_LABEL: Record<string, string> = {
  IN_TRANSIT: 'In Transit',
  AT_ORIGIN: 'At Origin',
  AT_DESTINATION: 'At Destination',
  PLANNED: 'Planned',
  BEFORE_ORIGIN: 'Before Origin',
  IN_RETURN: 'In Return',
  AFTER_DESTINATION: 'After Destination',
  CLOSED: 'Closed',
}

function formatDuration(mins: number | undefined | null): string {
  if (mins == null || mins <= 0) return '—'
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  if (h === 0) return `${m} min`
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

function formatDistance(km: number | undefined | null): string {
  if (km == null || km <= 0) return '—'
  return km >= 1000 ? `${(km / 1000).toFixed(1)}k km` : `${Math.round(km)} km`
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })
  } catch { return iso }
}

function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.toLocaleString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      day: '2-digit',
      month: '2-digit',
    })
  } catch { return iso }
}

function formatDelayLabel(mins: number | null | undefined): string {
  if (mins == null || mins <= 0) return 'On time'
  const roundedHours = Math.max(1, Math.round(mins / 60))
  return `Delayed by ${roundedHours}hr${roundedHours > 1 ? 's' : ''}`
}

function inferSeverityLabel(alert: JourneyAlert): 'Critical' | 'Resolved' {
  return alert.alert_status === 'IN_PROGRESS' ? 'Critical' : 'Resolved'
}

function extractDistanceFromAlert(alert: JourneyAlert, tracking: JourneyTrackingDetails | null): string | null {
  const text = alert.alert_display_text || ''
  const match = text.match(/(\d+(?:\.\d+)?)\s*kms?/i)
  if (match) return `${match[1]} kms`
  if (alert.alert_name === 'route_deviation' && tracking?.distanceCovered && tracking.distanceCovered > 0) {
    return `${Math.round(tracking.distanceCovered)} kms`
  }
  return null
}

function buildAlertTitle(alert: JourneyAlert, tracking: JourneyTrackingDetails | null): string {
  const base = formatAlertName(alert.alert_name)
  const location = alert.alert_current_location || alert.alert_start_location || tracking?.lastKnownLocation || ''
  if (alert.alert_name === 'long_stoppage') {
    const duration = formatDuration(alert.alert_duration)
    return location && duration !== '—'
      ? `${base} - ${location} for ${duration}`
      : location
        ? `${base} - ${location}`
        : base
  }
  if (alert.alert_name === 'route_deviation') {
    const distance = extractDistanceFromAlert(alert, tracking)
    return location && distance
      ? `${base} - ${location} for ${distance}`
      : location
        ? `${base} - ${location}`
        : base
  }
  return location ? `${base} - ${location}` : base
}

function buildAlertDescription(alert: JourneyAlert): string {
  if (alert.alert_display_text?.trim()) return alert.alert_display_text.trim()
  switch (alert.alert_name) {
    case 'long_stoppage':
      return 'The vehicle has been stationary longer than expected. AI agent has started monitoring this stoppage.'
    case 'route_deviation':
      return 'The vehicle appears to be off the planned route. AI agent has started monitoring this deviation.'
    case 'diversion':
      return 'The vehicle appears to be diverted from the intended path.'
    case 'detention':
      return 'The vehicle is spending longer than expected at the stop.'
    default:
      return 'AI agent has started monitoring this alert.'
  }
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 'var(--font-size-xs-rem)',
      fontWeight: 700,
      color: T.textDim,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      marginBottom: 'var(--spacing-x2)',
      paddingLeft: 2,
    }}>
      {children}
    </div>
  )
}

type CallStatus = 'idle' | 'calling' | 'success' | 'error'

export default function JourneyDetailOverlay({
  tracking, alerts, isOpen, onClose, vehicleNo, journeyId,
  isReplaying, isReplayPaused, onReplayPlayPause, onReplayStop,
  isFollowingReplay, onFollowToggle,
  agentActions, truckType,
  hoveredAlertId, onAlertHover, truePathDistanceKm,
}: JourneyDetailOverlayProps) {
  const [showCallPanel, setShowCallPanel] = useState(false)
  const [callName, setCallName] = useState('')
  const [callPhoneNumber, setCallPhoneNumber] = useState('')
  const [callStatus, setCallStatus] = useState<CallStatus>('idle')
  const [callResult, setCallResult] = useState<TriggerCallResponse | null>(null)
  const [callWebhookResult, setCallWebhookResult] = useState<CallPollResult | null>(null)
  const [isPolling, setIsPolling] = useState(false)
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const pollStartRef = useRef<number>(0)

  const stopPolling = useCallback(() => {
    if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null }
    setIsPolling(false)
  }, [])

  const startPolling = useCallback((callId: string) => {
    stopPolling()
    setCallWebhookResult(null)
    setIsPolling(true)
    pollStartRef.current = Date.now()
    pollingRef.current = setInterval(async () => {
      if (Date.now() - pollStartRef.current > 5 * 60 * 1000) { stopPolling(); return }
      try {
        const result = await pollCallResult(callId)
        if (result.status === 'completed') { setCallWebhookResult(result); stopPolling() }
      } catch { /* continue */ }
    }, 5000)
  }, [stopPolling])

  useEffect(() => () => stopPolling(), [stopPolling])

  const handleTriggerCall = useCallback(async () => {
    if (!callPhoneNumber.trim()) return
    setCallStatus('calling')
    setCallResult(null)
    const primaryAlertName = alerts[0]?.alert_name || 'long_stoppage'
    const category = ALERT_TO_CATEGORY[primaryAlertName] || 'long_stoppages'
    const result = await triggerAiCall({
      name: callName.trim() || 'Driver',
      mobileNumber: callPhoneNumber.trim(),
      category,
      vehicleNo: tracking?.vehicleNumber || vehicleNo || '',
      journeyId: tracking?.journeyId || journeyId || '',
      transporterName: tracking?.transporterName || '',
      exceptionType: ALERT_LABELS[primaryAlertName] || 'Alert',
      location: tracking?.lastKnownLocation || '',
      vehicleType: '',
    })
    setCallResult(result)
    setCallStatus(result.success ? 'success' : 'error')
    if (result.success && result.callId) startPolling(result.callId)
  }, [callName, callPhoneNumber, tracking, alerts, vehicleNo, journeyId, startPolling])

  const resetCallState = useCallback(() => {
    setCallStatus('idle')
    setCallResult(null)
    setCallName('')
    setCallPhoneNumber('')
    setShowCallPanel(false)
    setCallWebhookResult(null)
    stopPolling()
  }, [stopPolling])

  const displayVehicle = tracking?.vehicleNumber || vehicleNo || '—'

  // Compute journey narrative
  const journeyNarrative = useMemo(() => {
    if (!tracking) return null

    const distPct = tracking.totalDistance > 0
      ? Math.round((tracking.distanceCovered / tracking.totalDistance) * 100)
      : 0
    const origin = tracking.stops.find(s => s.journey_stop_type === 'origin')
    const destination = tracking.stops.find(s => s.journey_stop_type === 'destination')
    const viaStops = tracking.stops.filter(s => s.journey_stop_type === 'via')
    const statusLabel = JOURNEY_STATUS_LABEL[tracking.journeyStatus] ?? tracking.journeyStatus
    const isDelayed = tracking.delayMinutes != null && tracking.delayMinutes > 0
    const trackingStrengthLabel = tracking.trackingStrength != null
      ? tracking.trackingStrength >= 80 ? 'Strong' : tracking.trackingStrength >= 40 ? 'Moderate' : 'Weak'
      : null

    return { distPct, origin, destination, viaStops, statusLabel, isDelayed, trackingStrengthLabel }
  }, [tracking])

  // Split alerts into active and resolved
  const activeAlerts = useMemo(() =>
    alerts.filter(a => a.alert_status === 'IN_PROGRESS'),
    [alerts]
  )
  // Agent data for each alert: transaction details + workflow trail
  const [agentData, setAgentData] = useState<Record<string, AlertAgentData | null>>({})
  const [loadingTxns, setLoadingTxns] = useState<Set<string>>(new Set())
  const [expandedAlertTxn, setExpandedAlertTxn] = useState<Set<string>>(new Set())
  const [alertSearch, setAlertSearch] = useState('')
  const [alertStatusFilter, setAlertStatusFilter] = useState<'all' | 'active' | 'resolved'>('all')

  const toggleAlertTransaction = useCallback((alertId: string) => {
    setExpandedAlertTxn(prev => {
      const next = new Set(prev)
      if (next.has(alertId)) {
        next.delete(alertId)
      } else {
        next.add(alertId)
        // Fetch if not already loaded
        if (!(alertId in agentData)) {
          setLoadingTxns(p => new Set(p).add(alertId))
          fetchAlertAgentData(alertId).then(data => {
            setAgentData(p => ({ ...p, [alertId]: data }))
            setLoadingTxns(p => { const n = new Set(p); n.delete(alertId); return n })
          })
        }
      }
      return next
    })
  }, [agentData])

  // Reset state when overlay closes or vehicle changes
  useEffect(() => {
    if (!isOpen) {
      setAgentData({})
      setLoadingTxns(new Set())
      setExpandedAlertTxn(new Set())
    }
  }, [isOpen, vehicleNo])

  // Tab state: default to AI Agent tab when alerts exist
  const [activeTab, setActiveTab] = useState<'agent' | 'alerts' | 'journey'>('agent')
  const hasAlerts = alerts.length > 0
  const filteredAlerts = useMemo(() => {
    const query = alertSearch.trim().toLowerCase()
    const matches = alerts.filter((alert) => {
      if (alertStatusFilter === 'active' && alert.alert_status !== 'IN_PROGRESS') return false
      if (alertStatusFilter === 'resolved' && alert.alert_status === 'IN_PROGRESS') return false
      if (!query) return true
      const haystack = [
        formatAlertName(alert.alert_name),
        alert.alert_display_text,
        alert.alert_start_location,
        alert.alert_current_location,
      ].filter(Boolean).join(' ').toLowerCase()
      return haystack.includes(query)
    })
    return [...matches].sort((a, b) => {
      const aRank = a.alert_status === 'IN_PROGRESS' ? 0 : 1
      const bRank = b.alert_status === 'IN_PROGRESS' ? 0 : 1
      return aRank - bRank
    })
  }, [alerts, alertSearch, alertStatusFilter])

  // Auto-switch to AI Agent tab when new alerts arrive
  useEffect(() => {
    if (hasAlerts) setActiveTab('agent')
    else setActiveTab('journey')
  }, [hasAlerts, vehicleNo])

  useEffect(() => {
    setAlertSearch('')
    setAlertStatusFilter('all')
  }, [vehicleNo, journeyId])

  // Auto-fetch agent data for all alerts when agent tab is active
  useEffect(() => {
    if (activeTab !== 'agent' || !isOpen || alerts.length === 0) return
    alerts.forEach(alert => {
      if (!(alert.alert_id in agentData) && !loadingTxns.has(alert.alert_id)) {
        setLoadingTxns(p => new Set(p).add(alert.alert_id))
        fetchAlertAgentData(alert.alert_id).then(data => {
          setAgentData(p => ({ ...p, [alert.alert_id]: data }))
          setLoadingTxns(p => { const n = new Set(p); n.delete(alert.alert_id); return n })
        })
      }
    })
  }, [activeTab, isOpen, alerts, agentData, loadingTxns])

  if (!tracking && !vehicleNo && !journeyId) return null

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      height: '100%',
      background: 'var(--bg-primary)',
      borderLeft: '1px solid var(--border-primary)',
    }}>
      {/* ── Header — vehicle number + View details + close ── */}
      <div style={{
        padding: 'var(--spacing-x4) var(--spacing-x5)',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--spacing-x3)',
      }}>
        <h3 style={{
          margin: 0, fontSize: 'var(--font-size-md-rem)', fontWeight: 700,
          color: T.text, lineHeight: 1.3, flex: 1, minWidth: 0,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {displayVehicle}
        </h3>
        <div style={{ display: 'flex', gap: 'var(--spacing-x2)', flexShrink: 0, alignItems: 'center' }}>
          <button type="button" style={{
            padding: 'var(--spacing-x1) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-primary)', background: 'transparent',
            color: T.text, fontSize: 'var(--font-size-sm-rem)', fontWeight: 500, cursor: 'pointer',
          }}>
            View details
          </button>
          <button type="button" onClick={() => { onClose(); resetCallState() }} style={{
            width: 32, height: 32, borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-primary)', background: 'transparent',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: T.textMd,
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>


      {/* ── Tab Bar ── */}
      <div style={{
        display: 'flex', gap: 0, padding: '0 var(--spacing-x6)',
        borderBottom: '1px solid var(--border-secondary)',
        flexShrink: 0,
      }}>
        {/* AI Agent Tab */}
        <button
          type="button"
          onClick={() => setActiveTab('agent')}
          style={{
            flex: 1, padding: 'var(--spacing-x2) 0', border: 'none', cursor: 'pointer',
            background: 'transparent',
            borderBottom: activeTab === 'agent' ? `2px solid ${T.warn}` : '2px solid transparent',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-x1)',
            transition: 'all 0.2s',
          }}
        >
          <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.warn }}>✦</span>
          <span style={{
            fontSize: 'var(--font-size-xs-rem)', fontWeight: 600,
            color: activeTab === 'agent' ? T.warn : T.textDim,
          }}>
            Sentry
          </span>
          {activeAlerts.length > 0 && (
            <span style={{
              width: 6, height: 6, borderRadius: '50%',
              background: T.warn,
              boxShadow: `0 0 6px color-mix(in srgb, ${T.warn} 60%, transparent)`,
              animation: 'exc-call-pulse 2s ease-in-out infinite',
            }} />
          )}
        </button>

        {/* Alerts Tab */}
        <button
          type="button"
          onClick={() => setActiveTab('alerts')}
          style={{
            flex: 1, padding: 'var(--spacing-x2) 0', border: 'none', cursor: 'pointer',
            background: 'transparent',
            borderBottom: activeTab === 'alerts' ? `2px solid ${T.critical}` : '2px solid transparent',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-x1)',
            transition: 'all 0.2s',
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={activeTab === 'alerts' ? T.critical : 'var(--tertiary)'} strokeWidth="2" strokeLinecap="round">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span style={{
            fontSize: 'var(--font-size-xs-rem)', fontWeight: 600,
            color: activeTab === 'alerts' ? T.critical : 'var(--tertiary)',
          }}>
            Alerts
          </span>
          {alerts.length > 0 && (
            <span style={{
              fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '1px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
              background: activeTab === 'alerts' ? 'rgba(239,68,68,0.15)' : 'var(--border-secondary)',
              color: activeTab === 'alerts' ? T.critical : 'var(--tertiary)',
            }}>
              {alerts.length}
            </span>
          )}
        </button>

        {/* Journey Tab */}
        <button
          type="button"
          onClick={() => setActiveTab('journey')}
          style={{
            flex: 1, padding: 'var(--spacing-x2) 0', border: 'none', cursor: 'pointer',
            background: 'transparent',
            borderBottom: activeTab === 'journey' ? `2px solid ${T.accent}` : '2px solid transparent',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-x1)',
            transition: 'all 0.2s',
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={activeTab === 'journey' ? T.accent : T.textDim} strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="10" /><polyline points="12,6 12,12 16,14" />
          </svg>
          <span style={{
            fontSize: 'var(--font-size-xs-rem)', fontWeight: 600,
            color: activeTab === 'journey' ? T.accent : T.textDim,
          }}>
            Journey
          </span>
        </button>
      </div>

      {/* ── Scrollable content ── */}
      <div className="exc-scrollbar" style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
        <div style={{ padding: 'var(--spacing-x4) var(--spacing-x6)', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x4)' }}>

        {/* ══════════ AI AGENT TAB ══════════ */}
        {activeTab === 'agent' && (
          <>
          {/* ── Compact Agent Status Banner (only alerts with workflows) ── */}
          {(() => {
            const wfAlerts = alerts.filter(a => agentData[a.alert_id]?.workflow || loadingTxns.has(a.alert_id))
            const wfActive = wfAlerts.filter(a => a.alert_status === 'IN_PROGRESS' && agentData[a.alert_id]?.workflow)
            if (wfAlerts.length === 0) return null
            return (
              <div style={{
                borderRadius: 'var(--radius-lg)',
                background: 'linear-gradient(135deg, rgba(254,142,17,0.08), rgba(254,142,17,0.03))',
                border: `1px solid ${AI.accentBorder}`,
                padding: 'var(--spacing-x3) var(--spacing-x3)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
                  <div style={{
                    width: 7, height: 7, borderRadius: '50%',
                    background: wfActive.length > 0 ? AI.accent : T.success,
                    boxShadow: wfActive.length > 0 ? `0 0 8px color-mix(in srgb, ${AI.accent} 50%, transparent)` : 'none',
                    animation: wfActive.length > 0 ? 'exc-call-pulse 2s ease-in-out infinite' : 'none',
                    flexShrink: 0,
                  }} />
                  <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, color: wfActive.length > 0 ? AI.accent : T.success, letterSpacing: '0.02em' }}>
                    {wfActive.length > 0
                      ? `${wfActive.length} Active`
                      : 'All Resolved'}
                  </span>
                  <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.35)', marginLeft: 'auto' }}>
                    {wfAlerts.length} alert{wfAlerts.length !== 1 ? 's' : ''} tracked
                  </span>
                </div>

                {/* Compact pill list of active alerts with workflows */}
                {wfActive.length > 0 && (
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 'var(--spacing-x2)' }}>
                    {wfActive.map((alert) => {
                      const wf = agentData[alert.alert_id]?.workflow
                      const currentStage = wf?.in_progress_stages?.[0]
                      const stepLabel = currentStage?.display_name || wf?.status_message || ''
                      return (
                        <span key={alert.alert_id} style={{
                          fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '3px var(--spacing-x2)', borderRadius: 'var(--radius-sm)',
                          background: 'color-mix(in srgb, var(--warning-light) 70%, var(--bg-primary))',
                          border: '1px solid color-mix(in srgb, var(--warning) 18%, var(--border-secondary))',
                          color: T.textMd,
                          whiteSpace: 'nowrap',
                        }}>
                          {formatAlertName(alert.alert_name)}
                          {stepLabel && (
                            <span style={{ color: T.textDim, fontWeight: 400, marginLeft: 'var(--spacing-x1)' }}>
                              · {stepLabel}
                            </span>
                          )}
                        </span>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })()}

          {/* ── Agent Activity Timelines (only for alerts with workflow data or loading) ── */}
          {alerts.map((alert) => {
            const data = agentData[alert.alert_id]
            const wf = data?.workflow
            const txn = data?.transaction
            const isLoadingTxn = loadingTxns.has(alert.alert_id)
            const isActive = alert.alert_status === 'IN_PROGRESS'

            // Only show alerts that have a workflow or are still loading
            if (!isLoadingTxn && !wf) return null

            return (
              <div key={alert.alert_id} style={{
                borderRadius: 'var(--radius-lg)',
                background: 'rgba(254,142,17,0.04)',
                border: `1px solid ${isActive ? AI.accentBorder : 'var(--border-secondary)'}`,
                overflow: 'hidden',
              }}>
                {/* Alert context header */}
                <div style={{
                  padding: 'var(--spacing-x2) var(--spacing-x3)',
                  display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)',
                  borderBottom: `1px solid ${isActive ? 'rgba(254,142,17,0.12)' : 'var(--border-secondary)'}`,
                }}>
                  <span style={{ fontSize: 'var(--font-size-xs-rem)', color: AI.accent }}>✦</span>
                  <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.85)', flex: 1 }}>
                    {wf?.workflow_name || formatAlertName(alert.alert_name)}
                  </span>
                  {wf && (
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, color: 'var(--tertiary)', marginRight: 'var(--spacing-x1)',
                    }}>
                      {wf.summary.completed_steps}/{wf.summary.total_steps}
                    </span>
                  )}
                  {isActive ? (
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                      background: AI.accentDim, color: AI.accent,
                      textTransform: 'uppercase', letterSpacing: '0.04em',
                    }}>
                      Working
                    </span>
                  ) : (
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                      background: 'rgba(34,197,94,0.12)', color: T.success,
                      textTransform: 'uppercase', letterSpacing: '0.04em',
                    }}>
                      Resolved
                    </span>
                  )}
                </div>

                {/* Workflow timeline or transaction summary */}
                {isLoadingTxn ? (
                  <div style={{ padding: 'var(--spacing-x4)', display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
                    <div style={{
                      width: 14, height: 14, borderRadius: '50%',
                      border: `2px solid ${AI.accent}`,
                      borderTopColor: 'transparent',
                      animation: 'exc-spin 0.8s linear infinite',
                    }} />
                    <span style={{ fontSize: 'var(--font-size-xs-rem)', color: AI.accent, fontWeight: 500 }}>Loading...</span>
                  </div>
                ) : wf ? (
                  <WorkflowPanel workflow={wf} />
                ) : txn ? (
                  <TransactionSummary transaction={txn} />
                ) : null}
              </div>
            )
          })}

          {/* ── AI Call Section ── */}
          <AiCallSection
            showCallPanel={showCallPanel}
            setShowCallPanel={setShowCallPanel}
            callName={callName}
            setCallName={setCallName}
            callPhoneNumber={callPhoneNumber}
            setCallPhoneNumber={setCallPhoneNumber}
            callStatus={callStatus}
            callResult={callResult}
            callWebhookResult={callWebhookResult}
            isPolling={isPolling}
            handleTriggerCall={handleTriggerCall}
            resetCallState={resetCallState}
            driverPhone={tracking?.driverPhone || ''}
            alertCategory={ALERT_TO_CATEGORY[alerts[0]?.alert_name] || 'long_stoppages'}
          />

          {/* Empty state when no alerts */}
          {alerts.length === 0 && !agentActions?.length && (
            <div style={{
              padding: '32px var(--spacing-x4)',
              textAlign: 'center',
            }}>
              <div style={{ fontSize: 28, marginBottom: 'var(--spacing-x2)', opacity: 0.3 }}>✦</div>
              <div style={{ fontSize: 'var(--font-size-sm-rem)', color: 'var(--tertiary)', fontWeight: 500 }}>
                No active agents on this journey
              </div>
              <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.25)', marginTop: 'var(--spacing-x1)' }}>
                AI agents will activate when alerts are triggered
              </div>
            </div>
          )}
          </>
        )}

        {/* ══════════ ALERTS TAB ══════════ */}
        {activeTab === 'alerts' && (
          <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>
            <div style={{ display: 'flex', gap: 'var(--spacing-x2)', alignItems: 'center' }}>
              <div style={{
                flex: 1,
                height: 32,
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-primary)',
                background: 'var(--bg-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--spacing-x2)',
                padding: '0 var(--spacing-x3)',
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--tertiary)" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  value={alertSearch}
                  onChange={(e) => setAlertSearch(e.target.value)}
                  placeholder="Search Alerts"
                  style={{
                    flex: 1,
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    color: T.text,
                    fontSize: 'var(--font-size-sm-rem)',
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => setAlertStatusFilter((prev) => prev === 'all' ? 'active' : prev === 'active' ? 'resolved' : 'all')}
                title={`Filter: ${alertStatusFilter}`}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-primary)',
                  background: alertStatusFilter === 'all' ? 'var(--bg-primary)' : 'var(--bg-secondary)',
                  color: alertStatusFilter === 'resolved' ? T.success : alertStatusFilter === 'active' ? T.critical : T.textDim,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
              </button>
            </div>

            {filteredAlerts.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>
                {filteredAlerts.map((alert) => (
                  <AlertCard
                    key={alert.alert_id}
                    alert={alert}
                    tracking={tracking}
                    isHovered={hoveredAlertId === alert.alert_id}
                    isExpanded={expandedAlertTxn.has(alert.alert_id)}
                    onHover={onAlertHover}
                    onToggleExpand={toggleAlertTransaction}
                  />
                ))}
              </div>
            )}

          {/* Empty state */}
          {filteredAlerts.length === 0 && (
            <div style={{ padding: '32px var(--spacing-x4)', textAlign: 'center' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--border-primary)" strokeWidth="1.5" strokeLinecap="round" style={{ marginBottom: 'var(--spacing-x2)' }}>
                <path d="M22 11.08V12a10 10 0 11-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
              </svg>
              <div style={{ fontSize: 'var(--font-size-sm-rem)', color: 'var(--tertiary)', fontWeight: 500 }}>
                {alerts.length === 0 ? 'No alerts on this journey' : 'No alerts match this search'}
              </div>
            </div>
          )}
          </div>
          </>
        )}

        {/* ══════════ JOURNEY TAB ══════════ */}
        {activeTab === 'journey' && (
          <>
          {/* ── Key Metrics Grid ── */}
          {tracking && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--spacing-x2)' }}>
                <MetricCard
                  icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.accent} strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10" /><polyline points="12,6 12,12 16,14" /></svg>}
                  label="ETA"
                  value={formatDateTime(tracking.eta)}
                  color={T.text}
                />
                <MetricCard
                  icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.warn} strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10" /><polyline points="12,6 12,12 16,14" /></svg>}
                  label="STA"
                  value={formatDateTime(tracking.sta)}
                  color={T.text}
                />
                <MetricCard
                  icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={journeyNarrative?.isDelayed ? T.critical : T.success} strokeWidth="2" strokeLinecap="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg>}
                  label="Delay"
                  value={tracking.delayMinutes != null && tracking.delayMinutes > 0 ? formatDuration(tracking.delayMinutes) : 'On time'}
                  color={journeyNarrative?.isDelayed ? T.critical : T.success}
                />
                <MetricCard
                  icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.accent} strokeWidth="2" strokeLinecap="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14,2 14,8 20,8" /></svg>}
                  label="Drops"
                  value={`${tracking.dropsCompleted}/${tracking.totalDrops}`}
                  color={T.text}
                />
                <MetricCard
                  icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.accent} strokeWidth="2" strokeLinecap="round"><polyline points="22,12 18,12 15,21 9,3 6,12 2,12" /></svg>}
                  label="Distance Covered"
                  value={formatDistance(tracking.distanceCovered)}
                  color={T.text}
                />
                <MetricCard
                  icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="2" strokeLinecap="round"><path d="M12 22s-8-4.5-8-11.8A8 8 0 0112 2a8 8 0 018 8.2c0 7.3-8 11.8-8 11.8z" /><circle cx="12" cy="10" r="3" /></svg>}
                  label="TruePath Distance"
                  value={truePathDistanceKm != null ? formatDistance(truePathDistanceKm) : '—'}
                  color={T.blue}
                />
              </div>
            </>
          )}

          {/* ── Vehicle & Driver Info ── */}
          <SectionLabel>Vehicle & Driver</SectionLabel>
          <div style={{
            borderRadius: 'var(--radius-lg)',
            background: T.card,
            border: `1px solid ${T.cardBorder}`,
            overflow: 'hidden',
          }}>
            <InfoRow label="Vehicle No." value={displayVehicle} />
            <InfoRow label="Driver" value={tracking?.driverName} />
            <InfoRow label="Driver Phone" value={tracking?.driverPhone} />
            <InfoRow label="Transporter" value={tracking?.transporterName} />
            <InfoRow label="Truck Type" value={truckType} />
            <InfoRow label="Last Location" value={tracking?.lastKnownLocation} />
            {tracking?.pingSource && <InfoRow label="Tracking Source" value={tracking.pingSource} />}
            {journeyNarrative?.trackingStrengthLabel && (
              <InfoRow
                label="Signal Strength"
                value={journeyNarrative.trackingStrengthLabel}
                valueColor={
                  journeyNarrative.trackingStrengthLabel === 'Strong' ? T.success
                    : journeyNarrative.trackingStrengthLabel === 'Moderate' ? T.warn
                    : T.critical
                }
                trailing={
                  tracking?.trackingStrength != null ? (
                    <div style={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
                      {[1, 2, 3, 4].map(i => (
                        <div key={i} style={{
                          width: 3,
                          height: 4 + i * 3,
                          borderRadius: 1,
                          background: (tracking.trackingStrength ?? 0) >= i * 25
                            ? (journeyNarrative.trackingStrengthLabel === 'Strong' ? T.success : journeyNarrative.trackingStrengthLabel === 'Moderate' ? T.warn : T.critical)
                            : 'var(--border-secondary)',
                        }} />
                      ))}
                    </div>
                  ) : undefined
                }
              />
            )}
          </div>

          {/* ── Route Stops Timeline ── */}
          {tracking && tracking.stops.length > 0 && (
            <>
              <SectionLabel>Route Timeline</SectionLabel>
              <div style={{
                borderRadius: 'var(--radius-lg)',
                background: T.card,
                border: `1px solid ${T.cardBorder}`,
                padding: 'var(--spacing-x4) var(--spacing-x4)',
              }}>
                {tracking.stops.map((stop, idx) => (
                  <StopTimelineItem
                    key={idx}
                    stop={stop}
                    isFirst={idx === 0}
                    isLast={idx === tracking.stops.length - 1}
                  />
                ))}
              </div>
            </>
          )}

          {/* ── Replay Controls ── */}
          {(isReplaying || onReplayPlayPause) && (
            <div style={{
              padding: 'var(--spacing-x3) var(--spacing-x4)',
              borderRadius: 'var(--radius-lg)',
              background: T.card,
              border: `1px solid ${T.cardBorder}`,
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--spacing-x2)',
            }}>
              {onReplayPlayPause && (
                <button type="button" onClick={onReplayPlayPause} style={{
                  width: 32, height: 32, borderRadius: '50%', border: 'none',
                  background: T.accentDim, color: T.accent, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {isReplayPaused || !isReplaying ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21" /></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
                  )}
                </button>
              )}
              {onReplayStop && isReplaying && (
                <button type="button" onClick={onReplayStop} style={{
                  width: 32, height: 32, borderRadius: '50%', border: 'none',
                  background: T.criticalDim, color: T.critical, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="2" /></svg>
                </button>
              )}
              <span style={{ fontSize: 'var(--font-size-sm-rem)', color: T.textMd, flex: 1, fontWeight: 500 }}>
                {isReplaying ? (isReplayPaused ? 'Paused' : 'Replaying journey...') : 'Replay path'}
              </span>
              {onFollowToggle && isReplaying && (
                <button type="button" onClick={onFollowToggle} style={{
                  fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: 'var(--spacing-x1) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
                  border: `1px solid ${isFollowingReplay ? 'rgba(129,140,248,0.3)' : T.cardBorder}`,
                  background: isFollowingReplay ? T.accentDim : 'transparent',
                  color: isFollowingReplay ? T.accent : T.textDim,
                  cursor: 'pointer',
                }}>
                  Follow
                </button>
              )}
            </div>
          )}

          {/* ── Loading shimmer when no data yet ── */}
          {!tracking && !agentActions?.length && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)' }}>
              {[1, 2, 3, 4].map(i => (
                <div key={i} style={{
                  height: i === 1 ? 80 : 48, borderRadius: 'var(--radius-lg)',
                  background: 'linear-gradient(90deg, var(--border-secondary) 25%, rgba(255,255,255,0.05) 50%, var(--border-secondary) 75%)',
                  backgroundSize: '200% 100%',
                  animation: 'exc-shimmer 1.5s ease-in-out infinite',
                }} />
              ))}
            </div>
          )}
          </>
        )}

        </div>
      </div>

      <style>{`
        @keyframes exc-shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        @keyframes exc-spin { to { transform: rotate(360deg); } }
        @keyframes exc-call-pulse { 0%, 100% { opacity: 0.4; transform: scale(1); } 50% { opacity: 1; transform: scale(1.15); } }
        @keyframes exc-call-dot { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }
      `}</style>

    </div>
  )
}

/* ── Sub-components ── */

/* AI Agent accent colors */
const AI = {
  accent: 'var(--warning)',
  accentDim: 'color-mix(in srgb, var(--warning-light) 72%, transparent)',
  accentBorder: 'color-mix(in srgb, var(--warning) 25%, transparent)',
  accentGlow: 'color-mix(in srgb, var(--warning) 15%, transparent)',
} as const

function AlertCard({
  alert,
  tracking,
  isHovered,
  isExpanded,
  onHover,
  onToggleExpand,
}: {
  alert: JourneyAlert
  tracking: JourneyTrackingDetails | null
  isHovered: boolean
  isExpanded: boolean
  onHover?: (id: string | null) => void
  onToggleExpand: (id: string) => void
}) {
  const isActive = alert.alert_status === 'IN_PROGRESS'
  const chipLabel = inferSeverityLabel(alert)
  const chipColor = isActive ? T.critical : '#0B84FF'
  const chipBg = isActive
    ? 'color-mix(in srgb, var(--critical-light) 68%, var(--bg-primary))'
    : 'color-mix(in srgb, #DCEBFF 72%, var(--bg-primary))'
  const cardBorder = isHovered ? '1px solid var(--border-primary)' : '1px solid var(--border-secondary)'
  const title = buildAlertTitle(alert, tracking)
  const description = buildAlertDescription(alert)
  const rightMeta = tracking ? formatDelayLabel(tracking.delayMinutes) : (alert.alert_duration > 0 ? formatDuration(alert.alert_duration) : '—')
  const currentLocation = alert.alert_current_location || tracking?.lastKnownLocation || alert.alert_start_location || '—'
  const startLocation = alert.alert_start_location || '—'
  const distanceTravelled = extractDistanceFromAlert(alert, tracking) || formatDistance(tracking?.distanceCovered)
  const collapsedRows = alert.alert_name === 'route_deviation'
    ? [
        { label: 'Distance Travelled', value: distanceTravelled },
        { label: 'Current Location', value: currentLocation, isLink: currentLocation !== '—' },
      ]
    : [
        { label: 'Start time', value: formatShortDateTime(alert.alert_start_time) },
        { label: 'Current Location', value: currentLocation, isLink: currentLocation !== '—' },
      ]
  const expandedRows = [
    { label: 'Start Time', value: formatShortDateTime(alert.alert_start_time) },
    { label: 'End time', value: isActive ? '-' : '—' },
    { label: 'Duration', value: alert.alert_duration > 0 ? formatDuration(alert.alert_duration) : '—' },
    ...(alert.alert_name === 'route_deviation' ? [{ label: 'Distance Travelled', value: distanceTravelled }] : []),
    { label: 'Start Location', value: startLocation, isLink: startLocation !== '—' },
    { label: 'Current Location', value: currentLocation, isLink: currentLocation !== '—' },
  ]
  const detailRows = isExpanded ? expandedRows : collapsedRows

  return (
    <div
      onMouseEnter={() => onHover?.(alert.alert_id)}
      onMouseLeave={() => onHover?.(null)}
      style={{
        borderRadius: 'var(--radius-lg)',
        background: 'var(--bg-primary)',
        border: cardBorder,
        transition: 'all 0.15s ease-out',
        transform: isHovered ? 'translateY(-1px)' : 'none',
        boxShadow: isHovered ? '0 8px 24px color-mix(in srgb, var(--primary) 10%, transparent)' : 'none',
        overflow: 'hidden',
      }}
    >
      <div style={{ padding: 'var(--spacing-x3) var(--spacing-x3) var(--spacing-x2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x3)' }}>
          <span style={{
            padding: '2px var(--spacing-x2)',
            borderRadius: 'var(--radius-sm)',
            background: chipBg,
            color: chipColor,
            fontSize: 'var(--font-size-xs-rem)',
            fontWeight: 600,
            lineHeight: 1.4,
          }}>
            {chipLabel}
          </span>
          <span style={{ marginLeft: 'auto', fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, color: T.critical }}>
            {rightMeta}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x2)' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={isActive ? T.critical : T.textDim} strokeWidth="1.8" strokeLinecap="round" style={{ marginTop: 2, flexShrink: 0 }}>
            {isActive ? (
              <>
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
              </>
            ) : (
              <>
                <path d="M4 12c2.5 0 4-2 6.5-2s4 2 6.5 2 4-2 6.5-2" />
                <path d="M4 12c2.5 0 4 2 6.5 2s4-2 6.5-2 4 2 6.5 2" />
              </>
            )}
          </svg>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: T.text, lineHeight: 1.4 }}>
              {title}
            </div>
          </div>
        </div>

        <p style={{
          fontSize: 'var(--font-size-xs-rem)',
          color: T.textMd,
          margin: 0,
          lineHeight: 1.55,
        }}>
          {description}
        </p>

        <div style={{
          marginTop: 'var(--spacing-x3)',
          borderRadius: 'var(--radius-md)',
          background: 'color-mix(in srgb, var(--bg-secondary) 74%, var(--bg-primary))',
          overflow: 'hidden',
        }}>
          {detailRows.map((row, index) => (
            <div key={`${row.label}-${index}`} style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.1fr)',
              gap: 'var(--spacing-x3)',
              alignItems: 'center',
              padding: '10px var(--spacing-x3)',
              borderTop: index === 0 ? 'none' : '1px solid var(--border-secondary)',
            }}>
              <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textMd }}>
                {row.label}
              </span>
              <span style={{
                fontSize: 'var(--font-size-xs-rem)',
                color: row.isLink ? '#0B84FF' : T.text,
                textAlign: 'left',
                justifySelf: 'start',
                wordBreak: 'break-word',
              }}>
                {row.value}
                {row.isLink && row.value !== '—' && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ marginLeft: 6, verticalAlign: 'middle' }}>
                    <path d="M12 5l7 7-7 7" />
                    <path d="M5 12h14" />
                  </svg>
                )}
              </span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onToggleExpand(alert.alert_id)}
          style={{
            marginTop: 'var(--spacing-x2)',
            padding: 0,
            border: 'none',
            background: 'transparent',
            color: T.text,
            fontSize: 'var(--font-size-sm-rem)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 'var(--spacing-x1)',
          }}
        >
          {isExpanded ? 'View less' : 'View more'}
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
          >
            <polyline points="6,9 12,15 18,9" />
          </svg>
        </button>
      </div>
    </div>
  )
}

function WorkflowPanel({ workflow }: { workflow: WorkflowExecution }) {
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set())

  const toggle = useCallback((key: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })
  }, [])

  // Deduplicate stages: for the same escalation level, keep only the most advanced status
  // (COMPLETED > IN_PROGRESS > PENDING). Merge data from both entries.
  const steps = useMemo(() => {
    const result: Array<{
      id: string
      title: string
      timestamp: number
      isAi: boolean
      isCompleted: boolean
      isCurrent: boolean
      isFailed: boolean
      severity: string
      stageType: string
      analysis?: WorkflowStage['analysis']
      transcript?: WorkflowStage['transcript']
      formResponse?: Record<string, unknown> | null
      formSchema?: Record<string, unknown> | null
      formSubmissionStatus?: string | null
      ticketResponse?: WorkflowStage['ticket_response']
    }> = []

    for (const esc of workflow.escalations) {
      // Group stages by stage name, pick the most informative one
      const stageMap = new Map<string, WorkflowStage>()
      for (const stage of esc.stages) {
        const existing = stageMap.get(stage.stage)
        if (!existing) {
          stageMap.set(stage.stage, stage)
        } else {
          // Prefer COMPLETED over IN_PROGRESS, merge rich data
          const merged: WorkflowStage = { ...(stage.status === 'COMPLETED' ? stage : existing) }
          // Carry forward transcript/form/ticket from whichever has it
          if (!merged.transcript && (existing.transcript || stage.transcript))
            merged.transcript = stage.transcript || existing.transcript
          if (!merged.form_response && (existing.form_response || stage.form_response))
            merged.form_response = stage.form_response || existing.form_response
          if (!merged.form_schema && (existing.form_schema || stage.form_schema))
            merged.form_schema = stage.form_schema || existing.form_schema
          if (!merged.form_submission_status && (existing.form_submission_status || stage.form_submission_status))
            merged.form_submission_status = stage.form_submission_status || existing.form_submission_status
          if (!merged.ticket_response && (existing.ticket_response || stage.ticket_response))
            merged.ticket_response = stage.ticket_response || existing.ticket_response
          if (!merged.analysis && (existing.analysis || stage.analysis))
            merged.analysis = stage.analysis || existing.analysis
          stageMap.set(stage.stage, merged)
        }
      }

      for (const stage of stageMap.values()) {
        const isCompleted = stage.status === 'COMPLETED'
        const isCurrent = stage.status === 'IN_PROGRESS'
        const isFailed = stage.status === 'FAILED' || stage.status === 'EXPIRED'

        const title = (stage.display_name || stage.stage)
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, (c: string) => c.toUpperCase())

        result.push({
          id: `${esc.escalation_level}-${stage.stage}`,
          title,
          timestamp: stage.processed_at || stage.created_at,
          isAi: stage.stage_type === 'SERVICE_TASK',
          isCompleted,
          isCurrent,
          isFailed,
          severity: stage.severity,
          stageType: stage.stage_type,
          analysis: stage.analysis ?? undefined,
          transcript: stage.transcript ?? undefined,
          formResponse: stage.form_response ?? undefined,
          formSchema: stage.form_schema ?? undefined,
          formSubmissionStatus: stage.form_submission_status ?? undefined,
          ticketResponse: stage.ticket_response ?? undefined,
        })
      }
    }

    return result
  }, [workflow.escalations])

  // Build a concise agent intelligence summary from the workflow data
  const agentSummary = useMemo(() => {
    // Collect all analysis entries, preferring later (more informed) stages
    const analyses: Array<{ llm_analysis?: string; reason?: string; severity?: string; auto_resolved?: boolean; confidence_score?: number }> = []
    for (const esc of workflow.escalations) {
      for (const stage of esc.stages) {
        if (stage.analysis?.llm_analysis || stage.analysis?.reason) {
          analyses.push(stage.analysis)
        }
      }
    }
    if (analyses.length === 0) return null

    // The most insightful analysis is typically the last one (post-call analysis)
    const bestAnalysis = analyses[analyses.length - 1]
    const initialAnalysis = analyses.length > 1 ? analyses[0] : null

    // Determine current resolution state
    const { completed_steps, total_steps, pending_steps } = workflow.summary
    const isResolved = bestAnalysis.auto_resolved === true
    const hasManagerIntervention = workflow.escalations.some(e => e.escalation_level === 'MANAGER_INTERVENTION')
    const hasDriverCall = workflow.escalations.some(e =>
      e.stages.some(s => s.transcript && s.transcript.length > 0)
    )
    const ticketClosed = workflow.escalations.some(e =>
      e.stages.some(s => s.ticket_response?.closed_at)
    )

    // Build summary lines
    const lines: string[] = []

    // Line 1: What the agent found (from best analysis)
    const finding = bestAnalysis.llm_analysis || bestAnalysis.reason || ''
    if (finding) {
      // Trim to ~2 sentences
      const sentences = finding.split(/(?<=[.!?])\s+/)
      lines.push(sentences.slice(0, 2).join(' '))
    }

    // Line 2: What action was taken
    if (hasDriverCall && hasManagerIntervention) {
      lines.push('Agent called the driver, analysed the response, and escalated to manager intervention.')
    } else if (hasDriverCall) {
      lines.push('Agent initiated an automated call to the driver to verify the situation.')
    } else if (hasManagerIntervention) {
      lines.push('Issue was escalated to manager intervention for manual review.')
    }

    // Line 3: Current outcome
    if (isResolved) {
      lines.push('Issue was auto-resolved by the agent with no human intervention needed.')
    } else if (ticketClosed) {
      lines.push(`Resolution complete — ticket closed. ${completed_steps}/${total_steps} steps finished.`)
    } else if (pending_steps > 0) {
      lines.push(`${completed_steps}/${total_steps} steps completed, ${pending_steps} pending.`)
    }

    return {
      lines,
      severity: bestAnalysis.severity || initialAnalysis?.severity || 'MEDIUM',
      confidence: bestAnalysis.confidence_score,
      isResolved,
    }
  }, [workflow.escalations, workflow.summary])

  return (
    <div style={{ padding: 'var(--spacing-x3) var(--spacing-x4)' }}>
      {/* ── Agent Intelligence Summary ── */}
      {agentSummary && (
        <div style={{
          marginBottom: 'var(--spacing-x4)', borderRadius: 'var(--radius-md)', padding: 'var(--spacing-x3) var(--spacing-x4)',
          background: 'linear-gradient(135deg, rgba(254,142,17,0.10) 0%, rgba(254,142,17,0.04) 100%)',
          border: '1px solid rgba(254,142,17,0.20)',
          position: 'relative', overflow: 'hidden',
        }}>
          {/* Subtle glow accent */}
          <div style={{
            position: 'absolute', top: -20, right: -20, width: 80, height: 80,
            borderRadius: '50%', background: 'rgba(254,142,17,0.08)', filter: 'blur(20px)',
            pointerEvents: 'none',
          }} />
          {/* Header row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x2)', position: 'relative' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={AI.accent} strokeWidth="2" strokeLinecap="round">
              <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
            </svg>
            <span style={{
              fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, color: AI.accent,
              textTransform: 'uppercase', letterSpacing: '0.06em',
            }}>
              Agent Summary
            </span>
            {agentSummary.severity && agentSummary.severity !== 'UNKNOWN' && (
              <span style={{
                fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                background: agentSummary.severity === 'HIGH' || agentSummary.severity === 'CRITICAL' ? 'rgba(239,68,68,0.12)' : 'rgba(251,191,36,0.12)',
                color: agentSummary.severity === 'HIGH' || agentSummary.severity === 'CRITICAL' ? T.critical : T.warn,
              }}>{agentSummary.severity}</span>
            )}
            {agentSummary.isResolved && (
              <span style={{
                fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                background: 'rgba(34,197,94,0.15)', color: T.success,
              }}>RESOLVED</span>
            )}
            {agentSummary.confidence != null && (
              <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'var(--tertiary)', marginLeft: 'auto' }}>
                {Math.round(agentSummary.confidence * 100)}% confidence
              </span>
            )}
          </div>
          {/* Summary lines */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)', position: 'relative' }}>
            {agentSummary.lines.map((line, i) => (
              <div key={i} style={{
                fontSize: 'var(--font-size-xs-rem)', lineHeight: 1.6,
                color: i === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.6)',
                fontWeight: i === 0 ? 500 : 400,
              }}>
                {line}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Progress summary bar */}
      {workflow.summary.total_steps > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x3)',
          padding: 'var(--spacing-x2) var(--spacing-x2)', borderRadius: 'var(--radius-md)',
          background: 'rgba(254,142,17,0.06)',
          border: '1px solid rgba(254,142,17,0.12)',
        }}>
          <div style={{
            flex: 1, height: 4, borderRadius: 2,
            background: 'var(--border-primary)',
            overflow: 'hidden',
          }}>
            <div style={{
              height: '100%', borderRadius: 2,
              background: AI.accent,
              width: `${(workflow.summary.completed_steps / workflow.summary.total_steps) * 100}%`,
              transition: 'width 0.3s ease',
            }} />
          </div>
          <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.5)', flexShrink: 0 }}>
            {workflow.summary.completed_steps}/{workflow.summary.total_steps}
          </span>
        </div>
      )}

      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1
        const hasTranscript = !!step.transcript?.length
        const hasForm = !!step.formResponse && Object.keys(step.formResponse).length > 0
        const hasTicket = !!step.ticketResponse?.ticket_id
        const hasAnalysis = !!step.analysis?.reason || !!step.analysis?.llm_analysis

        return (
          <div key={step.id} style={{ display: 'flex', gap: 'var(--spacing-x4)', alignItems: 'flex-start' }}>
            {/* ── Timeline rail ── */}
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              alignSelf: 'stretch', flexShrink: 0, width: 24,
            }}>
              <div style={{
                width: 24, height: 24, borderRadius: '50%', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: step.isCurrent ? 'transparent'
                  : step.isFailed ? T.critical
                  : step.isCompleted ? AI.accent
                  : 'var(--border-primary)',
                border: step.isCurrent ? `2px solid ${AI.accent}` : 'none',
                boxShadow: step.isCurrent ? `0 0 12px color-mix(in srgb, ${AI.accent} 40%, transparent)`
                  : step.isCompleted ? `0 0 8px color-mix(in srgb, ${AI.accent} 30%, transparent)` : 'none',
                boxSizing: 'border-box', position: 'relative',
              }}>
                {step.isCompleted && !step.isCurrent && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(0,0,0,0.8)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
                {step.isFailed && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="3" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                )}
                {step.isCurrent && (
                  <div style={{
                    width: 24, height: 24, borderRadius: '50%', position: 'absolute',
                    border: `2px solid ${AI.accent}`, borderTopColor: 'transparent',
                    animation: 'exc-spin 1.2s linear infinite', boxSizing: 'border-box',
                  }} />
                )}
              </div>
              {!isLast && (
                <div style={{
                  width: 2, flex: '1 0 0', minHeight: 16,
                  background: step.isCompleted ? AI.accent : step.isFailed ? T.critical : 'var(--border-primary)',
                }} />
              )}
            </div>

            {/* ── Step content ── */}
            <div style={{ flex: 1, minWidth: 0, paddingBottom: isLast ? 0 : 'var(--spacing-x5)' }}>
              {/* Header row: title + badges + timestamp */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
                  <span style={{
                    fontSize: 'var(--font-size-sm-rem)', fontWeight: 600,
                    color: step.isCurrent ? 'rgba(255,255,255,0.95)' : step.isFailed ? T.critical : 'rgba(255,255,255,0.85)',
                  }}>
                    {step.title}
                  </span>
                  {step.isAi ? (
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '1px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                      background: 'rgba(254,142,17,0.15)', color: AI.accent,
                    }}>AI</span>
                  ) : (
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '1px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                      background: 'var(--border-secondary)', color: 'var(--tertiary)',
                    }}>MANUAL</span>
                  )}
                  {step.severity && step.severity !== 'UNKNOWN' && (
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '1px 5px', borderRadius: 'var(--radius-sm)',
                      background: step.severity === 'HIGH' || step.severity === 'CRITICAL' ? 'rgba(239,68,68,0.12)' : 'rgba(251,191,36,0.12)',
                      color: step.severity === 'HIGH' || step.severity === 'CRITICAL' ? T.critical : T.warn,
                    }}>{step.severity}</span>
                  )}
                </div>
                <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.35)', flexShrink: 0 }}>
                  {formatTimestamp(step.timestamp)}
                </span>
              </div>

              {/* ── Analysis card ── */}
              {hasAnalysis && (
                <div style={{
                  marginTop: 'var(--spacing-x2)', borderRadius: 'var(--radius-md)',
                  background: step.analysis?.auto_resolved ? 'rgba(34,197,94,0.06)' : 'rgba(254,142,17,0.06)',
                  border: `1px solid ${step.analysis?.auto_resolved ? 'rgba(34,197,94,0.15)' : 'rgba(254,142,17,0.12)'}`,
                  padding: 'var(--spacing-x2) var(--spacing-x3)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)', marginBottom: 'var(--spacing-x2)' }}>
                    {step.analysis?.auto_resolved && (
                      <span style={{
                        fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                        background: 'rgba(34,197,94,0.15)', color: T.success,
                        textTransform: 'uppercase', letterSpacing: '0.04em',
                      }}>Auto-Resolved</span>
                    )}
                    {step.analysis?.status && !step.analysis?.auto_resolved && (
                      <span style={{
                        fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
                        background: 'rgba(254,142,17,0.12)', color: AI.accent,
                        textTransform: 'uppercase', letterSpacing: '0.04em',
                      }}>{step.analysis.status.replace(/_/g, ' ')}</span>
                    )}
                    {step.analysis?.severity && step.analysis.severity !== 'UNKNOWN' && (
                      <span style={{
                        fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '2px 5px', borderRadius: 'var(--radius-sm)',
                        background: step.analysis.severity === 'HIGH' || step.analysis.severity === 'CRITICAL' ? 'rgba(239,68,68,0.12)' : step.analysis.severity === 'LOW' ? 'rgba(107,114,128,0.12)' : 'rgba(251,191,36,0.12)',
                        color: step.analysis.severity === 'HIGH' || step.analysis.severity === 'CRITICAL' ? T.critical : step.analysis.severity === 'LOW' ? 'rgba(107,114,128,0.9)' : T.warn,
                      }}>{step.analysis.severity}</span>
                    )}
                    {step.analysis?.confidence_score != null && (
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'var(--tertiary)', marginLeft: 'auto' }}>
                        {Math.round(step.analysis.confidence_score * 100)}% confidence
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.7)', lineHeight: 1.5 }}>
                    {step.analysis?.llm_analysis || step.analysis?.reason}
                  </div>
                  {step.analysis?.risk_score != null && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', marginTop: 'var(--spacing-x2)' }}>
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--tertiary)', fontWeight: 500 }}>Risk</span>
                      <div style={{
                        flex: 1, height: 4, borderRadius: 2, maxWidth: 120,
                        background: 'var(--border-primary)', overflow: 'hidden',
                      }}>
                        <div style={{
                          height: '100%', borderRadius: 2,
                          width: `${Math.min(step.analysis.risk_score * 100, 100)}%`,
                          background: step.analysis.risk_score > 0.7 ? T.critical : step.analysis.risk_score > 0.4 ? T.warn : T.success,
                        }} />
                      </div>
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.5)' }}>
                        {(step.analysis.risk_score * 100).toFixed(0)}%
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* ── Transcript accordion ── */}
              {hasTranscript && (
                <AccordionSection
                  id={`${step.id}-transcript`}
                  icon={<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={AI.accent} strokeWidth="2" strokeLinecap="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>}
                  label={`Driver Call Transcript (${step.transcript!.length} messages)`}
                  isExpanded={expandedSections.has(`${step.id}-transcript`)}
                  onToggle={toggle}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)' }}>
                    {step.transcript!.map((msg, mi) => {
                      const isBot = !!msg.bot
                      const text = msg.bot || msg.user || ''
                      if (!text) return null
                      const time = msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''
                      return (
                        <div key={mi} style={{
                          display: 'flex', flexDirection: 'column', gap: 2,
                          alignItems: isBot ? 'flex-start' : 'flex-end',
                        }}>
                          <div style={{
                            maxWidth: '85%', padding: 'var(--spacing-x1) var(--spacing-x2)', borderRadius: 'var(--radius-md)',
                            background: isBot ? 'rgba(254,142,17,0.08)' : 'var(--border-secondary)',
                            border: `1px solid ${isBot ? 'rgba(254,142,17,0.15)' : 'var(--border-primary)'}`,
                          }}>
                            <div style={{
                              fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, marginBottom: 2,
                              color: isBot ? AI.accent : 'rgba(255,255,255,0.5)',
                              textTransform: 'uppercase', letterSpacing: '0.04em',
                            }}>
                              {isBot ? 'Agent' : 'Driver'}
                            </div>
                            <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                              {text}
                            </div>
                          </div>
                          {time && (
                            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.25)', padding: '0 var(--spacing-x1)' }}>{time}</span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </AccordionSection>
              )}

              {/* ── Form response accordion ── */}
              {hasForm && (
                <AccordionSection
                  id={`${step.id}-form`}
                  icon={<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={AI.accent} strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 12h6"/><path d="M9 8h6"/><path d="M9 16h3"/></svg>}
                  label={`Form Response${step.formSubmissionStatus ? ` — ${step.formSubmissionStatus}` : ''}`}
                  isExpanded={expandedSections.has(`${step.id}-form`)}
                  onToggle={toggle}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)' }}>
                    {Object.entries(step.formResponse!).map(([key, value]) => {
                      // Get field label from schema if available
                      const fields = (step.formSchema as any)?.fields ?? {}
                      const fieldDef = fields[key]
                      const label = fieldDef?.label || key.replace(/^fld_/, '').replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())
                      const displayValue = Array.isArray(value) ? value.join(', ') : String(value ?? '—')

                      return (
                        <div key={key} style={{
                          display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
                          padding: 'var(--spacing-x1) 0',
                          borderBottom: '1px solid var(--bg-secondary)',
                        }}>
                          <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.5)', fontWeight: 500 }}>{label}</span>
                          <span style={{
                            fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.85)', fontWeight: 600,
                            textAlign: 'right', maxWidth: '60%',
                          }}>{displayValue}</span>
                        </div>
                      )
                    })}
                  </div>
                </AccordionSection>
              )}

              {/* ── Ticket accordion ── */}
              {hasTicket && (
                <AccordionSection
                  id={`${step.id}-ticket`}
                  icon={<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={AI.accent} strokeWidth="2" strokeLinecap="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></svg>}
                  label={`Ticket #${step.ticketResponse!.ticket_id}`}
                  isExpanded={expandedSections.has(`${step.id}-ticket`)}
                  onToggle={toggle}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)' }}>
                    {step.ticketResponse?.sub_status_name && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.5)' }}>Status</span>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>{step.ticketResponse.sub_status_name}</span>
                      </div>
                    )}
                    {step.ticketResponse?.closed_by && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.5)' }}>Closed By</span>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>{step.ticketResponse.closed_by}</span>
                      </div>
                    )}
                    {step.ticketResponse?.closed_at && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.5)' }}>Closed At</span>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>{formatTimestamp(step.ticketResponse.closed_at)}</span>
                      </div>
                    )}
                    {step.ticketResponse?.remarks?.remarks && (
                      <div style={{
                        marginTop: 'var(--spacing-x1)', padding: 'var(--spacing-x1) var(--spacing-x2)', borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-secondary)',
                        fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.7)', lineHeight: 1.5, fontStyle: 'italic',
                      }}>
                        {step.ticketResponse.remarks.remarks}
                      </div>
                    )}
                    {step.ticketResponse?.trip_id && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.5)' }}>Trip ID</span>
                        <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, color: 'rgba(255,255,255,0.6)', fontFamily: 'monospace' }}>{step.ticketResponse.trip_id}</span>
                      </div>
                    )}
                    {step.ticketResponse?.ticket_url && (
                      <div style={{ marginTop: 'var(--spacing-x1)' }}>
                        <span style={{
                          fontSize: 'var(--font-size-xs-rem)', color: AI.accent, wordBreak: 'break-all',
                          cursor: 'pointer', textDecoration: 'underline',
                        }}
                          onClick={() => window.open(step.ticketResponse!.ticket_url!, '_blank')}
                        >
                          Open Ticket
                        </span>
                      </div>
                    )}
                  </div>
                </AccordionSection>
              )}
            </div>
          </div>
        )
      })}

      {/* Current status message */}
      {workflow.status_message && workflow.status === 'IN_PROGRESS' && (
        <div style={{
          marginTop: 'var(--spacing-x3)', padding: 'var(--spacing-x2) var(--spacing-x2)', borderRadius: 'var(--radius-md)',
          background: 'rgba(254,142,17,0.06)',
          border: '1px solid rgba(254,142,17,0.12)',
          fontSize: 'var(--font-size-xs-rem)', color: AI.accent, fontWeight: 500,
        }}>
          {workflow.status_message}
        </div>
      )}
    </div>
  )
}

/** Reusable accordion section for nested details within a workflow step */
function AccordionSection({
  id, icon, label, isExpanded, onToggle, children,
}: {
  id: string; icon: React.ReactNode; label: string; isExpanded: boolean
  onToggle: (id: string) => void; children: React.ReactNode
}) {
  return (
    <div style={{
      marginTop: 'var(--spacing-x2)', borderRadius: 'var(--radius-md)',
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid var(--border-primary)',
      overflow: 'hidden',
    }}>
      <div
        onClick={() => onToggle(id)}
        style={{
          padding: 'var(--spacing-x2) var(--spacing-x2)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          borderBottom: isExpanded ? '1px solid var(--border-secondary)' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)' }}>
          {icon}
          <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.7)' }}>{label}</span>
        </div>
        <svg
          width="10" height="10" viewBox="0 0 24 24" fill="none"
          stroke="var(--tertiary)" strokeWidth="2.5" strokeLinecap="round"
          style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
        >
          <polyline points="6,9 12,15 18,9" />
        </svg>
      </div>
      {isExpanded && (
        <div style={{ padding: 'var(--spacing-x2)', maxHeight: 400, overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
          {children}
        </div>
      )}
    </div>
  )
}

/** Format epoch ms timestamp to human-readable */
/** Shows transaction details when no workflow execution exists yet */
function TransactionSummary({ transaction: txn }: { transaction: import('../../data/alertTransactionService').AlertTransaction }) {
  const severityColor = txn.severity === 'HIGH' || txn.severity === 'CRITICAL' ? T.critical
    : txn.severity === 'MEDIUM' ? T.warn : 'rgba(255,255,255,0.5)'

  return (
    <div style={{ padding: 'var(--spacing-x3) var(--spacing-x4)' }}>
      {/* Transaction info */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x2)' }}>
        <span style={{
          fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
          background: txn.status === 'AUTO_RESOLVED' ? 'rgba(34,197,94,0.12)' : AI.accentDim,
          color: txn.status === 'AUTO_RESOLVED' ? T.success : AI.accent,
          textTransform: 'uppercase',
        }}>
          {txn.status.replace(/_/g, ' ')}
        </span>
        <span style={{
          fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '2px var(--spacing-x1)', borderRadius: 'var(--radius-sm)',
          background: `${severityColor}20`, color: severityColor,
        }}>
          {txn.severity}
        </span>
        {txn.alert_text && (
          <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.6)', flex: 1 }}>
            {txn.alert_text}
          </span>
        )}
      </div>

      {/* Procedural memory — escalation ladder */}
      {txn.procedural_memory.length > 0 && (
        <div style={{ marginTop: 'var(--spacing-x1)' }}>
          <div style={{
            fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.35)',
            textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 'var(--spacing-x2)',
          }}>
            Escalation Ladder
          </div>
          {txn.procedural_memory.map((state, idx) => {
            const isLast = idx === txn.procedural_memory.length - 1
            const isAi = state.owner.some(o => o.toLowerCase().includes('ai'))
            return (
              <div key={state.state_id} style={{ display: 'flex', gap: 'var(--spacing-x3)', alignItems: 'flex-start' }}>
                {/* Rail */}
                <div style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center',
                  alignSelf: 'stretch', flexShrink: 0, width: 20,
                }}>
                  <div style={{
                    width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'var(--border-secondary)',
                    border: `1.5px solid var(--border-primary)`,
                    fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, color: 'rgba(255,255,255,0.5)',
                  }}>
                    {state.state_id.replace('L', '')}
                  </div>
                  {!isLast && (
                    <div style={{ width: 1.5, flex: '1 0 0', minHeight: 12, background: 'var(--border-primary)' }} />
                  )}
                </div>
                {/* Content */}
                <div style={{ flex: 1, minWidth: 0, paddingBottom: isLast ? 0 : 'var(--spacing-x3)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)' }}>
                    <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'rgba(255,255,255,0.75)' }}>
                      {state.state_id}
                    </span>
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '1px 5px', borderRadius: 'var(--radius-sm)',
                      background: isAi ? 'rgba(254,142,17,0.15)' : 'var(--border-secondary)',
                      color: isAi ? AI.accent : 'var(--tertiary)',
                    }}>
                      {isAi ? 'AI' : state.owner[0] || 'Manual'}
                    </span>
                    <span style={{
                      fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, padding: '1px 5px', borderRadius: 'var(--radius-sm)',
                      background: state.priority === 'critical' ? 'rgba(239,68,68,0.12)'
                        : state.priority === 'high' ? 'rgba(255,108,25,0.12)'
                        : 'rgba(251,191,36,0.12)',
                      color: state.priority === 'critical' ? T.critical
                        : state.priority === 'high' ? T.warn
                        : '#FBBF24',
                      textTransform: 'capitalize',
                    }}>
                      {state.priority}
                    </span>
                  </div>
                  <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.45)', marginTop: 2 }}>
                    Trigger: {state.trigger_field.replace(/_/g, ' ')} ≥ {state.trigger_value} min
                    {state.actions.length > 0 && ` · ${state.actions.join(', ')}`}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Risk/Confidence */}
      {(txn.risk_score > 0 || txn.confidence_score > 0) && (
        <div style={{ display: 'flex', gap: 'var(--spacing-x3)', marginTop: 'var(--spacing-x2)', paddingTop: 'var(--spacing-x2)', borderTop: '1px solid var(--border-secondary)' }}>
          <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--tertiary)' }}>
            Risk: <span style={{ color: txn.risk_score > 0.7 ? T.critical : txn.risk_score > 0.4 ? T.warn : T.success, fontWeight: 600 }}>
              {(txn.risk_score * 100).toFixed(0)}%
            </span>
          </div>
          <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--tertiary)' }}>
            Confidence: <span style={{ color: 'rgba(255,255,255,0.7)', fontWeight: 600 }}>
              {(txn.confidence_score * 100).toFixed(0)}%
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

/** Format epoch ms timestamp to human-readable */
function formatTimestamp(ts: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const isToday = d.toDateString() === now.toDateString()
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (isToday) return time
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`
}

function MetricCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div style={{
      flex: 1,
      padding: 'var(--spacing-x3) var(--spacing-x3)',
      borderRadius: 'var(--radius-lg)',
      background: T.card,
      border: `1px solid ${T.cardBorder}`,
      position: 'relative',
      overflow: 'hidden',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x1)' }}>
        {icon}
        <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim, fontWeight: 500 }}>{label}</span>
      </div>
      <div style={{ fontSize: 'var(--font-size-lg-rem)', fontWeight: 800, color, fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  )
}

function InfoRow({ label, value, valueColor, trailing }: { label: string; value: string | null | undefined; valueColor?: string; trailing?: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: 'var(--spacing-x2) var(--spacing-x4)',
      borderBottom: `1px solid ${T.divider}`,
      gap: 'var(--spacing-x3)',
    }}>
      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim, fontWeight: 500, flexShrink: 0 }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)', minWidth: 0 }}>
        <span style={{
          fontSize: 'var(--font-size-xs-rem)',
          fontWeight: 600,
          color: valueColor || (value ? T.text : T.textDim),
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          textTransform: 'capitalize',
        }}>
          {value || '—'}
        </span>
        {trailing}
      </div>
    </div>
  )
}

function StopTimelineItem({ stop, isFirst, isLast }: { stop: JourneyStop; isFirst: boolean; isLast: boolean }) {
  const isOrigin = stop.journey_stop_type === 'origin'
  const isDestination = stop.journey_stop_type === 'destination'
  const dotColor = stop.is_achieved ? T.success : stop.is_active_stop ? T.accent : T.textDim
  const displayName = stop.branch_address_label || stop.display_name || stop.branch_name || stop.company_name || (isOrigin ? 'Origin' : isDestination ? 'Destination' : 'Via Stop')

  return (
    <div style={{ display: 'flex', gap: 'var(--spacing-x3)', alignItems: 'flex-start', position: 'relative' }}>
      {/* Timeline rail */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'stretch', flexShrink: 0, width: 14 }}>
        {!isFirst && <div style={{ width: 2, height: 6, background: 'var(--border-primary)' }} />}
        <div style={{
          width: isOrigin || isDestination ? 10 : 8,
          height: isOrigin || isDestination ? 10 : 8,
          borderRadius: '50%',
          flexShrink: 0,
          background: stop.is_achieved ? dotColor : 'transparent',
          border: `2px solid ${dotColor}`,
          boxShadow: stop.is_active_stop ? `0 0 8px color-mix(in srgb, ${dotColor} 60%, transparent)` : 'none',
          boxSizing: 'border-box',
        }} />
        {!isLast && <div style={{ width: 2, flex: '1 0 0', minHeight: 8, background: 'linear-gradient(180deg, rgba(129,140,248,0.3), var(--bg-secondary))' }} />}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0, paddingBottom: isLast ? 0 : 'var(--spacing-x3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)' }}>
          <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: T.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
            {displayName}
          </span>
          <span style={{
            fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '2px var(--spacing-x2)', borderRadius: 'var(--radius-md)',
            background: isOrigin ? T.successDim : isDestination ? T.accentDim : 'var(--bg-secondary)',
            color: isOrigin ? T.success : isDestination ? T.accent : T.textDim,
            border: `1px solid ${isOrigin ? 'rgba(34,197,94,0.15)' : isDestination ? 'rgba(129,140,248,0.15)' : T.cardBorder}`,
            flexShrink: 0,
          }}>
            {isOrigin ? 'Origin' : isDestination ? 'Dest.' : 'Via'}
          </span>
        </div>

        {/* Gate in/out times */}
        <div style={{ display: 'flex', gap: 'var(--spacing-x3)', marginTop: 'var(--spacing-x1)', flexWrap: 'wrap' }}>
          {stop.gate_in && (
            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim }}>
              Gate in: <span style={{ color: T.textMd, fontWeight: 500 }}>{formatDateTime(stop.gate_in)}</span>
            </span>
          )}
          {stop.gate_out && (
            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim }}>
              Gate out: <span style={{ color: T.textMd, fontWeight: 500 }}>{formatDateTime(stop.gate_out)}</span>
            </span>
          )}
          {stop.ETA && !stop.is_achieved && (
            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim }}>
              ETA: <span style={{ color: T.warn, fontWeight: 500 }}>{formatDateTime(stop.ETA)}</span>
            </span>
          )}
          {stop.sta && !stop.is_achieved && (
            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim }}>
              STA: <span style={{ color: T.textMd, fontWeight: 500 }}>{formatDateTime(stop.sta)}</span>
            </span>
          )}
        </div>

        {stop.branch_address && (
          <div style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim, marginTop: 'var(--spacing-x1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {stop.branch_address}
          </div>
        )}
      </div>
    </div>
  )
}

// ── AI Call Panel ──
function AiCallSection({
  showCallPanel, setShowCallPanel,
  callName, setCallName,
  callPhoneNumber, setCallPhoneNumber,
  callStatus, callResult, callWebhookResult, isPolling,
  handleTriggerCall, resetCallState,
  driverPhone, alertCategory,
}: {
  showCallPanel: boolean
  setShowCallPanel: (v: boolean) => void
  callName: string
  setCallName: (v: string) => void
  callPhoneNumber: string
  setCallPhoneNumber: (v: string) => void
  callStatus: CallStatus
  callResult: TriggerCallResponse | null
  callWebhookResult: CallPollResult | null
  isPolling: boolean
  handleTriggerCall: () => void
  resetCallState: () => void
  driverPhone: string
  alertCategory: ExceptionCategory
}) {
  if (!showCallPanel) {
    return (
      <button
        type="button"
        onClick={() => { setShowCallPanel(true); setCallPhoneNumber(driverPhone) }}
        style={{
          width: '100%', padding: 'var(--spacing-x3) var(--spacing-x4)', borderRadius: 'var(--radius-lg)',
          border: `1px solid ${T.cardBorder}`,
          backgroundColor: T.card, cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', transition: 'all 0.15s',
        }}
        onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.05)'; e.currentTarget.style.borderColor = 'rgba(59,130,246,0.2)' }}
        onMouseLeave={e => { e.currentTarget.style.backgroundColor = T.card; e.currentTarget.style.borderColor = T.cardBorder }}
      >
        <div style={{
          width: 32, height: 32, borderRadius: 'var(--radius-md)',
          backgroundColor: T.blueDim,
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
          </svg>
        </div>
        <div style={{ flex: 1, textAlign: 'left' }}>
          <div style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: T.blue }}>Trigger AI Call</div>
          <div style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim }}>{getAgentLabel(alertCategory)}</div>
        </div>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.textDim} strokeWidth="2" strokeLinecap="round">
          <polyline points="9,18 15,12 9,6" />
        </svg>
      </button>
    )
  }

  return (
    <div style={{
      padding: 'var(--spacing-x4)',
      borderRadius: 'var(--radius-lg)',
      border: `1px solid rgba(59,130,246,0.12)`,
      background: 'rgba(59,130,246,0.03)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--spacing-x3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
          </svg>
          <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 700, color: T.blue }}>AI Agent Call</span>
        </div>
        <button type="button" onClick={resetCallState} style={{
          border: 'none', background: 'none', cursor: 'pointer', color: T.textDim, padding: 'var(--spacing-x1)',
        }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <div style={{
        padding: 'var(--spacing-x2) var(--spacing-x3)', borderRadius: 'var(--radius-md)', background: T.card,
        border: `1px solid ${T.cardBorder}`, marginBottom: 'var(--spacing-x3)',
      }}>
        <div style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim, marginBottom: 3 }}>Agent</div>
        <div style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: T.textMd }}>{getAgentLabel(alertCategory)}</div>
      </div>

      <div style={{ marginBottom: 'var(--spacing-x2)' }}>
        <label style={{ display: 'block', fontSize: 'var(--font-size-xs-rem)', color: T.textDim, marginBottom: 'var(--spacing-x1)', fontWeight: 500 }}>Name</label>
        <input type="text" value={callName} onChange={e => setCallName(e.target.value)}
          placeholder="Enter name" disabled={callStatus === 'calling'}
          style={{
            width: '100%', padding: 'var(--spacing-x2) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
            border: `1px solid ${T.cardBorder}`, background: T.card,
            color: 'var(--primary)', fontSize: 'var(--font-size-sm-rem)', fontFamily: 'inherit', outline: 'none',
            transition: 'border-color 0.15s', boxSizing: 'border-box',
          }}
          onFocus={e => { e.currentTarget.style.borderColor = 'rgba(59,130,246,0.3)' }}
          onBlur={e => { e.currentTarget.style.borderColor = T.cardBorder }}
        />
      </div>

      <div style={{ marginBottom: 'var(--spacing-x3)' }}>
        <label style={{ display: 'block', fontSize: 'var(--font-size-xs-rem)', color: T.textDim, marginBottom: 'var(--spacing-x1)', fontWeight: 500 }}>Phone Number</label>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)',
          padding: '0 var(--spacing-x3)', borderRadius: 'var(--radius-md)',
          border: `1px solid ${T.cardBorder}`, background: T.card,
          transition: 'border-color 0.15s',
        }}>
          <span style={{ fontSize: 'var(--font-size-sm-rem)', color: T.textDim, flexShrink: 0 }}>+91</span>
          <input type="tel" value={callPhoneNumber}
            onChange={e => setCallPhoneNumber(e.target.value.replace(/[^\d+]/g, ''))}
            placeholder="Phone number" disabled={callStatus === 'calling'}
            style={{
              flex: 1, padding: 'var(--spacing-x2) 0', border: 'none', outline: 'none',
              backgroundColor: 'transparent', color: 'var(--primary)', fontSize: 'var(--font-size-sm-rem)',
              fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums',
            }}
            onFocus={e => { (e.target.parentElement as HTMLElement).style.borderColor = 'rgba(59,130,246,0.3)' }}
            onBlur={e => { (e.target.parentElement as HTMLElement).style.borderColor = T.cardBorder }}
          />
        </div>
      </div>

      <button type="button" onClick={handleTriggerCall}
        disabled={callStatus === 'calling' || !callPhoneNumber.trim()}
        style={{
          width: '100%', padding: 'var(--spacing-x2) var(--spacing-x4)', borderRadius: 'var(--radius-md)', border: 'none',
          backgroundColor: callStatus === 'calling' ? 'var(--bg-secondary)' : callStatus === 'success' ? T.successDim : T.blueDim,
          color: callStatus === 'success' ? T.success : T.blue,
          fontSize: 'var(--font-size-sm-rem)', fontWeight: 600,
          cursor: callStatus === 'calling' || !callPhoneNumber.trim() ? 'not-allowed' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-x2)',
          opacity: !callPhoneNumber.trim() ? 0.4 : 1, transition: 'all 0.15s',
        }}
      >
        {callStatus === 'calling' ? (
          <><div style={{ width: 10, height: 10, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.1)', borderTopColor: T.blue, animation: 'exc-spin 0.8s linear infinite' }} />Calling...</>
        ) : callStatus === 'success' ? (
          <><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>Call Initiated</>
        ) : (
          <><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
          </svg>Trigger Call</>
        )}
      </button>

      {callResult && (
        <div style={{
          marginTop: 'var(--spacing-x2)', padding: 'var(--spacing-x2) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
          background: callResult.success ? T.successDim : T.criticalDim,
          border: `1px solid ${callResult.success ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)'}`,
        }}>
          <div style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, color: callResult.success ? T.success : '#FCA5A5' }}>
            {callResult.success ? callResult.message : callResult.error}
          </div>
          {callResult.callId && (
            <div style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
              Call ID: {callResult.callId}
            </div>
          )}
        </div>
      )}

      {isPolling && !callWebhookResult && (
        <div style={{
          marginTop: 'var(--spacing-x2)', padding: 'var(--spacing-x2) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
          background: T.card, border: `1px solid ${T.cardBorder}`,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: T.blue, animation: 'exc-call-dot 1.5s ease-in-out infinite' }} />
            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim }}>AI agent speaking with driver...</span>
          </div>
        </div>
      )}

      {callWebhookResult && callWebhookResult.status === 'completed' && (
        <CallResultCard data={callWebhookResult.data} />
      )}
    </div>
  )
}

function CallResultCard({ data }: { data: unknown }) {
  if (!data || typeof data !== 'object') {
    return (
      <div style={{ marginTop: 'var(--spacing-x2)', padding: 'var(--spacing-x2) var(--spacing-x3)', borderRadius: 'var(--radius-md)', background: T.successDim, border: '1px solid rgba(34,197,94,0.15)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.success} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>
          <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: T.success }}>Call Completed</span>
        </div>
      </div>
    )
  }

  const d = data as Record<string, unknown>
  const subStatus = String(d.sub_status || '')
  const callDuration = d.call_duration as number | undefined
  const analysisData = d.analysis_data as Record<string, string> | undefined
  const transcript = d.transcript as Array<Record<string, string>> | undefined
  const recordingUrl = d.recording_url ? String(d.recording_url) : ''
  const isAccepted = subStatus === 'ACCEPTED' || String(d.status || '') === 'completed'
  const headerColor = isAccepted ? T.success : '#FCA5A5'
  const headerBorder = isAccepted ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)'

  return (
    <div style={{ marginTop: 'var(--spacing-x2)', borderRadius: 'var(--radius-lg)', border: `1px solid ${headerBorder}`, overflow: 'hidden' }}>
      <div style={{ padding: 'var(--spacing-x2) var(--spacing-x3)', background: isAccepted ? T.successDim : T.criticalDim }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={headerColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>
            <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 700, color: headerColor }}>Call Completed</span>
          </div>
          {subStatus && <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: '2px var(--spacing-x2)', borderRadius: 'var(--radius-md)', background: `${headerColor}15`, color: headerColor, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{subStatus}</span>}
        </div>
        {callDuration != null && (
          <div style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim, marginTop: 'var(--spacing-x1)' }}>
            Duration: {Math.floor(callDuration / 60)}m {Math.round(callDuration % 60)}s
          </div>
        )}
      </div>
      {analysisData && Object.keys(analysisData).length > 0 && (
        <div style={{ padding: 'var(--spacing-x2) var(--spacing-x3)', borderTop: `1px solid ${headerBorder}` }}>
          {Object.entries(analysisData).map(([key, value]) => (
            <div key={key} style={{ display: 'flex', justifyContent: 'space-between', padding: 'var(--spacing-x1) 0' }}>
              <span style={{ fontSize: 'var(--font-size-xs-rem)', color: T.textDim, textTransform: 'capitalize' }}>{key.replace(/_/g, ' ')}</span>
              <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: key === 'reason' ? '#FBBF24' : T.textMd }}>{value}</span>
            </div>
          ))}
        </div>
      )}
      {transcript && transcript.length > 0 && (
        <div style={{ padding: 'var(--spacing-x2) var(--spacing-x3)', borderTop: `1px solid ${headerBorder}` }}>
          <div style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, color: 'rgba(255,255,255,0.3)', marginBottom: 'var(--spacing-x2)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Conversation</div>
          <div className="exc-scrollbar" style={{ maxHeight: 140, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)' }}>
            {transcript.map((msg, i) => {
              const isBot = 'bot' in msg
              const text = isBot ? msg.bot : msg.user
              return (
                <div key={msg.message_id || i} style={{ display: 'flex', flexDirection: 'column', alignItems: isBot ? 'flex-start' : 'flex-end' }}>
                  <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, marginBottom: 2, color: isBot ? 'rgba(167,139,250,0.5)' : 'rgba(96,165,250,0.5)' }}>
                    {isBot ? 'AI' : 'Driver'}
                  </span>
                  <div style={{
                    padding: 'var(--spacing-x1) var(--spacing-x2)', borderRadius: isBot ? '2px 10px 10px 10px' : '10px 2px 10px 10px',
                    background: isBot ? 'rgba(167,139,250,0.06)' : 'rgba(96,165,250,0.06)',
                    border: `1px solid ${isBot ? 'rgba(167,139,250,0.1)' : 'rgba(96,165,250,0.1)'}`,
                    maxWidth: '90%',
                  }}>
                    <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.75)', lineHeight: 1.4 }}>{text}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {recordingUrl && recordingUrl !== 'undefined' && (
        <div style={{ padding: 'var(--spacing-x2) var(--spacing-x3)', borderTop: `1px solid ${headerBorder}` }}>
          <a href={recordingUrl} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 'var(--font-size-xs-rem)', color: '#93C5FD', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)' }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="5,3 19,12 5,21 5,3" />
            </svg>
            Listen to recording
          </a>
        </div>
      )}
    </div>
  )
}
