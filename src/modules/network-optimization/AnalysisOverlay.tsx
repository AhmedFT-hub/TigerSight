import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const FONT_M = "'JetBrains Mono', 'Geist Mono', 'SF Mono', monospace"
const FONT_D = "'Syne', 'Inter', sans-serif"
const FONT_B = "'Inter', -apple-system, sans-serif"

const C = {
  bg: '#020408',
  accent: '#FE8E11',
  success: '#00FF88',
  danger: '#FF3366',
  warning: '#FFB800',
  muted: '#4A5568',
  text: '#F0F4FF',
  border: '#1A2535',
  surface: '#0F1624',
}

interface AnalysisOverlayProps {
  active: boolean
  recCount: number
  annualSaving: string
  consigneeCount: number
  laneCount: number
  onComplete: () => void
  clusterMode?: boolean
  forecastMode?: boolean
  multiStopCount?: number
  profileName?: string
}

type Phase = 'boot' | 'scanning' | 'analysis' | 'result' | 'done'

interface AnalysisLine {
  text: string
  isHighlight?: boolean
  value?: string
}

/** Animated particle field background */
function ParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    canvas.width = canvas.offsetWidth * 2
    canvas.height = canvas.offsetHeight * 2
    ctx.scale(2, 2)

    const w = canvas.offsetWidth
    const h = canvas.offsetHeight
    const particles: Array<{ x: number; y: number; vx: number; vy: number; size: number; alpha: number; hue: number }> = []

    for (let i = 0; i < 80; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        size: Math.random() * 1.5 + 0.5,
        alpha: Math.random() * 0.4 + 0.1,
        hue: Math.random() > 0.5 ? 30 : 20, // orange range
      })
    }

    let animId: number
    const draw = () => {
      ctx.clearRect(0, 0, w, h)
      for (const p of particles) {
        p.x += p.vx
        p.y += p.vy
        if (p.x < 0) p.x = w
        if (p.x > w) p.x = 0
        if (p.y < 0) p.y = h
        if (p.y > h) p.y = 0

        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = `hsla(${p.hue}, 100%, 60%, ${p.alpha})`
        ctx.fill()
      }

      // Draw connection lines between nearby particles
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x
          const dy = particles[i].y - particles[j].y
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < 100) {
            ctx.beginPath()
            ctx.moveTo(particles[i].x, particles[i].y)
            ctx.lineTo(particles[j].x, particles[j].y)
            ctx.strokeStyle = `rgba(0, 212, 255, ${0.06 * (1 - dist / 100)})`
            ctx.lineWidth = 0.5
            ctx.stroke()
          }
        }
      }
      animId = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(animId)
  }, [])

  return <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.6 }} />
}

export default function AnalysisOverlay({ active, recCount, annualSaving, consigneeCount, laneCount, onComplete, clusterMode, forecastMode, multiStopCount, profileName }: AnalysisOverlayProps) {
  const [phase, setPhase] = useState<Phase>('done')
  const [scanY, setScanY] = useState(0)
  const [visibleLines, setVisibleLines] = useState(0)
  const [checkedLines, setCheckedLines] = useState(0)
  const [showResult, setShowResult] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [bootText, setBootText] = useState(0)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  const bootLines = [
    'OPTIMA v2.0 — Network Intelligence Engine',
    `Loading ${consigneeCount} nodes, ${laneCount} lanes...`,
    profileName ? `Strategy: ${profileName}` : 'Strategy: Balanced',
    'Initializing multi-objective solver...',
  ]

  const lines: AnalysisLine[] = [
    { text: 'Mapping consignee demand nodes', value: String(consigneeCount) },
    { text: 'Loading lane performance records', value: String(laneCount) },
    ...(forecastMode ? [{ text: 'Applying seasonal demand forecast' }] : []),
    ...(clusterMode ? [{ text: 'Computing geographic clusters' }] : []),
    { text: 'Scoring plant-consignee pairs', value: String(laneCount * 2 + 7) },
    { text: 'Running multi-objective optimization' },
    ...(multiStopCount && multiStopCount > 0 ? [{ text: 'Evaluating multi-stop routes', value: String(multiStopCount) }] : []),
    { text: 'Reallocation opportunities found', value: String(recCount), isHighlight: true },
    { text: 'Computing savings potential' },
    { text: 'Annual saving identified', value: annualSaving, isHighlight: true },
  ]

  const clearTimers = useCallback(() => {
    for (const t of timersRef.current) clearTimeout(t)
    timersRef.current = []
  }, [])

  const addTimer = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms))
  }, [])

  const startSequence = useCallback(() => {
    clearTimers()
    setPhase('boot')
    setScanY(0)
    setVisibleLines(0)
    setCheckedLines(0)
    setShowResult(false)
    setExiting(false)
    setProgressPct(0)
    setBootText(0)

    // Phase 0: Boot sequence (0 – 1800ms) — typewriter boot text
    for (let i = 0; i < bootLines.length; i++) {
      addTimer(() => setBootText(i + 1), i * 400 + 200)
    }
    // Animate progress bar during boot
    for (let p = 0; p <= 15; p++) {
      addTimer(() => setProgressPct(p), p * 100)
    }

    // Phase 1: Scanning (1800ms – 3600ms) — slower, smoother scan
    addTimer(() => {
      setPhase('scanning')
      let y = 0
      const scanInterval = setInterval(() => {
        y += 1.5
        if (y > 100) {
          clearInterval(scanInterval)
        }
        setScanY(y)
      }, 20)
      timersRef.current.push(scanInterval as unknown as ReturnType<typeof setTimeout>)
    }, 1800)

    // Progress during scanning
    for (let p = 16; p <= 40; p++) {
      addTimer(() => setProgressPct(p), 1800 + (p - 16) * 75)
    }

    // Phase 2: Analysis (3600ms – 7000ms)
    addTimer(() => {
      setPhase('analysis')
      for (let i = 0; i < lines.length; i++) {
        addTimer(() => { setVisibleLines(i + 1); setProgressPct(40 + Math.round((i / lines.length) * 50)) }, i * 300)
        addTimer(() => setCheckedLines(i + 1), i * 300 + 200)
      }
    }, 3600)

    // Phase 3: Result (after all lines)
    const resultTime = 3600 + lines.length * 300 + 600
    addTimer(() => {
      setProgressPct(100)
      setPhase('result')
      setShowResult(true)
    }, resultTime)

    // Phase 4: Exit
    addTimer(() => {
      setExiting(true)
      addTimer(() => {
        setPhase('done')
        onComplete()
      }, 600)
    }, resultTime + 2000)
  }, [onComplete, lines.length, recCount, annualSaving, consigneeCount, laneCount, clearTimers, addTimer])

  useEffect(() => {
    if (active) startSequence()
    return clearTimers
  }, [active, startSequence, clearTimers])

  if (phase === 'done' && !active) return null

  return (
    <AnimatePresence>
      {phase !== 'done' && (
        <motion.div
          key="overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: exiting ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: exiting ? 0.6 : 0.4, ease: 'easeOut' }}
          style={{
            position: 'absolute', inset: 0, zIndex: 50,
            background: 'rgba(2,4,8,0.94)',
            backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            overflow: 'hidden', pointerEvents: 'none',
          }}
        >
          <ParticleField />

          {/* Radial glow behind center */}
          <div style={{
            position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
            width: 500, height: 500, borderRadius: '50%',
            background: `radial-gradient(circle, ${C.accent}0a 0%, transparent 70%)`,
            animation: 'glow-pulse 3s ease-in-out infinite',
          }} />

          {/* ── Scan line effect ── */}
          {phase === 'scanning' && (
            <>
              <div style={{
                position: 'absolute', left: 0, right: 0, top: `${scanY}%`,
                height: 2, background: C.accent,
                boxShadow: `0 0 20px ${C.accent}, 0 0 60px ${C.accent}60, 0 0 120px ${C.accent}30`,
                transition: 'top 20ms linear', zIndex: 2,
              }} />
              {/* Second fainter scan line offset */}
              <div style={{
                position: 'absolute', left: 0, right: 0, top: `${Math.max(0, scanY - 8)}%`,
                height: 1, background: `${C.accent}40`,
                boxShadow: `0 0 10px ${C.accent}30`,
                transition: 'top 20ms linear', zIndex: 2, opacity: 0.4,
              }} />
              {/* Grid lines that "light up" as scan passes */}
              <div style={{
                position: 'absolute', inset: 0, opacity: 0.04,
                backgroundImage: `linear-gradient(${C.accent} 1px, transparent 1px), linear-gradient(90deg, ${C.accent} 1px, transparent 1px)`,
                backgroundSize: '40px 40px', zIndex: 1,
              }} />
            </>
          )}

          {/* ── Phase 0: Boot sequence ── */}
          {phase === 'boot' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4 }}
              style={{
                position: 'relative', zIndex: 10, width: 480,
                padding: '32px 36px',
                background: 'rgba(10,15,26,0.9)',
                border: `1px solid ${C.border}`,
                borderRadius: 16,
              }}
            >
              {/* Optima logo */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: `linear-gradient(135deg, ${C.accent}20, ${C.accent}08)`,
                  border: `1px solid ${C.accent}40`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: `0 0 20px ${C.accent}15`,
                }}>
                  <span style={{ fontSize: 16, fontWeight: 800, fontFamily: FONT_D, color: C.accent }}>O</span>
                </div>
                <div>
                  <div style={{ fontFamily: FONT_D, fontSize: 16, fontWeight: 800, color: C.text, letterSpacing: '0.14em' }}>OPTIMA</div>
                  <div style={{ fontFamily: FONT_M, fontSize: 8, color: C.muted, letterSpacing: '0.2em' }}>NETWORK INTELLIGENCE</div>
                </div>
              </div>

              {/* Boot lines — typewriter effect */}
              <div style={{ fontFamily: FONT_M, fontSize: 11, lineHeight: 2.2 }}>
                {bootLines.map((line, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: -6 }}
                    animate={i < bootText ? { opacity: 1, x: 0 } : {}}
                    transition={{ duration: 0.15 }}
                    style={{ color: i === 0 ? C.accent : `${C.text}60` }}
                  >
                    <span style={{ color: C.muted, marginRight: 8 }}>{'>'}</span>
                    {line}
                    {i === bootText - 1 && <span style={{ color: C.accent, animation: 'blink-cursor 0.8s step-end infinite' }}> _</span>}
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {/* ── Phase 1: Scanning ── */}
          {phase === 'scanning' && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              style={{
                position: 'absolute', top: 50, left: '50%', transform: 'translateX(-50%)',
                zIndex: 10, display: 'flex', alignItems: 'center', gap: 14,
              }}
            >
              {/* Spinning ring */}
              <div style={{
                width: 24, height: 24, borderRadius: '50%',
                border: `2px solid ${C.border}`,
                borderTopColor: C.accent,
                animation: 'spin 0.8s linear infinite',
              }} />
              <span style={{
                fontFamily: FONT_M, fontSize: 12, fontWeight: 600,
                color: C.accent, letterSpacing: '0.2em', textTransform: 'uppercase',
              }}>
                SCANNING NETWORK TOPOLOGY
              </span>
            </motion.div>
          )}

          {/* ── Phase 2: Analysis card ── */}
          {(phase === 'analysis' || phase === 'result') && !showResult && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              style={{
                position: 'relative', width: 520, borderRadius: 16,
                padding: '28px 32px',
                background: 'rgba(10,15,26,0.95)',
                border: `1px solid ${C.accent}15`,
                boxShadow: `0 0 60px ${C.accent}08, 0 4px 30px rgba(0,0,0,0.4)`,
                zIndex: 10,
              }}
            >
              {/* Animated border glow */}
              <div style={{
                position: 'absolute', inset: -1, borderRadius: 17,
                background: `conic-gradient(from 0deg, transparent 60%, ${C.accent}30 75%, ${C.success}20 85%, transparent 100%)`,
                WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                WebkitMaskComposite: 'xor', maskComposite: 'exclude',
                padding: 1, animation: 'border-trace 3s linear infinite', pointerEvents: 'none',
              }} />

              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{
                    width: 8, height: 8, borderRadius: '50%', background: C.accent,
                    boxShadow: `0 0 12px ${C.accent}`, animation: 'pulse-dot 1.5s ease-in-out infinite',
                  }} />
                  <span style={{ fontFamily: FONT_M, fontSize: 10, fontWeight: 600, color: C.accent, letterSpacing: '0.18em' }}>
                    OPTIMA ENGINE
                  </span>
                </div>
                <span style={{ fontFamily: FONT_M, fontSize: 10, color: C.muted }}>
                  {profileName ?? 'Balanced'}
                </span>
              </div>

              {/* Analysis lines */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {lines.map((line, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', minHeight: 28, borderRadius: 6, padding: '0 8px',
                    background: i < visibleLines && line.isHighlight ? `${C.success}08` : 'transparent',
                    transition: 'background 0.3s',
                  }}>
                    {i < visibleLines ? (
                      <motion.div
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8 }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                          {/* Status icon */}
                          {i < checkedLines ? (
                            <motion.span
                              initial={{ scale: 0 }}
                              animate={{ scale: [0, 1.4, 1] }}
                              transition={{ duration: 0.25 }}
                              style={{
                                fontSize: 10, color: line.isHighlight ? C.success : C.accent, flexShrink: 0,
                                filter: `drop-shadow(0 0 4px ${line.isHighlight ? C.success : C.accent}60)`,
                              }}
                            >●</motion.span>
                          ) : (
                            <span style={{ width: 10, height: 10, borderRadius: '50%', border: `1px solid ${C.border}`, flexShrink: 0, animation: 'spin 1s linear infinite', borderTopColor: C.accent, display: 'inline-block' }} />
                          )}
                          <span style={{
                            fontFamily: FONT_M, fontSize: 11,
                            color: line.isHighlight ? C.success : i < checkedLines ? `${C.text}80` : `${C.text}60`,
                            fontWeight: line.isHighlight ? 600 : 400,
                          }}>
                            {line.text}
                          </span>
                        </div>
                        {/* Value badge */}
                        {line.value && i < checkedLines && (
                          <motion.span
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.2, delay: 0.1 }}
                            style={{
                              fontFamily: FONT_M, fontSize: 11, fontWeight: 700, flexShrink: 0,
                              color: line.isHighlight ? C.success : C.accent,
                              background: line.isHighlight ? `${C.success}15` : `${C.accent}10`,
                              padding: '2px 10px', borderRadius: 4,
                              border: `1px solid ${line.isHighlight ? C.success : C.accent}25`,
                            }}
                          >
                            {line.value}
                          </motion.span>
                        )}
                      </motion.div>
                    ) : (
                      <span style={{ opacity: 0 }}>&nbsp;</span>
                    )}
                  </div>
                ))}
              </div>

              {/* Progress bar at bottom of card */}
              <div style={{ marginTop: 20, width: '100%', height: 3, borderRadius: 2, background: C.border, overflow: 'hidden' }}>
                <motion.div
                  animate={{ width: `${progressPct}%` }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  style={{
                    height: '100%', borderRadius: 2,
                    background: `linear-gradient(90deg, ${C.accent}, ${C.success})`,
                    boxShadow: `0 0 8px ${C.accent}60`,
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ fontFamily: FONT_M, fontSize: 9, color: C.muted }}>{checkedLines}/{lines.length} steps</span>
                <span style={{ fontFamily: FONT_M, fontSize: 9, color: C.accent }}>{progressPct}%</span>
              </div>
            </motion.div>
          )}

          {/* ── Phase 3: Result ── */}
          {showResult && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: exiting ? 0 : 1, scale: exiting ? 1.05 : 1 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20,
                zIndex: 10, position: 'relative',
              }}
            >
              {/* Success ring */}
              <motion.div
                initial={{ scale: 0, rotate: -90 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.1 }}
                style={{
                  width: 72, height: 72, borderRadius: '50%',
                  border: `2px solid ${C.success}40`,
                  background: `${C.success}08`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: `0 0 40px ${C.success}20, 0 0 80px ${C.success}08`,
                }}
              >
                <motion.svg
                  width="32" height="32" viewBox="0 0 24 24" fill="none"
                  stroke={C.success} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.4, delay: 0.3 }}
                >
                  <polyline points="20 6 9 17 4 12" />
                </motion.svg>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.2 }}
                style={{ textAlign: 'center' }}
              >
                <div style={{
                  fontFamily: FONT_D, fontSize: 14, fontWeight: 700,
                  color: C.muted, letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: 8,
                }}>
                  OPTIMA
                </div>
                <div style={{
                  fontFamily: FONT_D, fontSize: 28, fontWeight: 800,
                  color: C.text, letterSpacing: '0.08em',
                  textShadow: `0 0 40px rgba(240,244,255,0.1)`,
                  marginBottom: 12,
                }}>
                  OPTIMIZATION COMPLETE
                </div>
              </motion.div>

              {/* Result cards */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.5 }}
                style={{ display: 'flex', gap: 16 }}
              >
                <ResultCard label="Annual Saving" value={annualSaving} color={C.success} glow />
                <ResultCard label="Lanes Optimized" value={String(recCount)} color={C.accent} />
                <ResultCard label="Nodes Analyzed" value={String(consigneeCount)} color={C.accent} />
              </motion.div>
            </motion.div>
          )}

          {/* ── Global progress bar at very bottom ── */}
          {phase !== 'done' && (
            <div style={{
              position: 'absolute', bottom: 0, left: 0, right: 0, height: 2,
              background: `${C.border}40`, zIndex: 20,
            }}>
              <motion.div
                animate={{ width: `${progressPct}%` }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
                style={{
                  height: '100%',
                  background: `linear-gradient(90deg, ${C.accent}, ${C.success})`,
                  boxShadow: `0 0 10px ${C.accent}40`,
                }}
              />
            </div>
          )}

          {/* ── CSS ── */}
          <style>{`
            @keyframes blink-cursor { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
            @keyframes pulse-dot { 0%, 100% { opacity: 1; box-shadow: 0 0 12px ${C.accent}; } 50% { opacity: 0.4; box-shadow: 0 0 20px ${C.accent}80; } }
            @keyframes spin { to { transform: rotate(360deg); } }
            @keyframes glow-pulse { 0%, 100% { opacity: 0.4; transform: translate(-50%, -50%) scale(1); } 50% { opacity: 0.7; transform: translate(-50%, -50%) scale(1.1); } }
            @keyframes border-trace {
              0% { background: conic-gradient(from 0deg, transparent 60%, ${C.accent}30 75%, ${C.success}20 85%, transparent 100%); }
              100% { background: conic-gradient(from 360deg, transparent 60%, ${C.accent}30 75%, ${C.success}20 85%, transparent 100%); }
            }
          `}</style>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function ResultCard({ label, value, color, glow }: { label: string; value: string; color: string; glow?: boolean }) {
  return (
    <div style={{
      background: 'rgba(10,15,26,0.9)',
      border: `1px solid ${color}25`,
      borderRadius: 12, padding: '16px 24px', textAlign: 'center',
      minWidth: 130,
      boxShadow: glow ? `0 0 30px ${color}15` : 'none',
    }}>
      <div style={{ fontFamily: FONT_M, fontSize: 22, fontWeight: 700, color, marginBottom: 4,
        textShadow: glow ? `0 0 20px ${color}40` : 'none',
      }}>{value}</div>
      <div style={{ fontFamily: FONT_B, fontSize: 10, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
    </div>
  )
}

/** Shorter reset overlay — red flash text */
export function ResetOverlay({ active, onComplete }: { active: boolean; onComplete: () => void }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (active) {
      setVisible(true)
      const t = setTimeout(() => {
        setVisible(false)
        onComplete()
      }, 600)
      return () => clearTimeout(t)
    }
  }, [active, onComplete])

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          style={{
            position: 'absolute', inset: 0, zIndex: 50,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(2,4,8,0.70)',
            backdropFilter: 'blur(2px)', WebkitBackdropFilter: 'blur(2px)',
            pointerEvents: 'none',
          }}
        >
          <motion.span
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: [0, 1, 1, 0], scale: [0.95, 1, 1, 1.02] }}
            transition={{ duration: 0.6, times: [0, 0.15, 0.7, 1] }}
            style={{
              fontFamily: FONT_M, fontSize: 14, fontWeight: 600,
              color: '#FF3366', letterSpacing: '0.16em', textTransform: 'uppercase',
              textShadow: '0 0 20px rgba(255,51,102,0.3)',
            }}
          >
            RESETTING TO CURRENT NETWORK...
          </motion.span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
