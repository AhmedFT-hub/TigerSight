import type { ExceptionItem } from '../../data/exceptionCommandService'

interface ExceptionDetailDrawerProps {
  exception: ExceptionItem | null
  isOpen: boolean
  onClose: () => void
}

const SEVERITY_COLORS: Record<string, { color: string; glow: string }> = {
  critical: { color: '#EF4444', glow: 'rgba(239,68,68,0.4)' },
  high: { color: '#F97316', glow: 'rgba(249,115,22,0.35)' },
  medium: { color: '#EAB308', glow: 'rgba(234,179,8,0.3)' },
  low: { color: '#3B82F6', glow: 'rgba(59,130,246,0.3)' },
}

export default function ExceptionDetailDrawer({ exception, isOpen, onClose }: ExceptionDetailDrawerProps) {
  if (!exception) return null

  const sev = SEVERITY_COLORS[exception.severity] || SEVERITY_COLORS.low
  const startedAt = new Date(exception.startedAt)

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'absolute', inset: 0, zIndex: 30,
          backgroundColor: isOpen ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0)',
          backdropFilter: isOpen ? 'blur(4px)' : 'none',
          WebkitBackdropFilter: isOpen ? 'blur(4px)' : 'none',
          pointerEvents: isOpen ? 'auto' : 'none',
          transition: 'all 0.3s ease',
        }}
        onClick={onClose}
      />

      {/* Drawer */}
      <div style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: isOpen
          ? 'translate(-50%, -50%) scale(1)'
          : 'translate(-50%, -46%) scale(0.96)',
        width: '440px',
        maxWidth: 'calc(100% - 40px)',
        maxHeight: 'calc(100% - 80px)',
        zIndex: 35,
        borderRadius: '20px',
        background: 'linear-gradient(160deg, rgba(0,0,0,0.95), rgba(0,0,0,0.98))',
        backdropFilter: 'blur(32px) saturate(1.6)',
        WebkitBackdropFilter: 'blur(32px) saturate(1.6)',
        border: '1px solid #1a1a1a',
        boxShadow: '0 24px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.06)',
        opacity: isOpen ? 1 : 0,
        pointerEvents: isOpen ? 'auto' : 'none',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}>
        {/* Severity gradient accent */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '3px',
          background: `linear-gradient(90deg, ${sev.color}, transparent)`,
          borderRadius: '20px 20px 0 0',
        }} />

        {/* Header */}
        <div style={{
          padding: '20px 22px 16px',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{
                width: '10px', height: '10px', borderRadius: '50%',
                backgroundColor: sev.color,
                boxShadow: `0 0 10px ${sev.glow}`,
              }} />
              <span style={{
                fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                color: sev.color,
              }}>
                {exception.severity} &middot; {exception.id}
              </span>
            </div>
            <h3 style={{
              margin: 0, fontSize: '16px', fontWeight: 700,
              color: 'rgba(255,255,255,0.92)', lineHeight: 1.3,
            }}>
              {exception.title}
            </h3>
          </div>
          <button type="button" onClick={onClose} style={{
            width: '32px', height: '32px', borderRadius: '10px',
            border: '1px solid rgba(255,255,255,0.08)',
            backgroundColor: 'rgba(255,255,255,0.04)',
            cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'rgba(255,255,255,0.4)',
            transition: 'all 0.15s', flexShrink: 0, marginLeft: '12px',
          }}
            onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.08)' }}
            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Tags */}
        <div style={{ padding: '0 22px 14px', display: 'flex', gap: '6px', flexWrap: 'wrap', flexShrink: 0 }}>
          <Tag color={sev.color}>{exception.severity}</Tag>
          <Tag color="#818CF8">{exception.status}</Tag>
          <Tag color="rgba(255,255,255,0.4)">{exception.category.replace(/_/g, ' ')}</Tag>
        </div>

        <div style={{ width: 'calc(100% - 44px)', height: '1px', margin: '0 22px', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.08), transparent)', flexShrink: 0 }} />

        {/* Scrollable Content */}
        <div className="exc-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '18px 22px' }}>
          {/* Root Cause */}
          <Section title="Root Cause">
            <div style={{
              padding: '12px 16px', borderRadius: '12px',
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.06)',
              display: 'flex', alignItems: 'center', gap: '10px',
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 9v2m0 4h.01M5.07 19H19a2 2 0 001.75-2.97L13.04 4a2 2 0 00-3.5 0L1.82 16.03A2 2 0 003.57 19z" />
              </svg>
              <span style={{ fontSize: '13px', fontWeight: 500, color: 'rgba(255,255,255,0.8)' }}>
                {exception.rootCause}
              </span>
            </div>
          </Section>

          {/* Impact Metrics */}
          <Section title="Impact">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <MetricCard label="Affected Journeys" value={String(exception.affectedJourneys)} color="#818CF8" />
              <MetricCard label="Duration" value={`${exception.durationMins} min`} color="#F97316" />
              <MetricCard label="Delay Risk" value={`+${exception.delayRiskMins} min`} color="#EF4444" />
              <MetricCard
                label="SLA Status"
                value={exception.slaBreach ? 'BREACH' : 'OK'}
                color={exception.slaBreach ? '#EF4444' : '#22C55E'}
                alert={exception.slaBreach}
              />
            </div>
          </Section>

          {/* Responsible Dimension */}
          <Section title="Responsible">
            <div style={{
              padding: '14px 16px', borderRadius: '12px',
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.06)',
              display: 'flex', flexDirection: 'column', gap: '10px',
            }}>
              <DetailRow label="Dimension" value={exception.responsibleDimension} />
              <DetailRow label="Value" value={exception.responsibleValue} />
              <DetailRow label="Transporter" value={exception.transporterName} />
              <DetailRow label="Location" value={exception.location} />
            </div>
          </Section>

          {/* Timeline */}
          <Section title="Timeline">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0', paddingLeft: '16px', position: 'relative' }}>
              <div style={{
                position: 'absolute', left: '6px', top: '8px', bottom: '8px', width: '2px',
                background: 'linear-gradient(180deg, rgba(129,140,248,0.3), rgba(255,255,255,0.04))',
                borderRadius: '1px',
              }} />
              <TimelineItem
                time={startedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                label="Issue detected"
                color="#EF4444"
                active
              />
              <TimelineItem
                time={new Date(startedAt.getTime() + 5 * 60000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                label="Alert generated"
                color="#F59E0B"
              />
              {exception.status !== 'new' && (
                <TimelineItem
                  time={new Date(startedAt.getTime() + 12 * 60000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  label={exception.status === 'investigating' ? 'Under investigation' : exception.status === 'assigned' ? 'Assigned to operator' : 'Resolved'}
                  color={exception.status === 'resolved' ? '#22C55E' : '#818CF8'}
                />
              )}
            </div>
          </Section>
        </div>
      </div>
    </>
  )
}

function Tag({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span style={{
      fontSize: '10px', fontWeight: 600, padding: '3px 10px', borderRadius: '8px',
      backgroundColor: `${color}15`, color, border: `1px solid ${color}25`,
      textTransform: 'capitalize', letterSpacing: '0.02em',
    }}>
      {children}
    </span>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '22px' }}>
      <div style={{
        fontSize: '10px', fontWeight: 700, color: 'rgba(255,255,255,0.3)',
        textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '10px',
      }}>
        {title}
      </div>
      {children}
    </div>
  )
}

function MetricCard({ label, value, color, alert }: { label: string; value: string; color: string; alert?: boolean }) {
  return (
    <div style={{
      padding: '12px 14px', borderRadius: '12px',
      background: alert ? `${color}08` : 'rgba(255,255,255,0.03)',
      border: `1px solid ${alert ? `${color}20` : 'rgba(255,255,255,0.06)'}`,
      position: 'relative',
      overflow: 'hidden',
    }}>
      {alert && (
        <div style={{
          position: 'absolute', top: '-6px', right: '-6px',
          width: '24px', height: '24px', borderRadius: '50%',
          backgroundColor: `${color}12`,
          animation: 'exc-pulse-ring 2s ease-out infinite',
        }} />
      )}
      <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)', marginBottom: '6px' }}>{label}</div>
      <div style={{ fontSize: '18px', fontWeight: 800, color, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.35)' }}>{label}</span>
      <span style={{ fontSize: '12px', fontWeight: 600, color: 'rgba(255,255,255,0.8)', textTransform: 'capitalize' }}>{value}</span>
    </div>
  )
}

function TimelineItem({ time, label, color, active }: { time: string; label: string; color: string; active?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative', padding: '10px 0' }}>
      <div style={{
        position: 'absolute', left: '-12px',
        width: '10px', height: '10px', borderRadius: '50%',
        backgroundColor: color,
        boxShadow: active ? `0 0 8px ${color}60` : 'none',
        border: '2px solid rgba(0,0,0,0.9)',
      }} />
      <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.35)', fontVariantNumeric: 'tabular-nums', minWidth: '44px' }}>{time}</span>
      <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.75)', fontWeight: 500 }}>{label}</span>
    </div>
  )
}
