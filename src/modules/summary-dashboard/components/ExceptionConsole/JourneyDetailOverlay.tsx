import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import type { JourneyTrackingDetails, JourneyAlert, JourneyStop } from '../../data/liveVehicleService'
import type { ExceptionCategory, Severity, AgentAction } from '../../data/exceptionCommandService'
import { triggerAiCall, getAgentLabel, pollCallResult, type TriggerCallResponse, type CallPollResult } from '../../data/ringAiService'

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
}

/* ── Design tokens ── */
const T = {
  card: 'rgba(255,255,255,0.03)',
  cardBorder: 'rgba(255,255,255,0.06)',
  text: 'rgba(255,255,255,0.92)',
  textMd: 'rgba(255,255,255,0.6)',
  textDim: 'rgba(255,255,255,0.35)',
  accent: '#818CF8',
  accentDim: 'rgba(129,140,248,0.15)',
  critical: '#EF4444',
  criticalDim: 'rgba(239,68,68,0.12)',
  success: '#22C55E',
  successDim: 'rgba(34,197,94,0.1)',
  warn: '#F97316',
  warnDim: 'rgba(249,115,22,0.1)',
  blue: '#3B82F6',
  blueDim: 'rgba(59,130,246,0.1)',
  divider: 'rgba(255,255,255,0.05)',
  r: '12px',
  rSm: '8px',
} as const

const ALERT_LABELS: Record<string, string> = {
  long_stoppage: 'Long Stoppage',
  route_deviation: 'Route Deviation',
  eway_bill: 'E-Way Bill Expiry',
  sta_breach: 'STA Breach',
  diversion: 'Diversion',
  detention: 'Detention',
}

const ALERT_TO_CATEGORY: Record<string, ExceptionCategory> = {
  long_stoppage: 'long_stoppages',
  route_deviation: 'route_deviations',
  eway_bill: 'reporting_delays',
  sta_breach: 'detention',
  diversion: 'diversions',
}

const SEVERITY_BADGE: Record<Severity, { label: string; color: string; bg: string }> = {
  critical: { label: 'Critical', color: '#FF3533', bg: 'rgba(255,53,51,0.12)' },
  high: { label: 'High', color: '#FF6C19', bg: 'rgba(255,108,25,0.12)' },
  medium: { label: 'Medium', color: '#FBBF24', bg: 'rgba(251,191,36,0.12)' },
  low: { label: 'Low', color: '#6B7280', bg: 'rgba(107,114,128,0.12)' },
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

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10,
      fontWeight: 700,
      color: 'rgba(255,255,255,0.3)',
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      marginBottom: 10,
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
  alertTitle, alertSeverity, alertDurationMins, aiAssigned, agentActions, truckType,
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
  const [expandedActions, setExpandedActions] = useState<Set<string>>(new Set())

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

  const toggleActionExpand = useCallback((actionId: string) => {
    setExpandedActions(prev => {
      const next = new Set(prev)
      if (next.has(actionId)) next.delete(actionId); else next.add(actionId)
      return next
    })
  }, [])

  const displayVehicle = tracking?.vehicleNumber || vehicleNo || '—'
  const displayJourney = tracking?.journeyId || journeyId || '—'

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

  // Active alerts summary
  const activeAlerts = useMemo(() =>
    alerts.filter(a => a.alert_status === 'OPEN' || a.alert_status === 'active' || !a.alert_status),
    [alerts]
  )

  if (!tracking && !vehicleNo && !journeyId) return null

  const headerColor = alertSeverity === 'critical' || alertSeverity === 'high' ? '#FF3533' : T.text

  return (
    <div style={{
      position: 'absolute',
      top: '16px',
      right: '16px',
      bottom: '16px',
      width: '440px',
      maxWidth: 'calc(100% - 40px)',
      zIndex: 20,
      borderRadius: '20px',
      background: 'linear-gradient(160deg, rgba(0,0,0,0.95), rgba(0,0,0,0.98))',
      backdropFilter: 'blur(32px) saturate(1.6)',
      WebkitBackdropFilter: 'blur(32px) saturate(1.6)',
      border: '1px solid #1a1a1a',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      transform: isOpen ? 'translateX(0)' : 'translateX(calc(100% + 24px))',
      opacity: isOpen ? 1 : 0,
      transition: 'transform 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease',
      pointerEvents: isOpen ? 'auto' : 'none',
      boxShadow: '0 24px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.06)',
    }}>
      {/* ── Header ── */}
      <div style={{
        padding: '20px 22px 16px',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{
              margin: 0, fontSize: '16px', fontWeight: 700,
              color: headerColor, lineHeight: 1.3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {alertTitle || displayVehicle}
            </h3>
          </div>
          <button type="button" onClick={() => { onClose(); resetCallState() }} style={{
            width: 32, height: 32, borderRadius: '10px',
            border: '1px solid rgba(255,255,255,0.08)',
            background: 'rgba(255,255,255,0.04)',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'rgba(255,255,255,0.4)', transition: 'all 0.15s', flexShrink: 0, marginLeft: '12px',
          }}
            onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.08)' }}
            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Tags row */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: 10 }}>
          {alertSeverity && (
            <span style={{
              fontSize: '10px', fontWeight: 600, padding: '3px 10px', borderRadius: '8px',
              backgroundColor: `${SEVERITY_BADGE[alertSeverity]?.color || T.accent}15`,
              color: SEVERITY_BADGE[alertSeverity]?.color || T.accent,
              border: `1px solid ${SEVERITY_BADGE[alertSeverity]?.color || T.accent}25`,
              textTransform: 'capitalize', letterSpacing: '0.02em',
            }}>
              {SEVERITY_BADGE[alertSeverity]?.label || alertSeverity}
            </span>
          )}
          {tracking?.journeyStatus && (
            <span style={{
              fontSize: '10px', fontWeight: 600, padding: '3px 10px', borderRadius: '8px',
              backgroundColor: `${T.accent}15`,
              color: T.accent,
              border: `1px solid ${T.accent}25`,
              textTransform: 'capitalize', letterSpacing: '0.02em',
            }}>
              {JOURNEY_STATUS_LABEL[tracking.journeyStatus] ?? tracking.journeyStatus}
            </span>
          )}
          {aiAssigned && (
            <span style={{
              fontSize: '10px', fontWeight: 600, padding: '3px 10px', borderRadius: '8px',
              backgroundColor: 'rgba(96,165,250,0.08)',
              color: '#60A5FA',
              border: '1px solid rgba(96,165,250,0.15)',
              letterSpacing: '0.02em',
            }}>
              AI Assigned
            </span>
          )}
          {alertDurationMins != null && alertDurationMins > 0 && (
            <span style={{
              fontSize: '10px', fontWeight: 600, padding: '3px 10px', borderRadius: '8px',
              backgroundColor: `${T.critical}15`,
              color: T.critical,
              border: `1px solid ${T.critical}25`,
              letterSpacing: '0.02em',
            }}>
              Since {formatDuration(alertDurationMins)}
            </span>
          )}
        </div>
      </div>

      <div style={{ width: 'calc(100% - 44px)', height: '1px', margin: '0 22px', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.08), transparent)', flexShrink: 0 }} />

      {/* ── Scrollable content ── */}
      <div className="exc-scrollbar" style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* ── Journey Summary Story ── */}
          {tracking && journeyNarrative && (
            <>
              <SectionLabel>Journey Summary</SectionLabel>
              <div style={{
                padding: '14px 16px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, rgba(129,140,248,0.06), rgba(20,184,166,0.04))',
                border: `1px solid rgba(129,140,248,0.1)`,
              }}>
                {/* Origin → Destination */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <div style={{
                    width: 10, height: 10, borderRadius: '50%',
                    background: T.success, flexShrink: 0,
                  }} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: T.text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {journeyNarrative.origin?.branch_address_label || journeyNarrative.origin?.display_name || journeyNarrative.origin?.branch_name || 'Origin'}
                  </span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={T.textDim} strokeWidth="2" strokeLinecap="round">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                  <span style={{ fontSize: 13, fontWeight: 600, color: T.text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {journeyNarrative.destination?.branch_address_label || journeyNarrative.destination?.display_name || journeyNarrative.destination?.branch_name || 'Destination'}
                  </span>
                  <div style={{
                    width: 10, height: 10, borderRadius: '50%',
                    border: `2px solid ${journeyNarrative.destination?.is_achieved ? T.success : T.accent}`,
                    background: journeyNarrative.destination?.is_achieved ? T.success : 'transparent',
                    flexShrink: 0,
                  }} />
                </div>

                {/* Progress bar */}
                <div style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 10, color: T.textDim }}>
                      {formatDistance(tracking.distanceCovered)} of {formatDistance(tracking.totalDistance)}
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: T.accent }}>{journeyNarrative.distPct}%</span>
                  </div>
                  <div style={{ width: '100%', height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                    <div style={{
                      width: `${journeyNarrative.distPct}%`,
                      height: '100%',
                      borderRadius: 3,
                      background: journeyNarrative.isDelayed
                        ? 'linear-gradient(90deg, #EF4444, #F87171)'
                        : 'linear-gradient(90deg, #818CF8, #6366F1)',
                      transition: 'width 0.6s ease',
                    }} />
                  </div>
                </div>

                {/* Narrative sentence */}
                <p style={{ fontSize: 13, color: T.textMd, lineHeight: 1.5, margin: 0 }}>
                  <span style={{ color: T.text, fontWeight: 600 }}>{tracking.vehicleNumber}</span>
                  {' is currently '}
                  <span style={{ color: T.accent, fontWeight: 600 }}>{journeyNarrative.statusLabel.toLowerCase()}</span>
                  {tracking.lastKnownLocation && (
                    <>
                      {' near '}
                      <span style={{ color: T.text, fontWeight: 500 }}>{tracking.lastKnownLocation}</span>
                    </>
                  )}
                  {'. '}
                  {journeyNarrative.isDelayed ? (
                    <>
                      {'The journey is '}
                      <span style={{ color: T.critical, fontWeight: 600 }}>delayed by {formatDuration(tracking.delayMinutes)}</span>
                      {'.'}
                    </>
                  ) : (
                    <span style={{ color: T.success }}>Running on schedule.</span>
                  )}
                  {journeyNarrative.viaStops.length > 0 && (
                    <>
                      {' '}
                      {tracking.dropsCompleted}/{tracking.totalDrops} drops completed
                      {journeyNarrative.viaStops.length > 0 && ` across ${journeyNarrative.viaStops.length} via stops`}
                      .
                    </>
                  )}
                </p>
              </div>
            </>
          )}

          {/* ── Key Metrics Grid ── */}
          {tracking && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
              </div>
            </>
          )}

          {/* ── Vehicle & Driver Info ── */}
          <SectionLabel>Vehicle & Driver</SectionLabel>
          <div style={{
            borderRadius: '12px',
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
                            : 'rgba(255,255,255,0.1)',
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
                borderRadius: '12px',
                background: T.card,
                border: `1px solid ${T.cardBorder}`,
                padding: '16px 18px',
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

          {/* ── Active Alerts ── */}
          {activeAlerts.length > 0 && (
            <>
              <SectionLabel>Active Alerts ({activeAlerts.length})</SectionLabel>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {activeAlerts.map((alert) => (
                  <div key={alert.alert_id} style={{
                    padding: '12px 16px',
                    borderRadius: '12px',
                    background: T.criticalDim,
                    border: '1px solid rgba(239,68,68,0.12)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.critical} strokeWidth="2" strokeLinecap="round">
                        <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                      <span style={{ fontSize: 13, fontWeight: 600, color: T.critical }}>
                        {ALERT_LABELS[alert.alert_name] || alert.alert_name}
                      </span>
                      {alert.alert_duration > 0 && (
                        <span style={{
                          fontSize: 10, fontWeight: 600,
                          padding: '2px 8px', borderRadius: '8px',
                          background: 'rgba(239,68,68,0.15)', color: T.critical,
                          marginLeft: 'auto',
                        }}>
                          {formatDuration(alert.alert_duration)}
                        </span>
                      )}
                    </div>
                    {alert.alert_display_text && (
                      <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)', margin: '4px 0 0', lineHeight: 1.5 }}>
                        {alert.alert_display_text}
                      </p>
                    )}
                    <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                      {alert.alert_start_location && (
                        <span style={{ fontSize: 11, color: T.textDim }}>
                          Started at: {alert.alert_start_location}
                        </span>
                      )}
                      {alert.alert_start_time && (
                        <span style={{ fontSize: 11, color: T.textDim }}>
                          {formatDateTime(alert.alert_start_time)}
                        </span>
                      )}
                    </div>
                    {alert.alert_current_location && alert.alert_current_location !== alert.alert_start_location && (
                      <div style={{ fontSize: 11, color: T.textDim, marginTop: 3 }}>
                        Current: {alert.alert_current_location}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ── Agent Actions Timeline ── */}
          {agentActions && agentActions.length > 0 && (
            <>
              <SectionLabel>Agent Actions</SectionLabel>
              <div style={{
                borderRadius: '12px',
                background: T.card,
                border: `1px solid ${T.cardBorder}`,
                padding: '14px 16px',
              }}>
                {agentActions.map((action, idx) => {
                  const isLast = idx === agentActions.length - 1
                  const isExpanded = expandedActions.has(action.id)
                  return (
                    <div key={action.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      {/* Timeline rail */}
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'stretch', flexShrink: 0 }}>
                        <div style={{ width: 2, height: 4, backgroundColor: idx === 0 ? 'transparent' : 'rgba(255,255,255,0.15)' }} />
                        <div style={{
                          width: 10, height: 10, borderRadius: '50%', flexShrink: 0,
                          backgroundColor: isLast ? 'transparent' : T.accent,
                          border: isLast ? `2px solid ${T.accent}` : 'none',
                          boxShadow: !isLast ? `0 0 8px ${T.accent}60` : 'none',
                          boxSizing: 'border-box',
                        }} />
                        {!isLast && <div style={{ width: 2, flex: '1 0 0', minHeight: 4, background: 'linear-gradient(180deg, rgba(129,140,248,0.3), rgba(255,255,255,0.04))' }} />}
                      </div>
                      <div style={{ flex: 1, minWidth: 0, paddingBottom: isLast ? 0 : 12 }}>
                        <p style={{ margin: 0, fontSize: 12, fontWeight: 500, color: 'rgba(255,255,255,0.75)', lineHeight: 1.4 }}>
                          {action.label}
                        </p>
                        {action.expandable && action.detail && (
                          <div
                            onClick={() => toggleActionExpand(action.id)}
                            style={{
                              marginTop: 8, padding: '8px 12px', borderRadius: '10px',
                              background: 'rgba(255,255,255,0.02)',
                              border: `1px solid ${T.cardBorder}`,
                              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                              cursor: 'pointer', transition: 'background 0.15s',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke={T.textMd} strokeWidth="2.5" strokeLinecap="round"
                                style={{ transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.15s', flexShrink: 0 }}>
                                <polyline points="9,18 15,12 9,6" />
                              </svg>
                              <span style={{ fontSize: 12, color: T.textMd, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {action.detail}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {/* ── Replay Controls ── */}
          {(isReplaying || onReplayPlayPause) && (
            <div style={{
              padding: '12px 16px',
              borderRadius: '12px',
              background: T.card,
              border: `1px solid ${T.cardBorder}`,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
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
              <span style={{ fontSize: 13, color: T.textMd, flex: 1, fontWeight: 500 }}>
                {isReplaying ? (isReplayPaused ? 'Paused' : 'Replaying journey...') : 'Replay path'}
              </span>
              {onFollowToggle && isReplaying && (
                <button type="button" onClick={onFollowToggle} style={{
                  fontSize: 10, fontWeight: 600, padding: '4px 12px', borderRadius: '8px',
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[1, 2, 3, 4].map(i => (
                <div key={i} style={{
                  height: i === 1 ? 80 : 48, borderRadius: '12px',
                  background: 'linear-gradient(90deg, rgba(255,255,255,0.02) 25%, rgba(255,255,255,0.05) 50%, rgba(255,255,255,0.02) 75%)',
                  backgroundSize: '200% 100%',
                  animation: 'exc-shimmer 1.5s ease-in-out infinite',
                }} />
              ))}
            </div>
          )}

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

function MetricCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div style={{
      flex: 1,
      padding: '12px 14px',
      borderRadius: '12px',
      background: T.card,
      border: `1px solid ${T.cardBorder}`,
      position: 'relative',
      overflow: 'hidden',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        {icon}
        <span style={{ fontSize: '10px', color: T.textDim, fontWeight: 500 }}>{label}</span>
      </div>
      <div style={{ fontSize: '18px', fontWeight: 800, color, fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  )
}

function InfoRow({ label, value, valueColor, trailing }: { label: string; value: string | null | undefined; valueColor?: string; trailing?: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 16px',
      borderBottom: `1px solid ${T.divider}`,
      gap: 12,
    }}>
      <span style={{ fontSize: 12, color: T.textDim, fontWeight: 500, flexShrink: 0 }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <span style={{
          fontSize: 12,
          fontWeight: 600,
          color: valueColor || (value ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.15)'),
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
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', position: 'relative' }}>
      {/* Timeline rail */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'stretch', flexShrink: 0, width: 14 }}>
        {!isFirst && <div style={{ width: 2, height: 6, background: 'rgba(255,255,255,0.08)' }} />}
        <div style={{
          width: isOrigin || isDestination ? 10 : 8,
          height: isOrigin || isDestination ? 10 : 8,
          borderRadius: '50%',
          flexShrink: 0,
          background: stop.is_achieved ? dotColor : 'transparent',
          border: `2px solid ${dotColor}`,
          boxShadow: stop.is_active_stop ? `0 0 8px ${dotColor}60` : 'none',
          boxSizing: 'border-box',
        }} />
        {!isLast && <div style={{ width: 2, flex: '1 0 0', minHeight: 8, background: 'linear-gradient(180deg, rgba(129,140,248,0.3), rgba(255,255,255,0.04))' }} />}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0, paddingBottom: isLast ? 0 : 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: T.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
            {displayName}
          </span>
          <span style={{
            fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: '8px',
            background: isOrigin ? T.successDim : isDestination ? T.accentDim : 'rgba(255,255,255,0.04)',
            color: isOrigin ? T.success : isDestination ? T.accent : T.textDim,
            border: `1px solid ${isOrigin ? 'rgba(34,197,94,0.15)' : isDestination ? 'rgba(129,140,248,0.15)' : T.cardBorder}`,
            flexShrink: 0,
          }}>
            {isOrigin ? 'Origin' : isDestination ? 'Dest.' : 'Via'}
          </span>
        </div>

        {/* Gate in/out times */}
        <div style={{ display: 'flex', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
          {stop.gate_in && (
            <span style={{ fontSize: 11, color: T.textDim }}>
              Gate in: <span style={{ color: T.textMd, fontWeight: 500 }}>{formatDateTime(stop.gate_in)}</span>
            </span>
          )}
          {stop.gate_out && (
            <span style={{ fontSize: 11, color: T.textDim }}>
              Gate out: <span style={{ color: T.textMd, fontWeight: 500 }}>{formatDateTime(stop.gate_out)}</span>
            </span>
          )}
          {stop.ETA && !stop.is_achieved && (
            <span style={{ fontSize: 11, color: T.textDim }}>
              ETA: <span style={{ color: T.warn, fontWeight: 500 }}>{formatDateTime(stop.ETA)}</span>
            </span>
          )}
          {stop.sta && !stop.is_achieved && (
            <span style={{ fontSize: 11, color: T.textDim }}>
              STA: <span style={{ color: T.textMd, fontWeight: 500 }}>{formatDateTime(stop.sta)}</span>
            </span>
          )}
        </div>

        {stop.branch_address && (
          <div style={{ fontSize: 11, color: T.textDim, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
          width: '100%', padding: '12px 16px', borderRadius: '12px',
          border: `1px solid ${T.cardBorder}`,
          backgroundColor: T.card, cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 10, transition: 'all 0.15s',
        }}
        onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.05)'; e.currentTarget.style.borderColor = 'rgba(59,130,246,0.2)' }}
        onMouseLeave={e => { e.currentTarget.style.backgroundColor = T.card; e.currentTarget.style.borderColor = T.cardBorder }}
      >
        <div style={{
          width: 32, height: 32, borderRadius: 10,
          backgroundColor: T.blueDim,
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
          </svg>
        </div>
        <div style={{ flex: 1, textAlign: 'left' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: T.blue }}>Trigger AI Call</div>
          <div style={{ fontSize: 10, color: T.textDim }}>{getAgentLabel(alertCategory)}</div>
        </div>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.textDim} strokeWidth="2" strokeLinecap="round">
          <polyline points="9,18 15,12 9,6" />
        </svg>
      </button>
    )
  }

  return (
    <div style={{
      padding: '16px',
      borderRadius: '12px',
      border: `1px solid rgba(59,130,246,0.12)`,
      background: 'rgba(59,130,246,0.03)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
          </svg>
          <span style={{ fontSize: 13, fontWeight: 700, color: T.blue }}>AI Agent Call</span>
        </div>
        <button type="button" onClick={resetCallState} style={{
          border: 'none', background: 'none', cursor: 'pointer', color: T.textDim, padding: 4,
        }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <div style={{
        padding: '8px 12px', borderRadius: 10, background: T.card,
        border: `1px solid ${T.cardBorder}`, marginBottom: 12,
      }}>
        <div style={{ fontSize: 10, color: T.textDim, marginBottom: 3 }}>Agent</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: T.textMd }}>{getAgentLabel(alertCategory)}</div>
      </div>

      <div style={{ marginBottom: 10 }}>
        <label style={{ display: 'block', fontSize: 10, color: T.textDim, marginBottom: 4, fontWeight: 500 }}>Name</label>
        <input type="text" value={callName} onChange={e => setCallName(e.target.value)}
          placeholder="Enter name" disabled={callStatus === 'calling'}
          style={{
            width: '100%', padding: '8px 12px', borderRadius: 10,
            border: `1px solid ${T.cardBorder}`, background: T.card,
            color: '#fff', fontSize: 13, fontFamily: 'inherit', outline: 'none',
            transition: 'border-color 0.15s', boxSizing: 'border-box',
          }}
          onFocus={e => { e.currentTarget.style.borderColor = 'rgba(59,130,246,0.3)' }}
          onBlur={e => { e.currentTarget.style.borderColor = T.cardBorder }}
        />
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'block', fontSize: 10, color: T.textDim, marginBottom: 4, fontWeight: 500 }}>Phone Number</label>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '0 12px', borderRadius: 10,
          border: `1px solid ${T.cardBorder}`, background: T.card,
          transition: 'border-color 0.15s',
        }}>
          <span style={{ fontSize: 13, color: T.textDim, flexShrink: 0 }}>+91</span>
          <input type="tel" value={callPhoneNumber}
            onChange={e => setCallPhoneNumber(e.target.value.replace(/[^\d+]/g, ''))}
            placeholder="Phone number" disabled={callStatus === 'calling'}
            style={{
              flex: 1, padding: '8px 0', border: 'none', outline: 'none',
              backgroundColor: 'transparent', color: '#fff', fontSize: 13,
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
          width: '100%', padding: '10px 16px', borderRadius: 10, border: 'none',
          backgroundColor: callStatus === 'calling' ? 'rgba(255,255,255,0.04)' : callStatus === 'success' ? T.successDim : T.blueDim,
          color: callStatus === 'success' ? T.success : T.blue,
          fontSize: 13, fontWeight: 600,
          cursor: callStatus === 'calling' || !callPhoneNumber.trim() ? 'not-allowed' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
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
          marginTop: 10, padding: '8px 12px', borderRadius: 10,
          background: callResult.success ? T.successDim : T.criticalDim,
          border: `1px solid ${callResult.success ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)'}`,
        }}>
          <div style={{ fontSize: 12, fontWeight: 500, color: callResult.success ? T.success : '#FCA5A5' }}>
            {callResult.success ? callResult.message : callResult.error}
          </div>
          {callResult.callId && (
            <div style={{ fontSize: 10, color: T.textDim, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
              Call ID: {callResult.callId}
            </div>
          )}
        </div>
      )}

      {isPolling && !callWebhookResult && (
        <div style={{
          marginTop: 10, padding: '10px 12px', borderRadius: 10,
          background: T.card, border: `1px solid ${T.cardBorder}`,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: T.blue, animation: 'exc-call-dot 1.5s ease-in-out infinite' }} />
            <span style={{ fontSize: 12, color: T.textDim }}>AI agent speaking with driver...</span>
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
      <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: T.successDim, border: '1px solid rgba(34,197,94,0.15)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.success} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>
          <span style={{ fontSize: 13, fontWeight: 600, color: T.success }}>Call Completed</span>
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
    <div style={{ marginTop: 10, borderRadius: 12, border: `1px solid ${headerBorder}`, overflow: 'hidden' }}>
      <div style={{ padding: '10px 14px', background: isAccepted ? T.successDim : T.criticalDim }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={headerColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12" /></svg>
            <span style={{ fontSize: 13, fontWeight: 700, color: headerColor }}>Call Completed</span>
          </div>
          {subStatus && <span style={{ fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: '8px', background: `${headerColor}15`, color: headerColor, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{subStatus}</span>}
        </div>
        {callDuration != null && (
          <div style={{ fontSize: 10, color: T.textDim, marginTop: 4 }}>
            Duration: {Math.floor(callDuration / 60)}m {Math.round(callDuration % 60)}s
          </div>
        )}
      </div>
      {analysisData && Object.keys(analysisData).length > 0 && (
        <div style={{ padding: '8px 14px', borderTop: `1px solid ${headerBorder}` }}>
          {Object.entries(analysisData).map(([key, value]) => (
            <div key={key} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
              <span style={{ fontSize: 12, color: T.textDim, textTransform: 'capitalize' }}>{key.replace(/_/g, ' ')}</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: key === 'reason' ? '#FBBF24' : T.textMd }}>{value}</span>
            </div>
          ))}
        </div>
      )}
      {transcript && transcript.length > 0 && (
        <div style={{ padding: '8px 14px', borderTop: `1px solid ${headerBorder}` }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.3)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Conversation</div>
          <div className="exc-scrollbar" style={{ maxHeight: 140, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {transcript.map((msg, i) => {
              const isBot = 'bot' in msg
              const text = isBot ? msg.bot : msg.user
              return (
                <div key={msg.message_id || i} style={{ display: 'flex', flexDirection: 'column', alignItems: isBot ? 'flex-start' : 'flex-end' }}>
                  <span style={{ fontSize: 9, fontWeight: 500, marginBottom: 2, color: isBot ? 'rgba(167,139,250,0.5)' : 'rgba(96,165,250,0.5)' }}>
                    {isBot ? 'AI' : 'Driver'}
                  </span>
                  <div style={{
                    padding: '6px 10px', borderRadius: isBot ? '2px 10px 10px 10px' : '10px 2px 10px 10px',
                    background: isBot ? 'rgba(167,139,250,0.06)' : 'rgba(96,165,250,0.06)',
                    border: `1px solid ${isBot ? 'rgba(167,139,250,0.1)' : 'rgba(96,165,250,0.1)'}`,
                    maxWidth: '90%',
                  }}>
                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', lineHeight: 1.4 }}>{text}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {recordingUrl && recordingUrl !== 'undefined' && (
        <div style={{ padding: '8px 14px', borderTop: `1px solid ${headerBorder}` }}>
          <a href={recordingUrl} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 12, color: '#93C5FD', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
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
