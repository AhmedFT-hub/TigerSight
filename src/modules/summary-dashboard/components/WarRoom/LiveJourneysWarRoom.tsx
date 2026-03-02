import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import WarRoomNetworkMap from './WarRoomNetworkMap'
import SlideOverlay from './SlideOverlay'
import SlideProgressBar from './SlideProgressBar'
import { buildSlides } from './warRoomSlides'
import type { SlideConfig } from './warRoomSlides'
import {
  fetchLiveJourneys,
  fetchExceptions,
} from '../../data/warRoomApiService'
import type {
  LiveVehicle,
  ExceptionDetail,
} from '../../data/warRoomApiService'
import TigerSightPanel from '../TigerSightPanel'
import { analyzeOverview } from '../../data/tigerSightEngine'

function LiveBadge({ vehicleCount, isPaused }: { vehicleCount: number; isPaused: boolean }) {
  const [time, setTime] = useState(() => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }))

  useEffect(() => {
    const id = setInterval(() => {
      setTime(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }))
    }, 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <div style={{
      position: 'absolute', bottom: '16px', right: '16px',
      display: 'flex', alignItems: 'center', gap: '6px',
      padding: '4px 10px', borderRadius: '8px',
      background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(10px)',
      WebkitBackdropFilter: 'blur(10px)',
      border: '1px solid rgba(148,163,184,0.06)',
      zIndex: 20, pointerEvents: 'none',
    }}>
      <span style={{
        width: '6px', height: '6px', borderRadius: '50%',
        backgroundColor: isPaused ? '#FBBF24' : '#22C55E',
      }} />
      <span style={{ fontSize: '9px', fontWeight: 600, color: 'rgba(226,232,240,0.5)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
        {isPaused ? 'Paused' : 'Live'}
      </span>
      <span style={{ fontSize: '9px', color: 'rgba(148,163,184,0.4)', fontVariantNumeric: 'tabular-nums' }}>
        {time}
      </span>
    </div>
  )
}

export default function LiveJourneysWarRoom() {
  const [vehicles, setVehicles] = useState<LiveVehicle[]>([])
  const [exceptions, setExceptions] = useState<ExceptionDetail[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [progress, setProgress] = useState(0)
  const [animT, setAnimT] = useState(0)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const progressRef = useRef<number>(0)
  const slideStartRef = useRef<number>(Date.now())

  const animRafRef = useRef<number>(0)
  const animStartRef = useRef<number>(0)

  useEffect(() => {
    let cancelled = false

    const loadData = async () => {
      try {
        setIsLoading(true)
        const [vehicleData, exceptionData] = await Promise.all([
          fetchLiveJourneys(),
          fetchExceptions(),
        ])
        if (!cancelled) {
          setVehicles(vehicleData)
          setExceptions(exceptionData)
        }
      } catch (err) {
        console.error('[WarRoom] Failed to load data:', err)
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    loadData()
    return () => { cancelled = true }
  }, [])

  const slides: SlideConfig[] = useMemo(() => {
    if (vehicles.length === 0) return []
    return buildSlides(vehicles, exceptions)
  }, [vehicles, exceptions])

  const tigerSightInsight = useMemo(() => {
    if (vehicles.length === 0) return null
    return analyzeOverview({ vehicles, exceptions })
  }, [vehicles, exceptions])

  const currentSlide = slides[currentIndex] ?? null

  const goToSlide = useCallback((index: number) => {
    setCurrentIndex(index)
    setProgress(0)
    progressRef.current = 0
    slideStartRef.current = Date.now()
  }, [])

  const advanceSlide = useCallback(() => {
    setCurrentIndex(prev => (prev + 1) % slides.length)
    setProgress(0)
    progressRef.current = 0
    slideStartRef.current = Date.now()
  }, [slides.length])

  const togglePause = useCallback(() => {
    setIsPaused(prev => !prev)
  }, [])

  const [hovered, setHovered] = useState(false)
  const effectivePaused = isPaused || hovered

  // Entry animation — runs a RAF loop for animDurationMs on each slide change
  useEffect(() => {
    if (!currentSlide || isLoading) return

    const animDuration = currentSlide.animDurationMs ?? 2500
    animStartRef.current = performance.now()
    setAnimT(0)

    const tick = () => {
      const elapsed = performance.now() - animStartRef.current
      const rawT = Math.min(elapsed / animDuration, 1)
      const eased = 1 - Math.pow(1 - rawT, 3)
      setAnimT(eased)
      if (rawT < 1) animRafRef.current = requestAnimationFrame(tick)
    }

    animRafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(animRafRef.current)
  }, [currentIndex, isLoading])

  // Auto-advance timer with progress tracking
  useEffect(() => {
    if (slides.length === 0 || effectivePaused || isLoading) {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      return
    }

    const durationMs = currentSlide?.durationMs ?? 12000
    slideStartRef.current = Date.now() - (progressRef.current * durationMs)

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - slideStartRef.current
      const p = Math.min(elapsed / durationMs, 1)
      progressRef.current = p
      setProgress(p)

      if (p >= 1) {
        advanceSlide()
      }
    }, 50)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [slides.length, effectivePaused, isLoading, currentIndex, currentSlide?.durationMs, advanceSlide])

  // Build layers with current animT — rebuilds every animation frame during entry
  const layers = useMemo(() => {
    if (!currentSlide) return []
    return currentSlide.buildLayers(animT)
  }, [currentSlide, animT])

  const viewState = currentSlide?.viewState ?? {
    longitude: 78.9629, latitude: 22.5937, zoom: 4.5, pitch: 0, bearing: 0,
    minZoom: 3, maxZoom: 15, transitionDuration: 0, transitionInterpolator: undefined as any,
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 140px)',
        minHeight: '500px',
        backgroundColor: '#000000',
        position: 'relative',
        overflow: 'hidden',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <style>{`
        @keyframes wr-pulse-ring {
          0% { transform: translate(-50%, -50%) scale(0.3); opacity: 0.7; }
          80% { transform: translate(-50%, -50%) scale(1); opacity: 0; }
          100% { transform: translate(-50%, -50%) scale(1); opacity: 0; }
        }
        @keyframes wr-dot-bounce {
          0%, 80%, 100% { transform: scale(0.4); opacity: 0.3; }
          40% { transform: scale(1); opacity: 1; }
        }
        @keyframes wr-fade-in {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        <WarRoomNetworkMap
          viewState={viewState}
          layers={layers}
          isLoading={isLoading && vehicles.length === 0}
        />

        {slides.length > 0 && (
          <SlideProgressBar
            slides={slides}
            currentIndex={currentIndex}
            isPaused={effectivePaused}
            onGoToSlide={goToSlide}
            onTogglePause={togglePause}
            progress={progress}
          />
        )}

        <SlideOverlay slide={currentSlide} slideIndex={currentIndex} />
        <LiveBadge vehicleCount={vehicles.length} isPaused={effectivePaused} />

        {/* TigerSight AI — top center bar */}
        <div style={{
          position: 'absolute',
          top: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'min(90%, 1200px)',
          zIndex: 15,
        }}>
          <TigerSightPanel compact defaultCollapsed insight={tigerSightInsight} isLoading={isLoading} />
        </div>
      </div>
    </div>
  )
}
