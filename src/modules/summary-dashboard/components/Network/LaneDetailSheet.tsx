import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
  DrawerClose,
  Typography,
  Badge,
} from 'ft-design-system'
import type { NetworkLane } from '../../data/networkData'

interface LaneDetailSheetProps {
  lane: NetworkLane | null
  isOpen: boolean
  onClose: () => void
}

const PERF_LABEL: Record<string, string> = {
  healthy: 'Healthy',
  moderate: 'Moderate risk',
  high_delay: 'High delay',
}

const PERF_VARIANT: Record<string, string> = {
  healthy: 'positive',
  moderate: 'caution',
  high_delay: 'critical',
}

const TREND_LABEL: Record<string, string> = {
  up: '↑ Up',
  down: '↓ Down',
  stable: '→ Stable',
}

export default function LaneDetailSheet({ lane, isOpen, onClose }: LaneDetailSheetProps) {
  if (!lane) return null

  const metrics = [
    { label: 'Volume', value: String(lane.volume) },
    {
      label: 'OTIF %',
      value: `${lane.otifPct}%`,
      color: lane.otifPct >= 90 ? '#86EFAC' : lane.otifPct >= 70 ? '#FDE68A' : '#FCA5A5',
    },
    { label: 'Avg transit time', value: `${lane.avgTransitTimeHours}h` },
    {
      label: 'Delay hotspots',
      value: String(lane.delayHotspots),
      color: lane.delayHotspots > 0 ? '#FCA5A5' : '#86EFAC',
    },
    {
      label: 'Cost/km trend',
      value: TREND_LABEL[lane.costPerKmTrend] ?? lane.costPerKmTrend,
      color: lane.costPerKmTrend === 'up' ? '#FCA5A5' : lane.costPerKmTrend === 'down' ? '#86EFAC' : 'rgba(255,255,255,0.8)',
    },
  ]

  return (
    <Drawer open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DrawerContent
        placement="bottom"
        height="45vh"
        style={{
          maxWidth: '480px',
          margin: '0 auto',
          background: '#000000',
          border: '1px solid #404040',
          borderBottom: 'none',
          borderRadius: '16px 16px 0 0',
        }}
      >
        <DrawerHeader style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <DrawerTitle style={{ color: '#F1F5F9' }}>Lane details</DrawerTitle>
          <DrawerClose />
        </DrawerHeader>

        <DrawerBody style={{ padding: '20px' }}>
          <Typography variant="body-primary-semibold" style={{ fontSize: '18px', color: '#FFFFFF', marginBottom: '16px' }}>
            {lane.name}
          </Typography>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {metrics.map((metric) => (
              <div
                key={metric.label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(255,255,255,0.04)',
                }}
              >
                <Typography variant="body-secondary-regular" style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>
                  {metric.label}
                </Typography>
                <Typography variant="body-primary-semibold" style={{
                  fontSize: '15px',
                  color: metric.color || '#FFFFFF',
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  {metric.value}
                </Typography>
              </div>
            ))}

            {/* Performance badge */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 14px',
              borderRadius: '10px',
              backgroundColor: 'rgba(255,255,255,0.04)',
            }}>
              <Typography variant="body-secondary-regular" style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>
                Performance
              </Typography>
              <Badge variant={(PERF_VARIANT[lane.performance] || 'neutral') as any} size="sm">
                {PERF_LABEL[lane.performance] ?? lane.performance}
              </Badge>
            </div>
          </div>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  )
}
