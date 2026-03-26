import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { C, FONT_D, FONT_M, FONT_B } from '../summary-dashboard/components/Agents/agentTheme'
import { Play, Shield, AlertTriangle, Eye, Radar, Route, MapPin, Truck } from 'lucide-react'

// ── Particle field ──────────────────────────────────────────────────────

function ParticleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf: number
    let w = 0, h = 0

    interface Particle {
      x: number; y: number; vx: number; vy: number
      size: number; alpha: number; hue: number; decay: number
    }

    const particles: Particle[] = []
    const COLORS = [
      [254, 142, 17],  // orange
      [244, 168, 84],  // amber
      [255, 184, 0],   // gold
      [129, 140, 248], // indigo
      [0, 255, 136],   // green
    ]

    const resize = () => {
      w = canvas.parentElement?.offsetWidth || window.innerWidth
      h = canvas.parentElement?.offsetHeight || window.innerHeight
      canvas.width = w * window.devicePixelRatio
      canvas.height = h * window.devicePixelRatio
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio)
    }
    resize()
    window.addEventListener('resize', resize)

    // Seed initial particles
    for (let i = 0; i < 80; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        size: Math.random() * 2 + 0.5,
        alpha: Math.random() * 0.5 + 0.1,
        hue: Math.floor(Math.random() * COLORS.length),
        decay: 0.998 + Math.random() * 0.002,
      })
    }

    const draw = () => {
      ctx.clearRect(0, 0, w, h)

      // Draw connections between nearby particles
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x
          const dy = particles[i].y - particles[j].y
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < 120) {
            const c = COLORS[particles[i].hue]
            ctx.beginPath()
            ctx.moveTo(particles[i].x, particles[i].y)
            ctx.lineTo(particles[j].x, particles[j].y)
            ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.06 * (1 - dist / 120)})`
            ctx.lineWidth = 0.5
            ctx.stroke()
          }
        }
      }

      // Draw particles
      for (const p of particles) {
        p.x += p.vx
        p.y += p.vy

        // Wrap around
        if (p.x < 0) p.x = w
        if (p.x > w) p.x = 0
        if (p.y < 0) p.y = h
        if (p.y > h) p.y = 0

        // Pulse alpha
        p.alpha = Math.max(0.05, Math.min(0.6, p.alpha + (Math.random() - 0.5) * 0.01))

        const c = COLORS[p.hue]
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${p.alpha})`
        ctx.fill()

        // Glow
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * 3, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${p.alpha * 0.12})`
        ctx.fill()
      }

      raf = requestAnimationFrame(draw)
    }
    draw()

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
}

// ── Radar sweep ──────────────────────────────────────────────────────────

function RadarSweep() {
  return (
    <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 500, height: 500, pointerEvents: 'none' }}>
      {/* Concentric rings */}
      {[1, 0.7, 0.4, 0.15].map((scale, i) => (
        <div key={i} style={{
          position: 'absolute', inset: 0,
          borderRadius: '50%',
          border: `1px solid rgba(254, 142, 17, ${0.04 + i * 0.02})`,
          transform: `scale(${scale})`,
        }} />
      ))}

      {/* Sweep arm */}
      <div style={{
        position: 'absolute', top: '50%', left: '50%', width: '50%', height: 2,
        transformOrigin: '0 50%',
        background: 'linear-gradient(90deg, rgba(254,142,17,0.4), transparent)',
        animation: 'radar-sweep 4s linear infinite',
      }} />

      {/* Center dot */}
      <div style={{
        position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        width: 6, height: 6, borderRadius: '50%',
        background: '#FE8E11',
        boxShadow: '0 0 20px rgba(254,142,17,0.6), 0 0 60px rgba(254,142,17,0.2)',
      }} />

      {/* Pulse rings */}
      {[0, 1, 2].map((i) => (
        <div key={`pulse-${i}`} style={{
          position: 'absolute', top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 12, height: 12, borderRadius: '50%',
          border: '1px solid rgba(254, 142, 17, 0.4)',
          animation: `radar-ping 3s ease-out infinite ${i * 1}s`,
        }} />
      ))}
    </div>
  )
}

// ── Floating data labels ─────────────────────────────────────────────────

const DATA_LABELS = [
  { text: 'GPS TRACKING', icon: Radar, x: '12%', y: '18%', delay: 0.5 },
  { text: 'ROUTE BASELINE', icon: Route, x: '78%', y: '15%', delay: 0.8 },
  { text: 'STOP ANALYSIS', icon: MapPin, x: '82%', y: '72%', delay: 1.1 },
  { text: 'FLEET MONITOR', icon: Truck, x: '8%', y: '75%', delay: 1.4 },
  { text: 'ALERT ENGINE', icon: AlertTriangle, x: '20%', y: '42%', delay: 0.3 },
  { text: 'RISK SCORING', icon: Shield, x: '75%', y: '45%', delay: 0.6 },
]

function FloatingLabels() {
  return (
    <>
      {DATA_LABELS.map((label, i) => {
        const Icon = label.icon
        return (
          <motion.div
            key={i}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: label.delay, duration: 0.6, ease: 'easeOut' }}
            style={{
              position: 'absolute', left: label.x, top: label.y,
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '5px 10px', borderRadius: 8,
              background: 'rgba(10, 15, 26, 0.6)',
              border: '1px solid rgba(254, 142, 17, 0.1)',
              backdropFilter: 'blur(8px)',
              pointerEvents: 'none',
              animation: `float-label 6s ease-in-out infinite ${i * 0.7}s`,
            }}
          >
            <Icon size={11} color="#FE8E11" strokeWidth={2.5} />
            <span style={{ fontSize: 9, fontWeight: 600, fontFamily: FONT_M, color: 'rgba(254, 142, 17, 0.7)', letterSpacing: '0.08em' }}>
              {label.text}
            </span>
          </motion.div>
        )
      })}
    </>
  )
}

// ── Meteors ──────────────────────────────────────────────────────────────

function Meteors() {
  const meteors = Array.from({ length: 15 }, (_, i) => ({
    id: i,
    left: `${Math.random() * 100}%`,
    delay: Math.random() * 5,
    duration: 2 + Math.random() * 3,
    size: Math.random() * 1.5 + 0.5,
  }))

  return (
    <>
      {meteors.map((m) => (
        <div
          key={m.id}
          style={{
            position: 'absolute',
            top: -20,
            left: m.left,
            width: m.size,
            height: m.size,
            borderRadius: '50%',
            background: '#FE8E11',
            boxShadow: `0 0 ${m.size * 4}px ${m.size}px rgba(254,142,17,0.3)`,
            animation: `meteor ${m.duration}s linear infinite ${m.delay}s`,
            pointerEvents: 'none',
            opacity: 0,
          }}
        />
      ))}
    </>
  )
}

// ── Grid overlay ────────────────────────────────────────────────────────

function GridOverlay() {
  return (
    <div style={{
      position: 'absolute', inset: 0, pointerEvents: 'none',
      backgroundImage: `
        linear-gradient(rgba(254,142,17,0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(254,142,17,0.03) 1px, transparent 1px)
      `,
      backgroundSize: '60px 60px',
      maskImage: 'radial-gradient(ellipse at center, rgba(0,0,0,0.5) 0%, transparent 70%)',
      WebkitMaskImage: 'radial-gradient(ellipse at center, rgba(0,0,0,0.5) 0%, transparent 70%)',
    }} />
  )
}

// ── Scan lines ──────────────────────────────────────────────────────────

function ScanLines() {
  return (
    <>
      <div style={{
        position: 'absolute', left: 0, right: 0, height: 1,
        background: 'linear-gradient(90deg, transparent 0%, rgba(254,142,17,0.15) 20%, rgba(254,142,17,0.3) 50%, rgba(254,142,17,0.15) 80%, transparent 100%)',
        animation: 'scan-h 3s ease-in-out infinite',
        pointerEvents: 'none',
        boxShadow: '0 0 20px 4px rgba(254,142,17,0.08)',
      }} />
      <div style={{
        position: 'absolute', top: 0, bottom: 0, width: 1,
        background: 'linear-gradient(180deg, transparent 0%, rgba(129,140,248,0.12) 20%, rgba(129,140,248,0.25) 50%, rgba(129,140,248,0.12) 80%, transparent 100%)',
        animation: 'scan-v 4s ease-in-out infinite',
        pointerEvents: 'none',
        boxShadow: '0 0 20px 4px rgba(129,140,248,0.06)',
      }} />
    </>
  )
}

// ── Corner brackets ────────────────────────────────────────────────────

function CornerBrackets() {
  const style = (pos: React.CSSProperties): React.CSSProperties => ({
    position: 'absolute', width: 40, height: 40, pointerEvents: 'none', ...pos,
  })

  return (
    <>
      {[
        { top: 20, left: 20, borderTop: '2px solid rgba(254,142,17,0.2)', borderLeft: '2px solid rgba(254,142,17,0.2)' },
        { top: 20, right: 20, borderTop: '2px solid rgba(254,142,17,0.2)', borderRight: '2px solid rgba(254,142,17,0.2)' },
        { bottom: 20, left: 20, borderBottom: '2px solid rgba(254,142,17,0.2)', borderLeft: '2px solid rgba(254,142,17,0.2)' },
        { bottom: 20, right: 20, borderBottom: '2px solid rgba(254,142,17,0.2)', borderRight: '2px solid rgba(254,142,17,0.2)' },
      ].map((s, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 + i * 0.1, duration: 0.5, ease: 'easeOut' }}
          style={style(s as React.CSSProperties)}
        />
      ))}
    </>
  )
}

// ── Stat counters ───────────────────────────────────────────────────────

function AnimatedCounter({ value, suffix = '' }: { value: string; suffix?: string }) {
  const [display, setDisplay] = useState('—')
  useEffect(() => {
    const chars = '0123456789ABCDEF'
    let frame = 0
    const total = 12
    const interval = setInterval(() => {
      frame++
      if (frame >= total) {
        setDisplay(value)
        clearInterval(interval)
      } else {
        setDisplay(
          value.split('').map((c) =>
            /\d/.test(c) ? chars[Math.floor(Math.random() * 10)] : c,
          ).join(''),
        )
      }
    }, 50)
    return () => clearInterval(interval)
  }, [value])

  return <span>{display}{suffix}</span>
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Welcome Screen
// ═══════════════════════════════════════════════════════════════════════════

interface WelcomeScreenProps {
  onRunAnalysis: () => void
}

export default function WelcomeScreen({ onRunAnalysis }: WelcomeScreenProps) {
  const [hovering, setHovering] = useState(false)

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 10, overflow: 'hidden' }}>
      {/* Background layers */}
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 50% 40%, rgba(254,142,17,0.04) 0%, ${C.bg} 70%)` }} />
      <GridOverlay />
      <ParticleCanvas />
      <ScanLines />
      <Meteors />
      <RadarSweep />
      <FloatingLabels />
      <CornerBrackets />

      {/* ── Center card ──────────────────────────────────────────────── */}
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        pointerEvents: 'none',
      }}>
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: 'relative',
            padding: '44px 56px',
            borderRadius: 24,
            background: 'rgba(10, 15, 26, 0.85)',
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            textAlign: 'center',
            pointerEvents: 'all',
            overflow: 'hidden',
          }}
        >
          {/* Animated border beam */}
          <div style={{
            position: 'absolute', inset: 0, borderRadius: 24, padding: 1,
            background: 'linear-gradient(135deg, rgba(254,142,17,0.3), transparent 40%, transparent 60%, rgba(129,140,248,0.2))',
            mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
            pointerEvents: 'none',
          }} />

          {/* Rotating shine border */}
          <div style={{
            position: 'absolute', inset: -1, borderRadius: 24, padding: 1,
            backgroundImage: 'conic-gradient(from var(--shine-angle, 0deg), transparent 0%, rgba(254,142,17,0.3) 10%, transparent 20%, transparent 80%, rgba(129,140,248,0.2) 90%, transparent 100%)',
            backgroundSize: '300% 300%',
            mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
            animation: 'shine-rotate 4s linear infinite',
            pointerEvents: 'none',
          }} />

          {/* Inner glow */}
          <div style={{
            position: 'absolute', inset: 0, borderRadius: 24,
            background: 'radial-gradient(ellipse at 50% 0%, rgba(254,142,17,0.06) 0%, transparent 60%)',
            pointerEvents: 'none',
          }} />

          {/* Icon cluster */}
          <motion.div
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.3, duration: 0.6, type: 'spring', stiffness: 200, damping: 15 }}
            style={{ marginBottom: 20, position: 'relative', display: 'inline-flex' }}
          >
            <div style={{
              width: 64, height: 64, borderRadius: 16,
              background: 'linear-gradient(135deg, rgba(254,142,17,0.15), rgba(254,142,17,0.05))',
              border: '1px solid rgba(254,142,17,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 0 40px rgba(254,142,17,0.1), inset 0 1px 0 rgba(255,255,255,0.05)',
            }}>
              <Shield size={28} color="#FE8E11" strokeWidth={1.8} />
            </div>
            {/* Orbiting dot */}
            <div style={{
              position: 'absolute', inset: -8,
              animation: 'orbit 6s linear infinite',
            }}>
              <div style={{
                width: 6, height: 6, borderRadius: '50%',
                background: '#FE8E11',
                boxShadow: '0 0 12px rgba(254,142,17,0.6)',
              }} />
            </div>
          </motion.div>

          {/* Title */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.6 }}
          >
            <div style={{
              fontSize: 11, fontWeight: 600, fontFamily: FONT_M, letterSpacing: '0.15em',
              color: 'var(--warning)', marginBottom: 8, textTransform: 'uppercase',
            }}>
              TigerSight AI
            </div>
            <h1 style={{
              fontSize: 26, fontWeight: 800, fontFamily: FONT_D,
              color: C.text, margin: '0 0 6px', lineHeight: 1.2,
              background: 'linear-gradient(135deg, #F0F4FF 0%, #FE8E11 50%, #F4A854 100%)',
              backgroundSize: '200% 200%',
              animation: 'gradient-shift 4s ease infinite',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}>
              Diversion Detection
            </h1>
            <div style={{
              fontSize: 13, color: 'color-mix(in srgb, var(--primary) 70%, transparent)', fontFamily: FONT_B,
              maxWidth: 320, margin: '0 auto', lineHeight: 1.6,
            }}>
              Real-time route analysis powered by OSRM &amp; GPS intelligence
            </div>
          </motion.div>

          {/* Stats row */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7, duration: 0.5 }}
            style={{
              display: 'flex', gap: 24, justifyContent: 'center',
              margin: '24px 0 28px',
              padding: '14px 0',
              borderTop: '1px solid color-mix(in srgb, var(--border-primary) 60%, transparent)',
              borderBottom: '1px solid color-mix(in srgb, var(--border-primary) 60%, transparent)',
            }}
          >
            {[
              { label: 'Modules', value: '7', color: 'var(--warning)' },
              { label: 'Scoring Layers', value: '5', color: 'var(--primary)' },
              { label: 'Detection Rate', value: '98', suffix: '%', color: 'var(--color-positive)' },
            ].map((stat, i) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.8 + i * 0.15, duration: 0.4 }}
                style={{ textAlign: 'center' }}
              >
                <div style={{ fontSize: 20, fontWeight: 700, fontFamily: FONT_M, color: stat.color }}>
                  <AnimatedCounter value={stat.value} suffix={stat.suffix} />
                </div>
                <div style={{ fontSize: 9, fontWeight: 500, fontFamily: FONT_M, color: C.muted, letterSpacing: '0.06em', marginTop: 2 }}>
                  {stat.label.toUpperCase()}
                </div>
              </motion.div>
            ))}
          </motion.div>

          {/* CTA Button */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.0, duration: 0.5 }}
          >
            <motion.button
              type="button"
              onClick={onRunAnalysis}
              onMouseEnter={() => setHovering(true)}
              onMouseLeave={() => setHovering(false)}
              whileHover={{ scale: 1.04, y: -2 }}
              whileTap={{ scale: 0.97 }}
              style={{
                position: 'relative',
                padding: '13px 36px',
                borderRadius: 12,
                border: 'none',
                background: 'linear-gradient(135deg, #FE8E11 0%, #E07A0E 100%)',
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                fontFamily: FONT_D,
                cursor: 'pointer',
                letterSpacing: '0.03em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                boxShadow: hovering
                  ? '0 8px 32px rgba(254,142,17,0.4), 0 0 0 1px rgba(254,142,17,0.3)'
                  : '0 4px 20px rgba(254,142,17,0.2), 0 0 0 1px rgba(254,142,17,0.15)',
                transition: 'box-shadow 0.3s ease',
                overflow: 'hidden',
              }}
            >
              {/* Button shimmer */}
              <div style={{
                position: 'absolute', inset: 0,
                background: 'linear-gradient(105deg, transparent 40%, rgba(255,255,255,0.15) 50%, transparent 60%)',
                animation: 'btn-shimmer 3s ease-in-out infinite',
                pointerEvents: 'none',
              }} />
              <Play size={16} fill="#fff" /> Run Analysis
            </motion.button>
          </motion.div>

          {/* Capabilities list */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.3, duration: 0.6 }}
            style={{
              display: 'flex', gap: 16, justifyContent: 'center',
              marginTop: 24, flexWrap: 'wrap',
            }}
          >
            {[
              { icon: Route, text: 'Route Deviation' },
              { icon: MapPin, text: 'Stop Classification' },
              { icon: Eye, text: 'Behavior Analysis' },
              { icon: AlertTriangle, text: 'Risk Scoring' },
            ].map((cap, i) => {
              const Icon = cap.icon
              return (
                <motion.div
                  key={cap.text}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 1.4 + i * 0.1, duration: 0.4 }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5,
                    fontSize: 10, color: 'color-mix(in srgb, var(--primary) 50%, transparent)', fontFamily: FONT_M,
                  }}
                >
                  <Icon size={10} color="color-mix(in srgb, var(--primary) 40%, transparent)" />
                  {cap.text}
                </motion.div>
              )
            })}
          </motion.div>
        </motion.div>

        {/* Bottom attribution */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.6, duration: 0.5 }}
          style={{
            marginTop: 24,
            fontSize: 10, fontFamily: FONT_M, color: 'color-mix(in srgb, var(--primary) 25%, transparent)',
            letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: 6,
          }}
        >
          <div style={{
            width: 5, height: 5, borderRadius: '50%',
            background: 'var(--warning)', boxShadow: '0 0 8px color-mix(in srgb, var(--warning) 40%, transparent)',
            animation: 'pulse-dot 2s infinite',
          }} />
          POWERED BY TIGERSIGHT
        </motion.div>
      </div>

      {/* ── Keyframes ────────────────────────────────────────────────── */}
      <style>{`
        @keyframes radar-sweep {
          from { transform: rotate(0deg) }
          to { transform: rotate(360deg) }
        }
        @keyframes radar-ping {
          0% { width: 12px; height: 12px; opacity: 0.6; }
          100% { width: 300px; height: 300px; opacity: 0; }
        }
        @keyframes scan-h {
          0% { top: -2px; }
          100% { top: 100%; }
        }
        @keyframes scan-v {
          0% { left: -2px; }
          100% { left: 100%; }
        }
        @keyframes float-label {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-8px); }
        }
        @keyframes meteor {
          0% { transform: rotate(215deg) translateX(0); opacity: 0; }
          5% { opacity: 1; }
          70% { opacity: 1; }
          100% { transform: rotate(215deg) translateX(-600px); opacity: 0; }
        }
        @keyframes shine-rotate {
          from { --shine-angle: 0deg; }
          to { --shine-angle: 360deg; }
        }
        @property --shine-angle {
          syntax: '<angle>';
          initial-value: 0deg;
          inherits: false;
        }
        @keyframes orbit {
          from { transform: rotate(0deg) }
          to { transform: rotate(360deg) }
        }
        @keyframes gradient-shift {
          0%, 100% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
        }
        @keyframes btn-shimmer {
          0% { transform: translateX(-150%); }
          50% { transform: translateX(150%); }
          100% { transform: translateX(150%); }
        }
      `}</style>
    </div>
  )
}
