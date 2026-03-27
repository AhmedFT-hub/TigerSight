/* ── TigerSight Map Analysis Effect ──
 * Full-screen HUD overlay rendered on the map during AI analysis.
 * Phases sync with the main TigerSightAnalysisOverlay.
 */

import { useState, useEffect, useMemo } from 'react'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import { ROUTE_COLORS, STOP_COLORS } from '../../../../map/constants/ftDsColors'

interface Props {
  active: boolean
  tracking: JourneyTrackingDetails | null
  alerts: JourneyAlert[]
}

const rgb = (color: readonly [number, number, number] | readonly [number, number, number, number]) => `rgb(${color[0]}, ${color[1]}, ${color[2]})`
const rgba = (color: readonly [number, number, number] | readonly [number, number, number, number], alpha: number) => `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`

const HUD = {
  accent: rgb(STOP_COLORS.DROP),
  accentSoft: rgba(STOP_COLORS.DROP, 0.12),
  accentMid: rgba(STOP_COLORS.DROP, 0.2),
  accentStrong: rgba(STOP_COLORS.DROP, 0.5),
  neutral: rgb(ROUTE_COLORS.FORWARD_ACTUAL),
  neutralSoft: rgba(ROUTE_COLORS.FORWARD_ACTUAL, 0.2),
  positive: rgb(STOP_COLORS.ORIGIN),
  positiveSoft: rgba(STOP_COLORS.ORIGIN, 0.2),
  label: 'var(--tertiary)',
  value: 'var(--primary)',
  cardBg: 'color-mix(in srgb, var(--bg-secondary) 78%, transparent)',
  cardBorder: 'var(--border-primary)',
} as const

function getMetrics(t: JourneyTrackingDetails | null, alerts: JourneyAlert[]) {
  if (!t) return []
  const activeAlerts = alerts.filter(a => a.alert_status === 'IN_PROGRESS').length
  return [
    { label: 'VEHICLE', value: t.vehicleNumber, x: 8, y: 12 },
    { label: 'DISTANCE', value: `${Math.round(t.distanceCovered)}/${Math.round(t.totalDistance)} km`, x: 6, y: 32 },
    { label: 'STATUS', value: t.journeyStatus.replace(/_/g, ' '), x: 72, y: 15 },
    { label: 'ALERTS', value: `${activeAlerts} ACTIVE`, x: 75, y: 35 },
    { label: 'DROPS', value: `${t.dropsCompleted}/${t.totalDrops}`, x: 10, y: 55 },
    { label: 'TRACKING', value: `${t.trackingStrength ?? 0}%`, x: 78, y: 58 },
    { label: 'DELAY', value: t.delayMinutes && t.delayMinutes > 0 ? `${t.delayMinutes} MIN` : 'ON TIME', x: 15, y: 75 },
    { label: 'DRIVER', value: t.driverName || 'N/A', x: 65, y: 78 },
  ]
}

// Generate particles at random positions
function genParticles(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: i,
    x: 10 + Math.random() * 80,
    y: 10 + Math.random() * 80,
    delay: Math.random() * 2,
    dur: 1.5 + Math.random() * 2,
    size: 2 + Math.random() * 3,
  }))
}

export default function TigerSightMapEffect({ active, tracking, alerts }: Props) {
  const [visible, setVisible] = useState(false)
  const [phase, setPhase] = useState<'scan' | 'fade'>('scan')
  const metrics = useMemo(() => getMetrics(tracking, alerts), [tracking, alerts])
  const particles = useMemo(() => genParticles(30), [])

  useEffect(() => {
    if (active) {
      setVisible(true)
      setPhase('scan')
    } else if (visible) {
      setPhase('fade')
      const t = setTimeout(() => setVisible(false), 600)
      return () => clearTimeout(t)
    }
  }, [active, visible])

  if (!visible) return null

  return (
    <div
      style={{
        position: 'absolute', inset: 0, zIndex: 22,
        pointerEvents: 'none', overflow: 'hidden',
        opacity: phase === 'fade' ? 0 : 1,
        transition: 'opacity 0.5s ease',
      }}
    >
      <style>{`
        /* ── Grid ── */
        @keyframes tsm-grid-in {
          from { opacity: 0; } to { opacity: 1; }
        }
        /* ── Scan line ── */
        @keyframes tsm-scanline {
          0% { top: -4px; }
          100% { top: 100%; }
        }
        @keyframes tsm-scanline-h {
          0% { left: -4px; }
          100% { left: 100%; }
        }
        /* ── Corner brackets ── */
        @keyframes tsm-bracket-in {
          from { opacity: 0; transform: scale(1.5); }
          to { opacity: 1; transform: scale(1); }
        }
        /* ── Pulse rings ── */
        @keyframes tsm-pulse {
          0% { transform: translate(-50%,-50%) scale(0); opacity: 0.7; }
          100% { transform: translate(-50%,-50%) scale(1); opacity: 0; }
        }
        /* ── Metric label ── */
        @keyframes tsm-metric-in {
          0% { opacity: 0; transform: translateY(6px); filter: blur(4px); }
          40% { opacity: 1; transform: translateY(0); filter: blur(0); }
          100% { opacity: 1; }
        }
        /* ── Particles ── */
        @keyframes tsm-particle-float {
          0% { opacity: 0; transform: translateY(0) scale(0); }
          15% { opacity: 1; transform: scale(1); }
          85% { opacity: 0.6; }
          100% { opacity: 0; transform: translateY(-40px) scale(0.3); }
        }
        /* ── Center reticle ── */
        @keyframes tsm-reticle-spin {
          from { transform: translate(-50%,-50%) rotate(0deg); }
          to { transform: translate(-50%,-50%) rotate(360deg); }
        }
        @keyframes tsm-reticle-pulse {
          0%, 100% { opacity: 0.4; } 50% { opacity: 0.8; }
        }
        /* ── Data stream ── */
        @keyframes tsm-stream {
          0% { transform: translateY(0); }
          100% { transform: translateY(-100%); }
        }
        /* ── Hex grid ── */
        @keyframes tsm-hex-reveal {
          0% { clip-path: circle(0% at 50% 50%); }
          100% { clip-path: circle(75% at 50% 50%); }
        }
        /* ── Crosshair converge ── */
        @keyframes tsm-cross-h {
          0% { width: 100%; } 100% { width: 60px; }
        }
        @keyframes tsm-cross-v {
          0% { height: 100%; } 100% { height: 60px; }
        }
      `}</style>

      {/* ── Vignette overlay — very subtle so map stays visible ── */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at center, transparent 50%, color-mix(in srgb, var(--bg-primary) 18%, transparent) 100%)',
        animation: 'tsm-grid-in 0.6s ease-out',
      }} />

      {/* ── Scanning grid ── */}
      <svg style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%',
        animation: 'tsm-grid-in 0.8s ease-out, tsm-hex-reveal 1.5s ease-out forwards',
      }}>
        <defs>
          <pattern id="tsm-grid" width="60" height="60" patternUnits="userSpaceOnUse">
            <path d="M 60 0 L 0 0 0 60" fill="none" stroke={HUD.accentSoft} strokeWidth="0.5" />
          </pattern>
          <pattern id="tsm-grid-lg" width="240" height="240" patternUnits="userSpaceOnUse">
            <path d="M 240 0 L 0 0 0 240" fill="none" stroke={HUD.accentMid} strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#tsm-grid)" />
        <rect width="100%" height="100%" fill="url(#tsm-grid-lg)" />
      </svg>

      {/* ── Horizontal scan line ── */}
      <div style={{
        position: 'absolute', left: 0, right: 0, height: 2,
        background: `linear-gradient(90deg, transparent 0%, ${rgba(STOP_COLORS.DROP, 0.35)} 30%, ${rgba(STOP_COLORS.DROP, 0.5)} 50%, ${rgba(STOP_COLORS.DROP, 0.35)} 70%, transparent 100%)`,
        boxShadow: `0 0 12px ${rgba(STOP_COLORS.DROP, 0.25)}, 0 0 40px ${rgba(STOP_COLORS.DROP, 0.08)}`,
        animation: 'tsm-scanline 2.5s ease-in-out infinite',
      }} />

      {/* ── Vertical scan line ── */}
      <div style={{
        position: 'absolute', top: 0, bottom: 0, width: 2,
        background: `linear-gradient(180deg, transparent 0%, ${rgba(ROUTE_COLORS.FORWARD_ACTUAL, 0.25)} 30%, ${rgba(ROUTE_COLORS.FORWARD_ACTUAL, 0.35)} 50%, ${rgba(ROUTE_COLORS.FORWARD_ACTUAL, 0.25)} 70%, transparent 100%)`,
        boxShadow: `0 0 12px ${rgba(ROUTE_COLORS.FORWARD_ACTUAL, 0.15)}`,
        animation: 'tsm-scanline-h 3s ease-in-out 0.5s infinite',
      }} />

      {/* ── Corner brackets ── */}
      {[
        { top: 20, left: 20, r: '0deg' },
        { top: 20, right: 20, r: '90deg' },
        { bottom: 20, right: 20, r: '180deg' },
        { bottom: 20, left: 20, r: '270deg' },
      ].map((pos, i) => (
        <div key={i} style={{
          position: 'absolute', ...pos, width: 40, height: 40,
          animation: `tsm-bracket-in 0.4s ease-out ${0.1 + i * 0.1}s both`,
        } as any}>
          <svg width="40" height="40" viewBox="0 0 40 40" style={{ transform: `rotate(${pos.r})` }}>
            <path d="M2,14 L2,2 L14,2" fill="none" stroke={HUD.accent} strokeWidth="2" opacity="0.7" />
          </svg>
        </div>
      ))}

      {/* ── Center reticle ── */}
      <div style={{
        position: 'absolute', top: '50%', left: '50%',
        width: 120, height: 120,
        animation: 'tsm-reticle-spin 8s linear infinite',
      }}>
        <svg width="120" height="120" viewBox="0 0 120 120" style={{ position: 'absolute', top: 0, left: 0 }}>
          <circle cx="60" cy="60" r="55" fill="none" stroke={rgba(STOP_COLORS.DROP, 0.15)} strokeWidth="1" strokeDasharray="8 6" />
          <circle cx="60" cy="60" r="40" fill="none" stroke={rgba(STOP_COLORS.DROP, 0.1)} strokeWidth="0.5" />
          <circle cx="60" cy="60" r="25" fill="none" stroke={rgba(STOP_COLORS.DROP, 0.2)} strokeWidth="1" strokeDasharray="4 8" />
        </svg>
      </div>
      {/* Static crosshair in center */}
      <div style={{
        position: 'absolute', top: '50%', left: '50%',
        transform: 'translate(-50%,-50%)',
        animation: 'tsm-reticle-pulse 2s ease-in-out infinite',
      }}>
        <svg width="24" height="24" viewBox="0 0 24 24">
          <line x1="12" y1="0" x2="12" y2="8" stroke={HUD.accent} strokeWidth="1" opacity="0.6" />
          <line x1="12" y1="16" x2="12" y2="24" stroke={HUD.accent} strokeWidth="1" opacity="0.6" />
          <line x1="0" y1="12" x2="8" y2="12" stroke={HUD.accent} strokeWidth="1" opacity="0.6" />
          <line x1="16" y1="12" x2="24" y2="12" stroke={HUD.accent} strokeWidth="1" opacity="0.6" />
          <circle cx="12" cy="12" r="3" fill="none" stroke={HUD.accent} strokeWidth="1" opacity="0.4" />
        </svg>
      </div>

      {/* ── Pulse rings from center ── */}
      {[0, 0.6, 1.2, 1.8].map((delay, i) => (
        <div key={i} style={{
          position: 'absolute', top: '50%', left: '50%',
          width: 300, height: 300,
          borderRadius: '50%',
          border: `1px solid ${rgba(STOP_COLORS.DROP, 0.3 - i * 0.05)}`,
          animation: `tsm-pulse 2.5s ease-out ${delay}s infinite`,
        }} />
      ))}

      {/* ── Floating particles ── */}
      {particles.map(p => (
        <div key={p.id} style={{
          position: 'absolute',
          left: `${p.x}%`, top: `${p.y}%`,
          width: p.size, height: p.size,
          borderRadius: '50%',
          background: p.id % 3 === 0 ? rgb(STOP_COLORS.DROP) : p.id % 3 === 1 ? rgb(ROUTE_COLORS.FORWARD_ACTUAL) : rgb(STOP_COLORS.ORIGIN),
          boxShadow: `0 0 ${p.size * 2}px ${p.id % 3 === 0 ? rgba(STOP_COLORS.DROP, 0.5) : p.id % 3 === 1 ? rgba(ROUTE_COLORS.FORWARD_ACTUAL, 0.5) : rgba(STOP_COLORS.ORIGIN, 0.5)}`,
          animation: `tsm-particle-float ${p.dur}s ease-in-out ${p.delay}s infinite`,
          opacity: 0,
        }} />
      ))}

      {/* ── Floating metric readouts ── */}
      {metrics.map((m, i) => (
        <div key={i} style={{
          position: 'absolute',
          left: `${m.x}%`, top: `${m.y}%`,
          animation: `tsm-metric-in 0.6s ease-out ${0.3 + i * 0.2}s both`,
          fontFamily: 'monospace',
        }}>
          <div style={{
            padding: '6px 12px',
            borderRadius: 8,
            background: HUD.cardBg,
            border: `1px solid ${HUD.cardBorder}`,
            backdropFilter: 'blur(6px)',
            boxShadow: '0 2px 8px color-mix(in srgb, var(--bg-primary) 22%, transparent)',
          }}>
            <div style={{
              fontSize: 9, fontWeight: 700, color: HUD.accent,
              letterSpacing: '0.1em', marginBottom: 2,
            }}>
              {m.label}
            </div>
            <div style={{
              fontSize: 12, fontWeight: 700, color: HUD.value,
              letterSpacing: '0.02em', whiteSpace: 'nowrap',
            }}>
              {m.value}
            </div>
          </div>
          {/* Connector line */}
          <div style={{
            position: 'absolute',
            left: '50%', bottom: -8,
            width: 1, height: 8,
            background: HUD.accentMid,
          }} />
        </div>
      ))}

      {/* ── Edge data streams ── */}
      {/* Left stream */}
      <div style={{
        position: 'absolute', left: 4, top: 0, bottom: 0, width: 60,
        overflow: 'hidden', opacity: 0.15,
      }}>
        <div style={{
          fontFamily: 'monospace', fontSize: 8, color: HUD.accent,
          lineHeight: '12px', whiteSpace: 'pre',
          animation: 'tsm-stream 12s linear infinite',
        }}>
          {Array.from({ length: 60 }, () =>
            Math.random().toString(16).substring(2, 10).toUpperCase()
          ).join('\n')}
        </div>
      </div>
      {/* Right stream */}
      <div style={{
        position: 'absolute', right: 4, top: 0, bottom: 0, width: 60,
        overflow: 'hidden', opacity: 0.12, textAlign: 'right',
      }}>
        <div style={{
          fontFamily: 'monospace', fontSize: 8, color: HUD.neutral,
          lineHeight: '12px', whiteSpace: 'pre',
          animation: 'tsm-stream 15s linear infinite reverse',
        }}>
          {Array.from({ length: 60 }, () =>
            Math.random().toString(16).substring(2, 10).toUpperCase()
          ).join('\n')}
        </div>
      </div>

      {/* ── TigerSight brand watermark ── */}
      <div style={{
        position: 'absolute', bottom: 24, left: '50%',
        transform: 'translateX(-50%)',
        display: 'flex', alignItems: 'center', gap: 8,
        animation: 'tsm-metric-in 0.5s ease-out 0.5s both',
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={HUD.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.6">
          <path d="M12 2L2 7l10 5 10-5-10-5z" />
          <path d="M2 17l10 5 10-5" />
          <path d="M2 12l10 5 10-5" />
        </svg>
        <span style={{
          fontSize: 11, fontWeight: 700, color: HUD.accent,
          letterSpacing: '0.15em', textTransform: 'uppercase',
        }}>
          TigerSight AI
        </span>
      </div>
    </div>
  )
}
