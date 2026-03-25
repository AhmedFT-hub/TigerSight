import { useState, useEffect, useRef } from 'react'
import type { SlideConfig } from './warRoomSlides'

interface SlideProgressBarProps {
  slides: SlideConfig[]
  currentIndex: number
  isPaused: boolean
  onGoToSlide: (index: number) => void
  onTogglePause: () => void
  progress: number
}

export default function SlideProgressBar({
  slides,
  currentIndex,
  isPaused,
  onGoToSlide,
  onTogglePause,
  progress,
}: SlideProgressBarProps) {
  const [hoveredDot, setHoveredDot] = useState<number | null>(null)
  const barRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        onGoToSlide((currentIndex + 1) % slides.length)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        onGoToSlide((currentIndex - 1 + slides.length) % slides.length)
      } else if (e.key === ' ') {
        e.preventDefault()
        onTogglePause()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [currentIndex, slides.length, onGoToSlide, onTogglePause])

  const currentSlide = slides[currentIndex]

  return (
    <div
      ref={barRef}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 30,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Thin progress bar */}
      <div style={{
        height: '3px',
        backgroundColor: 'rgba(255,255,255,0.06)',
        position: 'relative',
        overflow: 'hidden',
      }}>
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          height: '100%',
          width: `${progress * 100}%`,
          backgroundColor: currentSlide?.accentColor ?? '#6366F1',
          transition: 'width 0.3s linear',
          boxShadow: `0 0 12px ${currentSlide?.accentColor ?? '#6366F1'}40`,
        }} />
      </div>

      {/* Controls row */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '6px 16px',
        background: 'linear-gradient(180deg, rgba(15,23,42,0.4) 0%, rgba(15,23,42,0) 100%)',
      }}>
        {/* Left: slide counter + title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: '200px' }}>
          <span style={{
            fontSize: '11px',
            fontWeight: 700,
            color: currentSlide?.accentColor ?? 'rgba(226,232,240,0.5)',
            fontVariantNumeric: 'tabular-nums',
            letterSpacing: '0.06em',
          }}>
            {String(currentIndex + 1).padStart(2, '0')}
          </span>
          <span style={{ width: '1px', height: '12px', backgroundColor: 'rgba(148,163,184,0.15)' }} />
          <span style={{
            fontSize: '11px',
            fontWeight: 600,
            color: 'rgba(226,232,240,0.6)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {currentSlide?.title ?? ''}
          </span>
        </div>

        {/* Center: dot indicators */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {slides.map((slide, idx) => {
            const isActive = idx === currentIndex
            const isHovered = hoveredDot === idx
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => onGoToSlide(idx)}
                onMouseEnter={() => setHoveredDot(idx)}
                onMouseLeave={() => setHoveredDot(null)}
                title={slide.title}
                style={{
                  width: isActive ? '24px' : isHovered ? '14px' : '8px',
                  height: '8px',
                  borderRadius: '4px',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  backgroundColor: isActive
                    ? slide.accentColor
                    : isHovered
                      ? 'rgba(226,232,240,0.5)'
                      : 'rgba(226,232,240,0.2)',
                  transition: 'all 0.25s ease',
                  boxShadow: isActive ? `0 0 8px ${slide.accentColor}50` : 'none',
                }}
              />
            )
          })}
        </div>

        {/* Right: pause/play button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: '120px', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onTogglePause}
            title={isPaused ? 'Play (Space)' : 'Pause (Space)'}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: '1px solid rgba(148,163,184,0.2)',
              backgroundColor: 'rgba(255,255,255,0.06)',
              color: '#E2E8F0',
              cursor: 'pointer',
              transition: 'all 0.15s',
              padding: 0,
            }}
          >
            {isPaused ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
