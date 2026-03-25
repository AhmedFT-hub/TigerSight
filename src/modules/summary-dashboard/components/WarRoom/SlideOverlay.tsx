import { useState, useEffect, useRef } from 'react'
import type { SlideConfig } from './warRoomSlides'

interface SlideOverlayProps {
  slide: SlideConfig | null
  slideIndex: number
}

function AnimatedNumber({ value, duration = 900 }: { value: number; duration?: number }) {
  const [display, setDisplay] = useState(0)
  const rafRef = useRef<number>(0)
  const prevRef = useRef(0)

  useEffect(() => {
    const from = prevRef.current
    const to = value
    prevRef.current = to
    if (from === to) { setDisplay(to); return }

    const start = performance.now()
    const animate = (now: number) => {
      const elapsed = now - start
      const t = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(Math.round(from + (to - from) * eased))
      if (t < 1) rafRef.current = requestAnimationFrame(animate)
    }
    rafRef.current = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(rafRef.current)
  }, [value, duration])

  return <>{display}</>
}

export default function SlideOverlay({ slide, slideIndex }: SlideOverlayProps) {
  const [visible, setVisible] = useState(false)
  const [fadeKey, setFadeKey] = useState(0)

  useEffect(() => {
    setVisible(false)
    const showPanel = setTimeout(() => {
      setFadeKey(k => k + 1)
      setVisible(true)
    }, 100)
    return () => clearTimeout(showPanel)
  }, [slideIndex])

  if (!slide) return null

  return (
    <div
      key={fadeKey}
      style={{
        position: 'absolute',
        bottom: '20px',
        left: '20px',
        maxWidth: '320px',
        padding: '14px 18px',
        background: 'rgba(15,23,42,0.55)',
        backdropFilter: 'blur(16px) saturate(1.4)',
        WebkitBackdropFilter: 'blur(16px) saturate(1.4)',
        border: '1px solid rgba(148,163,184,0.08)',
        borderRadius: '14px',
        color: '#E2E8F0',
        zIndex: 20,
        boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(8px)',
        transition: 'opacity 0.4s ease-out, transform 0.4s ease-out',
        pointerEvents: 'none',
      }}
    >
      {/* Accent line */}
      <div style={{
        width: '28px',
        height: '2px',
        borderRadius: '1px',
        backgroundColor: slide.accentColor,
        marginBottom: '10px',
        opacity: 0.8,
      }} />

      {/* Title */}
      <div style={{
        fontSize: '16px',
        fontWeight: 700,
        letterSpacing: '-0.02em',
        marginBottom: '4px',
        color: '#F8FAFC',
        lineHeight: 1.2,
      }}>
        {slide.title}
      </div>

      {/* Narrative — single line, compact */}
      <div style={{
        fontSize: '11px',
        fontWeight: 400,
        color: 'rgba(148,163,184,0.75)',
        marginBottom: '12px',
        lineHeight: 1.4,
      }}>
        {slide.narrative}
      </div>

      {/* Stats — inline row */}
      <div style={{
        display: 'flex',
        gap: '14px',
        flexWrap: 'wrap',
      }}>
        {slide.stats.map(stat => (
          <div key={stat.label}>
            <div style={{
              fontSize: '18px',
              fontWeight: 800,
              color: stat.color || '#F8FAFC',
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1,
              marginBottom: '2px',
            }}>
              <AnimatedNumber value={stat.value} />
              {stat.suffix && <span style={{ fontSize: '11px', fontWeight: 500, opacity: 0.7 }}>{stat.suffix}</span>}
            </div>
            <div style={{
              fontSize: '9px',
              fontWeight: 600,
              color: 'rgba(148,163,184,0.5)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}>
              {stat.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
