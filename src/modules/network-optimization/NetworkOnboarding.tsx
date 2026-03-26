import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { LoadingProgress, LoadingPhase } from './networkDataService'

const FONT_M = "'JetBrains Mono', 'Geist Mono', 'SF Mono', monospace"
const FONT_D = "'Syne', 'Inter', sans-serif"
const FONT_B = "'Inter', -apple-system, sans-serif"

const C = {
  bg: '#020408',
  accent: '#FE8E11',
  success: '#00FF88',
  warning: '#FFB800',
  text: '#F0F4FF',
  muted: '#4A5568',
  border: '#1A2535',
  surface: '#0A0F1A',
}

const PHASE_CONFIG: Record<LoadingPhase, { label: string; quip: string }> = {
  'checking-cache': { label: 'Checking local memory', quip: 'Rummaging through the filing cabinet...' },
  'fetching': { label: 'Collecting journey history', quip: '' }, // dynamic quips below
  'processing': { label: 'Mapping the network', quip: 'Connecting the dots between plants and consignees...' },
  'optimizing': { label: 'Building optimization model', quip: 'Teaching the algorithm your supply chain...' },
  'done': { label: 'Network ready', quip: 'Your supply chain just got an upgrade.' },
}

const FETCH_QUIPS = [
  'Digging through shipment records...',
  'Counting every truck that left the yard...',
  'Your logistics history is fascinating, by the way.',
  'More journeys than a Tolkien novel...',
  'Who knew you shipped so much?',
  'Every route tells a story...',
  'Mapping the roads less traveled (and the ones very traveled)...',
  'This is like archaeology, but with trucks.',
  'Reconstructing your entire supply chain from scratch...',
  'Each shipment is a clue to the optimal network...',
]

interface NetworkOnboardingProps {
  progress: LoadingProgress | null
  onComplete: () => void
}

export default function NetworkOnboarding({ progress, onComplete }: NetworkOnboardingProps) {
  const [currentQuipIdx, setCurrentQuipIdx] = useState(0)
  const [terminalLines, setTerminalLines] = useState<string[]>([])
  const [showComplete, setShowComplete] = useState(false)
  const [dots, setDots] = useState('')
  const terminalRef = useRef<HTMLDivElement>(null)
  const prevPhaseRef = useRef<LoadingPhase | null>(null)

  // Rotate fetch quips
  useEffect(() => {
    if (progress?.phase !== 'fetching') return
    const t = setInterval(() => setCurrentQuipIdx(i => (i + 1) % FETCH_QUIPS.length), 3500)
    return () => clearInterval(t)
  }, [progress?.phase])

  // Animate dots
  useEffect(() => {
    if (progress?.phase === 'done') return
    const t = setInterval(() => setDots(d => d.length >= 3 ? '' : d + '.'), 400)
    return () => clearInterval(t)
  }, [progress?.phase])

  // Add terminal lines on phase changes and data updates
  useEffect(() => {
    if (!progress) return
    const { phase, journeysFetched, currentPage, plantsFound, consigneesFound, lanesFound } = progress

    if (phase !== prevPhaseRef.current) {
      prevPhaseRef.current = phase
      if (phase === 'checking-cache') {
        setTerminalLines(l => [...l, '> Initializing Optima...', '> Checking for cached network master...'])
      } else if (phase === 'fetching') {
        setTerminalLines(l => [...l, '> No cache found. Starting fresh collection.', `> Fetching closed journeys (page ${currentPage})...`])
      } else if (phase === 'processing') {
        setTerminalLines(l => [...l, `> Collection complete: ${journeysFetched} journeys retrieved.`, '> Extracting unique origin-destination pairs...', '> Computing lane volumes and distances...'])
      } else if (phase === 'optimizing') {
        setTerminalLines(l => [...l, `> Found ${plantsFound} plants, ${consigneesFound} consignees, ${lanesFound} lanes.`, '> Building scoring model...', '> Generating optimization recommendations...'])
      } else if (phase === 'done') {
        setTerminalLines(l => [...l, '> Network master ready.', `> ${plantsFound} plants | ${consigneesFound} consignees | ${lanesFound} lanes`])
        setTimeout(() => setShowComplete(true), 600)
        setTimeout(() => onComplete(), 2000)
      }
    } else if (phase === 'fetching' && currentPage > 1) {
      setTerminalLines(l => {
        const newLine = `> Page ${currentPage}: ${journeysFetched} journeys collected...`
        // Replace the last fetch line instead of adding
        const last = l[l.length - 1]
        if (last?.startsWith('> Page ') || last?.startsWith('> Fetching closed')) {
          return [...l.slice(0, -1), newLine]
        }
        return [...l, newLine]
      })
    }
  }, [progress, onComplete])

  // Auto-scroll terminal
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight
    }
  }, [terminalLines])

  const phase = progress?.phase ?? 'checking-cache'
  const config = PHASE_CONFIG[phase]
  const quip = phase === 'fetching' ? FETCH_QUIPS[currentQuipIdx] : config.quip
  const pct = phase === 'done' ? 100
    : phase === 'optimizing' ? 85
    : phase === 'processing' ? 70
    : phase === 'fetching' ? Math.min(65, 10 + (progress?.currentPage ?? 1) * 5)
    : 5

  return (
    <div style={{
      position: 'absolute', inset: 0, zIndex: 100,
      background: C.bg,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      overflow: 'hidden',
    }}>
      {/* Background grid animation */}
      <div style={{
        position: 'absolute', inset: 0, opacity: 0.03,
        backgroundImage: `linear-gradient(${C.accent} 1px, transparent 1px), linear-gradient(90deg, ${C.accent} 1px, transparent 1px)`,
        backgroundSize: '60px 60px',
        animation: 'grid-drift 20s linear infinite',
      }} />

      {/* Radial glow */}
      <div style={{
        position: 'absolute', top: '30%', left: '50%', transform: 'translate(-50%, -50%)',
        width: 600, height: 600, borderRadius: '50%',
        background: `radial-gradient(circle, ${C.accent}08 0%, transparent 70%)`,
        animation: 'pulse-glow 4s ease-in-out infinite',
      }} />

      {/* Orbiting dots */}
      {[0, 1, 2].map(i => (
        <div key={i} style={{
          position: 'absolute', top: '30%', left: '50%',
          width: 200, height: 200,
          transform: 'translate(-50%, -50%)',
          animation: `orbit ${6 + i * 2}s linear infinite`,
          animationDelay: `${i * -2}s`,
        }}>
          <div style={{
            position: 'absolute', top: 0, left: '50%',
            width: 4, height: 4, borderRadius: '50%',
            background: C.accent,
            boxShadow: `0 0 12px ${C.accent}, 0 0 30px ${C.accent}40`,
            transform: 'translate(-50%, -50%)',
          }} />
        </div>
      ))}

      {/* Main content */}
      <AnimatePresence mode="wait">
        {!showComplete ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20, scale: 0.98 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            style={{ position: 'relative', zIndex: 10, textAlign: 'center', maxWidth: 520, width: '100%', padding: '0 24px' }}
          >
            {/* Icon */}
            <motion.div
              animate={{ rotate: phase === 'done' ? 0 : 360 }}
              transition={{ duration: 3, repeat: phase === 'done' ? 0 : Infinity, ease: 'linear' }}
              style={{
                width: 64, height: 64, margin: '0 auto 28px',
                borderRadius: 16, border: `2px solid ${C.accent}30`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: `${C.accent}08`,
              }}
            >
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
              </svg>
            </motion.div>

            {/* Title */}
            <h1 style={{
              fontFamily: FONT_D, fontSize: 22, fontWeight: 800, color: C.text,
              letterSpacing: '0.06em', margin: '0 0 8px',
            }}>
              Optima — Building Your Network
            </h1>

            {/* Phase label */}
            <div style={{
              fontFamily: FONT_M, fontSize: 11, fontWeight: 600, color: C.accent,
              letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 6,
            }}>
              {config.label}{phase !== 'done' ? dots : ''}
            </div>

            {/* Quirky quip */}
            <motion.div
              key={quip}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.3 }}
              style={{
                fontFamily: FONT_B, fontSize: 13, color: `${C.text}60`,
                lineHeight: 1.5, minHeight: 20, marginBottom: 28,
              }}
            >
              {quip}
            </motion.div>

            {/* Progress bar */}
            <div style={{
              width: '100%', height: 3, borderRadius: 2,
              background: C.border, overflow: 'hidden', marginBottom: 8,
            }}>
              <motion.div
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
                style={{
                  height: '100%', borderRadius: 2,
                  background: `linear-gradient(90deg, ${C.accent}, ${C.success})`,
                  boxShadow: `0 0 12px ${C.accent}40`,
                }}
              />
            </div>

            {/* Stats row */}
            {progress && progress.journeysFetched > 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                style={{
                  display: 'flex', justifyContent: 'center', gap: 24,
                  fontFamily: FONT_M, fontSize: 10, color: C.muted,
                  marginBottom: 24,
                }}
              >
                <span><span style={{ color: C.accent, fontWeight: 600 }}>{progress.journeysFetched}</span> journeys</span>
                {progress.plantsFound != null && <span><span style={{ color: C.accent, fontWeight: 600 }}>{progress.plantsFound}</span> plants</span>}
                {progress.consigneesFound != null && <span><span style={{ color: C.accent, fontWeight: 600 }}>{progress.consigneesFound}</span> consignees</span>}
                {progress.lanesFound != null && <span><span style={{ color: C.accent, fontWeight: 600 }}>{progress.lanesFound}</span> lanes</span>}
              </motion.div>
            )}

            {/* Terminal */}
            <div
              ref={terminalRef}
              style={{
                width: '100%', maxHeight: 160, overflowY: 'auto', textAlign: 'left',
                background: 'color-mix(in srgb, var(--bg-secondary) 84%, transparent)', border: `1px solid ${C.border}`,
                borderRadius: 10, padding: '14px 16px',
                fontFamily: FONT_M, fontSize: 10, lineHeight: 1.8,
                color: `${C.text}55`,
              }}
            >
              {terminalLines.map((line, i) => (
                <motion.div
                  key={`${i}-${line.slice(0, 20)}`}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2 }}
                  style={{
                    color: line.includes('complete') || line.includes('ready') || line.includes('Found')
                      ? C.success
                      : line.startsWith('> Page') || line.startsWith('> Fetching')
                        ? `${C.text}40`
                        : `${C.text}55`,
                  }}
                >
                  {line}
                </motion.div>
              ))}
              {phase !== 'done' && (
                <span style={{ color: C.accent, animation: 'blink-cursor 0.8s step-end infinite' }}>_</span>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="complete"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            style={{ position: 'relative', zIndex: 10, textAlign: 'center' }}
          >
            {/* Success checkmark */}
            <motion.div
              initial={{ scale: 0, rotate: -180 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 200, damping: 15 }}
              style={{
                width: 72, height: 72, margin: '0 auto 24px',
                borderRadius: '50%', border: `2px solid ${C.success}40`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: `${C.success}0c`,
                boxShadow: `0 0 40px ${C.success}15`,
              }}
            >
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={C.success} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </motion.div>

            <h1 style={{
              fontFamily: FONT_D, fontSize: 24, fontWeight: 800, color: C.text,
              letterSpacing: '0.06em', margin: '0 0 8px',
            }}>
              Optima Ready
            </h1>
            <p style={{
              fontFamily: FONT_B, fontSize: 14, color: `${C.text}50`, margin: 0,
            }}>
              {progress?.plantsFound} plants, {progress?.consigneesFound} consignees, {progress?.lanesFound} lanes loaded
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CSS */}
      <style>{`
        @keyframes grid-drift {
          0% { transform: translate(0, 0); }
          100% { transform: translate(60px, 60px); }
        }
        @keyframes pulse-glow {
          0%, 100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
          50% { opacity: 0.5; transform: translate(-50%, -50%) scale(1.1); }
        }
        @keyframes orbit {
          0% { transform: translate(-50%, -50%) rotate(0deg); }
          100% { transform: translate(-50%, -50%) rotate(360deg); }
        }
        @keyframes blink-cursor {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
      `}</style>
    </div>
  )
}
