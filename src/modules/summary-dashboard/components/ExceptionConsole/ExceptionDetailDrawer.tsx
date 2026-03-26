import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
  DrawerClose,
  Badge,
  Typography,
  Icon,
  Timeline,
  TimelineItem,
  TimelineDot,
  TimelineContent,
} from 'ft-design-system'
import type { ExceptionItem } from '../../data/exceptionCommandService'

interface ExceptionDetailDrawerProps {
  exception: ExceptionItem | null
  isOpen: boolean
  onClose: () => void
}

const SEVERITY_COLORS: Record<string, { color: string; glow: string }> = {
  critical: { color: 'var(--critical)', glow: 'color-mix(in srgb, var(--critical) 40%, transparent)' },
  high: { color: 'var(--warning)', glow: 'color-mix(in srgb, var(--warning) 35%, transparent)' },
  medium: { color: 'var(--warning)', glow: 'color-mix(in srgb, var(--warning) 30%, transparent)' },
  low: { color: 'var(--primary)', glow: 'color-mix(in srgb, var(--primary) 24%, transparent)' },
}

const SEVERITY_BADGE_VARIANT: Record<string, string> = {
  critical: 'critical',
  high: 'warning',
  medium: 'caution',
  low: 'info',
}

export default function ExceptionDetailDrawer({ exception, isOpen, onClose }: ExceptionDetailDrawerProps) {
  if (!exception) return null

  const sev = SEVERITY_COLORS[exception.severity] || SEVERITY_COLORS.low
  const startedAt = new Date(exception.startedAt)

  return (
    <Drawer open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DrawerContent
        width={440}
        placement="right"
        style={{
          background: 'linear-gradient(160deg, var(--bg-primary), color-mix(in srgb, var(--bg-primary) 92%, var(--bg-secondary)))',
          border: '1px solid var(--border-primary)',
        }}
      >
        {/* Severity gradient accent */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '3px',
          background: `linear-gradient(90deg, ${sev.color}, transparent)`,
          zIndex: 1,
        }} />

        <DrawerHeader style={{ borderBottom: '1px solid var(--border-primary)' }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x2)' }}>
              <span style={{
                width: '10px', height: '10px', borderRadius: '50%',
                backgroundColor: sev.color,
                boxShadow: `0 0 10px ${sev.glow}`,
              }} />
              <Typography variant="body-secondary-medium" style={{
                fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                color: sev.color,
              }}>
                {exception.severity} &middot; {exception.id}
              </Typography>
            </div>
            <DrawerTitle style={{ color: 'var(--primary)' }}>
              {exception.title}
            </DrawerTitle>
          </div>
          <DrawerClose />
        </DrawerHeader>

        {/* Tags */}
        <div style={{ padding: '0 22px var(--spacing-x3)', display: 'flex', gap: 'var(--spacing-x1)', flexWrap: 'wrap' }}>
          <Badge variant={(SEVERITY_BADGE_VARIANT[exception.severity] || 'info') as any} size="sm">
            {exception.severity}
          </Badge>
          <Badge variant="info" size="sm">{exception.status}</Badge>
          <Badge variant="neutral" size="sm">{exception.category.replace(/_/g, ' ')}</Badge>
        </div>

        <DrawerBody style={{ padding: '18px 22px' }}>
          {/* Root Cause */}
          <Section title="Root Cause">
            <div style={{
              padding: 'var(--spacing-x3) var(--spacing-x4)', borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-primary)',
              display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)',
            }}>
              <Icon name="warning" size="sm" style={{ color: 'var(--warning)' }} />
              <Typography variant="body-primary-medium" style={{ fontSize: 'var(--font-size-sm-rem)', color: 'var(--primary)' }}>
                {exception.rootCause}
              </Typography>
            </div>
          </Section>

          {/* Impact Metrics */}
          <Section title="Impact">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--spacing-x2)' }}>
              <MetricCard label="Affected Journeys" value={String(exception.affectedJourneys)} color="var(--primary)" />
              <MetricCard label="Duration" value={`${exception.durationMins} min`} color="var(--warning)" />
              <MetricCard label="Delay Risk" value={`+${exception.delayRiskMins} min`} color="var(--critical)" />
              <MetricCard
                label="SLA Status"
                value={exception.slaBreach ? 'BREACH' : 'OK'}
                color={exception.slaBreach ? 'var(--critical)' : 'var(--color-positive)'}
                alert={exception.slaBreach}
              />
            </div>
          </Section>

          {/* Responsible Dimension */}
          <Section title="Responsible">
            <div style={{
              padding: 'var(--spacing-x3) var(--spacing-x4)', borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-primary)',
              display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)',
            }}>
              <DetailRow label="Dimension" value={exception.responsibleDimension} />
              <DetailRow label="Value" value={exception.responsibleValue} />
              <DetailRow label="Transporter" value={exception.transporterName} />
              <DetailRow label="Location" value={exception.location} />
            </div>
          </Section>

          {/* Timeline */}
          <Section title="Timeline">
            <Timeline>
              <TimelineItem>
                <TimelineDot color="danger" />
                <TimelineContent>
                  <Typography variant="body-primary-medium" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--primary)' }}>
                    Issue detected
                  </Typography>
                  <Typography variant="body-secondary-regular" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--secondary)' }}>
                    {startedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </Typography>
                </TimelineContent>
              </TimelineItem>
              <TimelineItem>
                <TimelineDot color="warning" />
                <TimelineContent>
                  <Typography variant="body-primary-medium" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--primary)' }}>
                    Alert generated
                  </Typography>
                  <Typography variant="body-secondary-regular" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--secondary)' }}>
                    {new Date(startedAt.getTime() + 5 * 60000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </Typography>
                </TimelineContent>
              </TimelineItem>
              {exception.status !== 'new' && (
                <TimelineItem>
                  <TimelineDot color={exception.status === 'resolved' ? 'success' : 'primary'} />
                  <TimelineContent>
                    <Typography variant="body-primary-medium" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--primary)' }}>
                      {exception.status === 'investigating' ? 'Under investigation' : exception.status === 'assigned' ? 'Assigned to operator' : 'Resolved'}
                    </Typography>
                    <Typography variant="body-secondary-regular" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--secondary)' }}>
                      {new Date(startedAt.getTime() + 12 * 60000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </Typography>
                  </TimelineContent>
                </TimelineItem>
              )}
            </Timeline>
          </Section>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '22px' }}>
      <Typography variant="body-secondary-medium" style={{
        fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, color: 'var(--tertiary)',
        textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 'var(--spacing-x2)',
      }}>
        {title}
      </Typography>
      {children}
    </div>
  )
}

function MetricCard({ label, value, color, alert }: { label: string; value: string; color: string; alert?: boolean }) {
  return (
    <div style={{
      padding: 'var(--spacing-x3) var(--spacing-x3)', borderRadius: 'var(--radius-lg)',
      background: alert ? `color-mix(in srgb, ${color} 10%, transparent)` : 'var(--bg-secondary)',
      border: `1px solid ${alert ? `color-mix(in srgb, ${color} 22%, var(--border-primary))` : 'var(--border-primary)'}`,
      position: 'relative',
      overflow: 'hidden',
    }}>
      <Typography variant="body-secondary-regular" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--secondary)', marginBottom: 'var(--spacing-x1)' }}>
        {label}
      </Typography>
      <Typography variant="body-primary-semibold" style={{ fontSize: '18px', color, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <Typography variant="body-secondary-regular" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--secondary)' }}>
        {label}
      </Typography>
      <Typography variant="body-primary-semibold" style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--primary)', textTransform: 'capitalize' }}>
        {value}
      </Typography>
    </div>
  )
}
