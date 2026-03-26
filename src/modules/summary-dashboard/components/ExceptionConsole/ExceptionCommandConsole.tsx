import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Tabs, TabsList, TabsTrigger } from 'ft-design-system'
import ExceptionSummaryPanel, { type LeftPanelView } from './ExceptionSummaryPanel'
import ExceptionNetworkMap from './ExceptionNetworkMap'
import ExceptionFeedPanel from './ExceptionFeedPanel'
import JourneyDetailOverlay from './JourneyDetailOverlay'
import TigerSightAnalysisOverlay from './TigerSightAnalysisOverlay'
import TigerSightMapEffect from './TigerSightMapEffect'
import NetworkGlobeLoader from '../Network/NetworkGlobeLoader'
import MapillaryStreetView from './MapillaryStreetView'
import {
  fetchExceptionCountFromApi,
  fetchExceptionDimensionBreakdowns,
} from '../../data/exceptionCommandService'
import type {
  ExceptionItem,
  Severity,
  ExceptionCategory,
  SeveritySummary,
  CategorySummary,
  DelayBuckets,
  DimensionCount,
  ExceptionCountResult,
} from '../../data/exceptionCommandService'
import { fetchLiveVehicleLocations, enrichVehiclesWithBearing, fetchJourneyTrackingDetails, fetchJourneyAlerts, fetchJourneyPath, type LiveVehicleLocation, type LiveLiteFilters, type JourneyTrackingDetails, type JourneyAlert, type PathPoint } from '../../data/liveVehicleService'
import TigerSightPanel from '../TigerSightPanel'
import { analyzeExceptions } from '../../data/tigerSightEngine'
import { generateFleetInsight } from '../../data/ai/fleetInsightService'
import { snapPathToRoads, snapPingsToNearestRoad } from '../../data/osrmRoadSnapService'
import { fetchBranchChildren } from '../../data/branchApiService'
import { fetchAlertAgentData } from '../../data/alertTransactionService'
import { apiCache } from '../../data/apiCache'
import { useAuth } from '../../auth/AuthContext'

/* ── View Switcher Dropdown (Live view / Exceptions / Network / Summary Dashboard) ── */
const VIEW_OPTIONS = [
  { id: 'vehicles' as const, label: 'Live view' },
  { id: 'exceptions' as const, label: 'Exceptions' },
  { id: 'network' as const, label: 'Network' },
  { id: 'summary' as const, label: 'Summary Dashboard' },
]

function ViewSwitcherDropdown({ currentView, onViewChange }: {
  currentView: 'vehicles' | 'exceptions'
  onViewChange: (view: 'vehicles' | 'exceptions') => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const currentLabel = VIEW_OPTIONS.find(v => v.id === currentView)?.label || 'Live view'

  return (
    <div ref={ref} style={{ position: 'relative', padding: 'var(--spacing-x4) var(--spacing-x5) 0' }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--spacing-x2)',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          color: 'var(--color-primary)',
          fontSize: 'var(--font-size-lg-rem)',
          fontWeight: 600,
          fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
        }}
      >
        {currentLabel}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div style={{
          position: 'absolute',
          top: '100%',
          left: 'var(--spacing-x5)',
          marginTop: 'var(--spacing-x1)',
          minWidth: 200,
          background: 'var(--color-bg-primary)',
          border: '1px solid var(--color-border-primary)',
          borderRadius: 'var(--radius-md)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
          zIndex: 100,
          overflow: 'hidden',
        }}>
          {VIEW_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                if (opt.id === 'vehicles' || opt.id === 'exceptions') {
                  onViewChange(opt.id)
                }
                setOpen(false)
              }}
              style={{
                width: '100%',
                padding: 'var(--spacing-x2) var(--spacing-x4)',
                border: 'none',
                background: currentView === opt.id ? 'var(--color-bg-secondary)' : 'transparent',
                color: 'var(--color-primary)',
                fontSize: 'var(--font-size-sm-rem)',
                fontWeight: currentView === opt.id ? 600 : 400,
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              {opt.label}
              {currentView === opt.id && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Delay bucket configuration: UI label → hour range string for client-side filtering */
export interface DelayBucketConfig {
  key: string        // internal key, e.g. '0-6'
  label: string      // display label, e.g. '0-6 hrs'
  color: string      // dot/border color
  apiValue: string   // hour range string, e.g. '0-6h', '24-48h', '72h+'
}

const DEFAULT_DELAY_BUCKETS: DelayBucketConfig[] = [
  { key: '0-6', label: '0-6 hrs', color: '#F59E0B', apiValue: '0-6h' },
  { key: '6-12', label: '6-12 hrs', color: '#FF6B00', apiValue: '6-12h' },
  { key: '12+', label: '12+ hrs', color: '#EF4444', apiValue: '12h+' },
]

function loadBucketConfig(): DelayBucketConfig[] {
  try {
    const stored = sessionStorage.getItem('delay-bucket-config')
    if (stored) return JSON.parse(stored)
  } catch {}
  return DEFAULT_DELAY_BUCKETS
}

/** Map status tab labels → API journey_status values for server-side filtering */
const STATUS_TO_JOURNEY_STATUS: Record<string, string> = {
  'En route to loading': 'BEFORE_ORIGIN',
  'At Plant': 'AT_ORIGIN',
  'In-Transit': 'IN_TRANSIT',
  'At Destination': 'AT_DESTINATION',
  'Last Mile': 'IN_TRANSIT', // fetches IN_TRANSIT, then client-side filters by proximity to destination
}

/** Haversine distance between two lat/lng points in km */
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const STATUS_TABS = ['All', 'En route to loading', 'At Plant', 'In-Transit', 'At Destination', 'Last Mile'] as const

/** Map status tab labels → milestone keys used in the count API breakdown */
const STATUS_TO_MILESTONE: Record<string, string> = {
  'En route to loading': 'BEFORE_ORIGIN',
  'At Plant': 'AT_ORIGIN',
  'In-Transit': 'IN_TRANSIT',
  'At Destination': 'AT_DESTINATION',
  'Last Mile': 'IN_TRANSIT',
}

const STATUS_TABS_LABEL: Record<string, string> = {
  BEFORE_ORIGIN: 'En route to loading',
  AT_ORIGIN: 'At Plant',
  IN_TRANSIT: 'In-Transit',
  AT_DESTINATION: 'At Destination',
}

const CATEGORY_LABELS: Record<ExceptionCategory, string> = {
  long_stoppages: 'Long Stoppages',
  reporting_delays: 'Reporting Delay',
  route_deviations: 'Route Deviations',
  diversions: 'Diversions',
  detention: 'Detention',
}

export default function ExceptionCommandConsole() {
  const { user } = useAuth()
  // Group login = branchId is empty or not a BRH-/BRN- fteid
  const isGroupLogin = useMemo(() => {
    const bid = user?.branchId
    return !bid || !(bid.startsWith('BRH-') || bid.startsWith('BRN-'))
  }, [user?.branchId])

  const [introComplete, setIntroComplete] = useState(false)
  const [exceptions] = useState<ExceptionItem[]>([])
  const [severitySummary, setSeveritySummary] = useState<SeveritySummary | null>(null)
  const [categorySummary, setCategorySummary] = useState<CategorySummary[]>([])

  const [isLoading, setIsLoading] = useState(true)
  const [realDataReady, setRealDataReady] = useState(false)

  const [activeSeverityFilter, setActiveSeverityFilter] = useState<Severity | null>(null)
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<ExceptionCategory | null>(null)
  const [activeDelayBucket, setActiveDelayBucket] = useState<string | null>(null)
  const [activeDimensionFilter, setActiveDimensionFilter] = useState<{ type: 'branch' | 'transporter' | 'consignee'; name: string } | null>(null)
  const [activeStatusTab, setActiveStatusTab] = useState<string>('All')

  // Dropdown filters
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('')
  const [selectedTransporterFilter, setSelectedTransporterFilter] = useState<string>('')
  const [branchOptions, setBranchOptions] = useState<{ value: string; label: string }[]>([])
  const [isDropdownFiltering, setIsDropdownFiltering] = useState(false)
  const [dropdownFilterError, setDropdownFilterError] = useState<string | null>(null)

  const [liveVehicles, setLiveVehicles] = useState<LiveVehicleLocation[]>([])
  const [allVehiclesCache, setAllVehiclesCache] = useState<LiveVehicleLocation[]>([])
  const [isDelayFiltering, setIsDelayFiltering] = useState(false)
  const [lastMileRadiusKm, setLastMileRadiusKm] = useState(100)

  // Street view
  const [streetViewMode, setStreetViewMode] = useState(false)
  const [streetViewCoords, setStreetViewCoords] = useState<{ lat: number; lng: number } | null>(null)

  const handleStreetViewClick = useCallback((lat: number, lng: number) => {
    setStreetViewCoords({ lat, lng })
  }, [])

  const handleStreetViewClose = useCallback(() => {
    setStreetViewCoords(null)
    setStreetViewMode(false)
  }, [])

  // Customizable delay bucket config (persisted per session)
  const [delayBucketConfig, setDelayBucketConfig] = useState<DelayBucketConfig[]>(loadBucketConfig)

  const handleBucketConfigChange = useCallback((config: DelayBucketConfig[]) => {
    setDelayBucketConfig(config)
    sessionStorage.setItem('delay-bucket-config', JSON.stringify(config))
  }, [])

  /** Full count API result — kept so we can derive per-milestone data when status tab changes */
  const [countResult, setCountResult] = useState<ExceptionCountResult | null>(null)
  const [totalDelayed, setTotalDelayed] = useState<number | null>(null)
  const [delayBuckets, setDelayBuckets] = useState<DelayBuckets | null>(null)
  const [transporterBreakdown, setTransporterBreakdown] = useState<DimensionCount[] | null>(null)
  const [branchBreakdown, setBranchBreakdown] = useState<DimensionCount[] | null>(null)
  const [consigneeBreakdown, setConsigneeBreakdown] = useState<DimensionCount[] | null>(null)
  const [routeBreakdown, setRouteBreakdown] = useState<DimensionCount[] | null>(null)

  const [viewMode, setViewMode] = useState<LeftPanelView>('vehicles')
  const [selectedExceptionId, setSelectedExceptionId] = useState<string | null>(null)
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null)
  const [selectedVehicleStatus, setSelectedVehicleStatus] = useState<string | null>(null)
  const [detailException, setDetailException] = useState<ExceptionItem | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [isFeedCollapsed, setIsFeedCollapsed] = useState(false)
  const [vehicleTrackingDetails, setVehicleTrackingDetails] = useState<JourneyTrackingDetails | null>(null)
  const [journeyAlerts, setJourneyAlerts] = useState<JourneyAlert[]>([])
  const [alertAgentDataMap, setAlertAgentDataMap] = useState<Map<string, { status: string; reason: string | null; confidence: number }>>(new Map())
  const [journeyPath, setJourneyPath] = useState<PathPoint[]>([])
  const [rawGpsPings, setRawGpsPings] = useState<PathPoint[]>([])
  const [truePathDistanceKm, setTruePathDistanceKm] = useState<number | null>(null)
  const [hoveredAlertId, setHoveredAlertId] = useState<string | null>(null)
  const [showAIOverlay, setShowAIOverlay] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [vehicleSearchQuery, setVehicleSearchQuery] = useState('')

  // When TigerSight analysis activates, hide detail panel so map is fully visible
  useEffect(() => {
    if (showAIOverlay) {
      setIsDetailOpen(false)
    }
  }, [showAIOverlay])

  // ── Replay animation state ──
  const [isReplaying, setIsReplaying] = useState(false)
  const [isReplayPaused, setIsReplayPaused] = useState(false)
  const [replayProgress, setReplayProgress] = useState(0)
  const [isFollowingReplay, setIsFollowingReplay] = useState(false)
  const [replaySpeed, setReplaySpeed] = useState(0.5) // 0.5, 1, 2, 4
  const replayTimerRef = useRef<number>(0)
  const replaySpeedRef = useRef(replaySpeed)
  const replayPausedProgressRef = useRef(0)
  replaySpeedRef.current = replaySpeed
  const REPLAY_DURATION_MS = 30000 // 30 seconds for full replay at 1x

  // Delta-time animation loop — re-reads speed every frame so mid-replay changes take effect
  useEffect(() => {
    if (!isReplaying || isReplayPaused) return
    let lastTime = performance.now()
    let currentProgress = replayPausedProgressRef.current
    const animate = (now: number) => {
      const dt = now - lastTime
      lastTime = now
      const speed = replaySpeedRef.current
      const increment = dt / (REPLAY_DURATION_MS / speed)
      currentProgress = Math.min(1, currentProgress + increment)
      setReplayProgress(currentProgress)
      if (currentProgress < 1) {
        replayTimerRef.current = requestAnimationFrame(animate)
      } else {
        // Replay finished — stop, keep detail overlay as-is
        setIsReplaying(false)
        setIsReplayPaused(false)
        setReplayProgress(0)
        replayPausedProgressRef.current = 0
      }
    }
    replayTimerRef.current = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(replayTimerRef.current)
  }, [isReplaying, isReplayPaused])

  // Reset replay when vehicle selection changes
  useEffect(() => {
    cancelAnimationFrame(replayTimerRef.current)
    setIsReplaying(false)
    setIsReplayPaused(false)
    setReplayProgress(0)
    replayPausedProgressRef.current = 0
    setIsFollowingReplay(false)
    setReplaySpeed(0.5) // reset to default speed
    setHoveredAlertId(null)
  }, [selectedVehicleId, selectedExceptionId])

  // Play/Pause toggle
  const handleReplayPlayPause = useCallback(() => {
    if (!isReplaying) {
      // Start fresh — minimize the right overlay, keep vehicle selected
      setIsDetailOpen(false)
      replayPausedProgressRef.current = 0
      setReplayProgress(0)
      setIsReplayPaused(false)
      setIsReplaying(true)
    } else if (isReplayPaused) {
      // Resume from paused position
      setIsReplayPaused(false)
    } else {
      // Pause — save current progress
      cancelAnimationFrame(replayTimerRef.current)
      replayPausedProgressRef.current = replayProgress
      setIsReplayPaused(true)
    }
  }, [isReplaying, isReplayPaused, replayProgress])

  // Stop — reset replay state, map will fly back to truck's live position
  const handleReplayStop = useCallback(() => {
    cancelAnimationFrame(replayTimerRef.current)
    setIsReplaying(false)
    setIsReplayPaused(false)
    setReplayProgress(0)
    replayPausedProgressRef.current = 0
    setIsFollowingReplay(false)
    setReplaySpeed(0.5) // reset to default speed
  }, [])

  const handleFollowToggle = useCallback(() => {
    setIsFollowingReplay(prev => !prev)
  }, [])

  // Seek to a specific progress position (0-1)
  const handleReplaySeek = useCallback((progress: number) => {
    const clamped = Math.max(0, Math.min(1, progress))
    cancelAnimationFrame(replayTimerRef.current)
    replayPausedProgressRef.current = clamped
    setReplayProgress(clamped)
    if (!isReplaying) {
      setIsReplaying(true)
      setIsReplayPaused(true)
    } else if (!isReplayPaused) {
      // Was playing — briefly pause then resume so effect re-fires
      setIsReplayPaused(true)
      setTimeout(() => setIsReplayPaused(false), 0)
    }
  }, [isReplaying, isReplayPaused])

  // Skip forward/backward by a delta fraction
  const handleReplaySkip = useCallback((delta: number) => {
    const current = isReplayPaused ? replayPausedProgressRef.current : replayProgress
    handleReplaySeek(current + delta)
  }, [isReplayPaused, replayProgress, handleReplaySeek])

  // Fetch journey tracking details + alerts + path when a vehicle or exception is selected
  useEffect(() => {
    // Determine journey ID: from selected vehicle or from selected exception's vehicle.journeyId
    const journeyId = selectedVehicleId
      || (selectedExceptionId ? exceptions.find(e => e.id === selectedExceptionId)?.vehicle?.journeyId : null)
    if (!journeyId) {
      setVehicleTrackingDetails(null)
      setJourneyAlerts([])
      setAlertAgentDataMap(new Map())
      setJourneyPath([])
      return
    }
    let cancelled = false
    const load = async () => {
      // Invalidate cached data for this journey on manual refresh
      if (refreshTick > 0) {
        apiCache.invalidateByPrefix(`journey:tracking:${journeyId}`)
        apiCache.invalidateByPrefix(`journey:alerts:${journeyId}`)
        apiCache.invalidateByPrefix(`journey:path:${journeyId}`)
        // Clear current data to show loading state during refresh
        setVehicleTrackingDetails(null)
        setJourneyAlerts([])
        setJourneyPath([])
      }
      const [details, alerts, pathPoints] = await Promise.all([
        fetchJourneyTrackingDetails(journeyId).catch(() => null),
        fetchJourneyAlerts(journeyId).catch(() => [] as JourneyAlert[]),
        fetchJourneyPath(journeyId).catch(() => [] as PathPoint[]),
      ])
      if (!cancelled) {
        setVehicleTrackingDetails(details)
        setJourneyAlerts(alerts)
        // Fetch agent data for each alert (for map tooltip enrichment)
        if (alerts.length > 0) {
          const agentMap = new Map<string, { status: string; reason: string | null; confidence: number }>()
          Promise.allSettled(
            alerts.map(a =>
              fetchAlertAgentData(a.alert_id).then(data => {
                if (data) {
                  const reason = data.workflow?.escalations
                    ?.flatMap(e => e.stages)
                    ?.find(s => s.analysis?.llm_analysis)
                    ?.analysis?.llm_analysis ?? null
                  agentMap.set(a.alert_id, {
                    status: data.transaction.status,
                    reason,
                    confidence: data.transaction.confidence_score,
                  })
                }
              })
            )
          ).then(() => {
            if (!cancelled) setAlertAgentDataMap(new Map(agentMap))
          })
        } else {
          setAlertAgentDataMap(new Map())
        }
        setJourneyPath(pathPoints)
        setRawGpsPings(pathPoints)
        setTruePathDistanceKm(null)

        // Progressive enhancement: route GPS pings through real roads (traveled path only)
        if (pathPoints.length >= 2) {
          snapPathToRoads(pathPoints).then(snapResult => {
            if (!cancelled && snapResult.path !== pathPoints) {
              setJourneyPath(snapResult.path)
            }
            if (!cancelled && snapResult.roadDistanceKm != null) {
              setTruePathDistanceKm(snapResult.roadDistanceKm)
            }
          })
          // Snap raw pings to nearest road (for Show Pings feature)
          snapPingsToNearestRoad(pathPoints).then(snapped => {
            if (!cancelled) setRawGpsPings(snapped)
          })
        }
      }
    }
    load()
    return () => { cancelled = true }
  }, [selectedVehicleId, selectedExceptionId, exceptions, refreshTick])

  // Fetch real API data — globe stays visible until this completes
  useEffect(() => {
    let cancelled = false
    const loadRealData = async () => {
      const [apiCountResult, dimensionResult, vehicles] = await Promise.all([
        fetchExceptionCountFromApi().catch(() => null),
        fetchExceptionDimensionBreakdowns().catch(() => null),
        fetchLiveVehicleLocations().catch(err => {
          console.warn('[ExceptionConsole] Live vehicles fetch failed, using empty list:', err)
          return [] as LiveVehicleLocation[]
        }),
      ])
      // Enrich vehicles with destination bearing (non-blocking)
      const enrichedVehicles = await enrichVehiclesWithBearing(vehicles).catch(() => vehicles)
      if (!cancelled) {
        setLiveVehicles(enrichedVehicles)
        setAllVehiclesCache(enrichedVehicles)
        if (apiCountResult) {
          setCountResult(apiCountResult)
          setSeveritySummary(apiCountResult.severitySummary ?? {
            critical: 0,
            high: 0,
            medium: 0,
            low: apiCountResult.total,
          })
          setCategorySummary(apiCountResult.categorySummary)
          setTotalDelayed(apiCountResult.totalDelayed)
          const db = apiCountResult.delayBuckets
          if (db['0-6h'] > 0 || db['6-12h'] > 0 || db['12h+'] > 0) {
            setDelayBuckets(db)
          }
        }
        if (dimensionResult) {
          setTransporterBreakdown(dimensionResult.transporterBreakdown)
          setBranchBreakdown(dimensionResult.branchBreakdown)
          setConsigneeBreakdown(dimensionResult.consigneeBreakdown)
          setRouteBreakdown(dimensionResult.routeBreakdown)
        }
        setIsLoading(false)
        setRealDataReady(true)
      }
    }
    loadRealData()
    return () => { cancelled = true }
  }, [])

  // Helper: get the Last Mile vehicle subset from the cache
  const lastMileVehicles = useMemo(() => {
    return allVehiclesCache.filter(v => {
      if (!v.destLat || !v.destLng || !v.latitude || !v.longitude) return false
      if (v.journeyStatus !== 'IN_TRANSIT') return false
      return haversineKm(v.latitude, v.longitude, v.destLat, v.destLng) <= lastMileRadiusKm
    })
  }, [allVehiclesCache, lastMileRadiusKm])

  // Delay bucket filtering: try client-side first, fall back to server-side API re-fetch
  useEffect(() => {
    const isLastMile = activeStatusTab === 'Last Mile'

    if (!activeDelayBucket) {
      // No bucket filter — if Last Mile is active, restore last-mile vehicles; otherwise restore full cache
      if (isLastMile) {
        setLiveVehicles(lastMileVehicles)
      } else if (allVehiclesCache.length > 0) {
        setLiveVehicles(allVehiclesCache)
      }
      setIsDelayFiltering(false)
      return
    }
    const bucketCfg = delayBucketConfig.find(b => b.key === activeDelayBucket)
    if (!bucketCfg) return

    // Parse hour range from apiValue
    const api = bucketCfg.apiValue
    let minMins = 0
    let maxMins = Infinity
    const plusMatch = api.match(/^(\d+)h?\+$/)
    const rangeMatch = api.match(/^(\d+)-(\d+)/)
    if (plusMatch) {
      minMins = parseInt(plusMatch[1]) * 60
    } else if (rangeMatch) {
      minMins = parseInt(rangeMatch[1]) * 60
      maxMins = parseInt(rangeMatch[2]) * 60
    }

    // Last Mile: always filter client-side from the proximity-filtered set
    if (isLastMile) {
      const filtered = lastMileVehicles.filter(v => {
        const d = v.delayMinutes
        if (d == null) return false
        return d >= minMins && d < maxMins
      })
      console.log(`[DelayBucket] Last Mile client-side filter ${bucketCfg.label}: ${filtered.length}/${lastMileVehicles.length} vehicles`)
      setLiveVehicles(filtered)
      setIsDelayFiltering(false)
      return
    }

    // Check if we have client-side delay data available
    const source = allVehiclesCache.length > 0 ? allVehiclesCache : liveVehicles
    const vehiclesWithDelay = source.filter(v => v.delayMinutes != null && v.delayMinutes > 0)

    if (vehiclesWithDelay.length > 0) {
      // Client-side filtering — delay data is available
      const filtered = source.filter(v => {
        const d = v.delayMinutes
        if (d == null) return false
        return d >= minMins && d < maxMins
      })
      console.log(`[DelayBucket] Client-side filter ${bucketCfg.label}: ${filtered.length}/${source.length} vehicles`)
      setLiveVehicles(filtered)
      setIsDelayFiltering(false)
    } else {
      // Server-side filtering — re-fetch from live-lite API with delay_in_minutes_tb[]
      const API_BUCKET_MAP: Record<string, string> = {
        '0-6h': '0-6h', '6-12h': '6-12h', '12h+': '12h+',
        '0-6': '0-6h', '6-12': '6-12h', '12+': '12h+',
      }
      const apiBucket = API_BUCKET_MAP[bucketCfg.apiValue] || bucketCfg.apiValue
      console.log(`[DelayBucket] Server-side fetch with delay_in_minutes_tb=${apiBucket}`)
      setIsDelayFiltering(true)
      let cancelled = false
      fetchLiveVehicleLocations({ delayBuckets: [apiBucket] })
        .then(vehicles => enrichVehiclesWithBearing(vehicles).catch(() => vehicles))
        .then(vehicles => {
          if (!cancelled) {
            console.log(`[DelayBucket] Server filter returned ${vehicles.length} vehicles`)
            setLiveVehicles(vehicles)
            setIsDelayFiltering(false)
          }
        })
        .catch(err => {
          console.warn('[DelayBucket] Server-side filter failed:', err)
          if (!cancelled) setIsDelayFiltering(false)
        })
      return () => { cancelled = true }
    }
  }, [activeDelayBucket, activeStatusTab, delayBucketConfig, allVehiclesCache, lastMileVehicles])

  // Load branch options from get_child API
  useEffect(() => {
    let cancelled = false
    fetchBranchChildren()
      .then(options => {
        if (cancelled) return
        const withFteid = options.filter(o => o.value)
        setBranchOptions(withFteid)
        console.log(`[BranchFilter] Loaded ${withFteid.length} branches:`, withFteid.slice(0, 3).map(o => `${o.label}=${o.value}`))
      })
      .catch(err => {
        console.error('[BranchFilter] Failed to load branches:', err)
      })
    return () => { cancelled = true }
  }, [])

  // Derive transporter options from breakdown
  const transporterOptions = useMemo(() => {
    if (!transporterBreakdown) return []
    return transporterBreakdown.filter(t => t.fteid).map(t => ({ value: t.fteid!, label: t.name }))
  }, [transporterBreakdown])

  // Unified filter effect: re-fetch live-lite when status tab, branch, or transporter changes
  useEffect(() => {
    const journeyStatus = STATUS_TO_JOURNEY_STATUS[activeStatusTab]
    const hasDropdownFilter = !!(selectedBranchFilter || selectedTransporterFilter)
    const hasStatusFilter = !!journeyStatus
    const isLastMile = activeStatusTab === 'Last Mile'

    if (!hasDropdownFilter && !hasStatusFilter) {
      // "All" with no dropdown filters — restore cached default list
      if (allVehiclesCache.length > 0) setLiveVehicles(allVehiclesCache)
      setIsDropdownFiltering(false)
      setDropdownFilterError(null)
      return
    }

    const filters: LiveLiteFilters = {}
    if (journeyStatus) filters.journeyStatus = journeyStatus
    if (selectedBranchFilter) filters.branchView = selectedBranchFilter
    if (selectedTransporterFilter) filters.transporterFteid = selectedTransporterFilter

    console.log(`[VehicleFilter] Fetching live-lite with:`, filters)
    if (hasDropdownFilter) {
      setIsDropdownFiltering(true)
      setDropdownFilterError(null)
    }
    let cancelled = false

    fetchLiveVehicleLocations(filters)
      .then(vehicles => enrichVehiclesWithBearing(vehicles).catch(() => vehicles))
      .then(vehicles => {
        if (cancelled) return
        // Last Mile: post-filter to only vehicles within radius of destination
        if (isLastMile) {
          vehicles = vehicles.filter(v => {
            if (!v.destLat || !v.destLng || !v.latitude || !v.longitude) return false
            const dist = haversineKm(v.latitude, v.longitude, v.destLat, v.destLng)
            return dist <= lastMileRadiusKm
          })
          console.log(`[VehicleFilter] Last Mile: ${vehicles.length} vehicles within ${lastMileRadiusKm}km of destination`)
        }
        console.log(`[VehicleFilter] Got ${vehicles.length} vehicles`)
        setLiveVehicles(vehicles)
        setIsDropdownFiltering(false)
      })
      .catch(err => {
        console.error('[VehicleFilter] Failed:', err)
        if (!cancelled) {
          setIsDropdownFiltering(false)
          setDropdownFilterError(String(err?.message || err))
        }
      })

    return () => { cancelled = true }
  }, [activeStatusTab, selectedBranchFilter, selectedTransporterFilter, allVehiclesCache, lastMileRadiusKm])

  // Re-derive categorySummary and delayBuckets when status tab changes
  useEffect(() => {
    if (!countResult) return
    const isLastMile = activeStatusTab === 'Last Mile'

    // Last Mile: compute delay data client-side from proximity-filtered vehicles
    if (isLastMile) {
      // Count delay buckets from ALL last-mile vehicles with delayMinutes > 0
      // (matches the filter logic so counts equal what clicking a bucket shows)
      let b0_6 = 0, b6_12 = 0, b12plus = 0
      for (const v of lastMileVehicles) {
        const mins = v.delayMinutes
        if (mins == null || mins <= 0) continue
        if (mins >= 720) b12plus++
        else if (mins >= 360) b6_12++
        else b0_6++
      }
      setTotalDelayed(b0_6 + b6_12 + b12plus)
      if (b0_6 > 0 || b6_12 > 0 || b12plus > 0) {
        setDelayBuckets({ '0-6h': b0_6, '6-12h': b6_12, '12h+': b12plus })
      } else {
        setDelayBuckets(null)
      }

      // Category/alert counts from last mile vehicles — derived from each vehicle's alerts array
      let longStoppageCount = 0, transitDelayCount = 0, routeDeviationCount = 0
      for (const v of lastMileVehicles) {
        if (v.alerts) {
          for (const a of v.alerts) {
            if (a.alert_name === 'long_stoppage') longStoppageCount++
            else if (a.alert_name === 'transit_delay') transitDelayCount++
            else if (a.alert_name === 'route_deviation') routeDeviationCount++
          }
        }
      }
      setCategorySummary([
        { category: 'long_stoppages', label: CATEGORY_LABELS.long_stoppages, count: longStoppageCount },
        { category: 'reporting_delays', label: CATEGORY_LABELS.reporting_delays, count: transitDelayCount },
        { category: 'route_deviations', label: CATEGORY_LABELS.route_deviations, count: routeDeviationCount },
        { category: 'diversions', label: CATEGORY_LABELS.diversions, count: 0 },
        { category: 'detention', label: CATEGORY_LABELS.detention, count: 0 },
      ])
      return
    }

    const milestoneKey = STATUS_TO_MILESTONE[activeStatusTab]
    if (!milestoneKey) {
      // "All" — use aggregated totals from full count result
      setCategorySummary(countResult.categorySummary)
      setTotalDelayed(countResult.totalDelayed)
      const db = countResult.delayBuckets
      if (db['0-6h'] > 0 || db['6-12h'] > 0 || db['12h+'] > 0) {
        setDelayBuckets(db)
      } else {
        setDelayBuckets(null)
      }
      return
    }
    // Find the specific milestone breakdown
    const milestone = countResult.milestoneBreakdown.find(m => m.milestone === milestoneKey)
    if (milestone) {
      setCategorySummary([
        { category: 'long_stoppages', label: CATEGORY_LABELS.long_stoppages, count: milestone.alerts.long_stoppage },
        { category: 'reporting_delays', label: CATEGORY_LABELS.reporting_delays, count: milestone.alerts.transit_delay },
        { category: 'route_deviations', label: CATEGORY_LABELS.route_deviations, count: milestone.alerts.route_deviation },
        { category: 'diversions', label: CATEGORY_LABELS.diversions, count: 0 },
        { category: 'detention', label: CATEGORY_LABELS.detention, count: 0 },
      ])
      setTotalDelayed(milestone.totalDelayed)
    } else {
      setCategorySummary([
        { category: 'long_stoppages', label: CATEGORY_LABELS.long_stoppages, count: 0 },
        { category: 'reporting_delays', label: CATEGORY_LABELS.reporting_delays, count: 0 },
        { category: 'route_deviations', label: CATEGORY_LABELS.route_deviations, count: 0 },
        { category: 'diversions', label: CATEGORY_LABELS.diversions, count: 0 },
        { category: 'detention', label: CATEGORY_LABELS.detention, count: 0 },
      ])
      setTotalDelayed(0)
    }
    // Use per-milestone delay buckets
    if (milestone) {
      const db = milestone.delayBuckets
      if (db['0-6h'] > 0 || db['6-12h'] > 0 || db['12h+'] > 0) {
        setDelayBuckets(db)
      } else {
        setDelayBuckets(null)
      }
    } else {
      setDelayBuckets(null)
    }
  }, [activeStatusTab, countResult, lastMileVehicles])

  const lastMileCount = lastMileVehicles.length

  // statusFilteredVehicles: apply search query filtering on vehicle number, fuid, journey ID
  const statusFilteredVehicles = useMemo(() => {
    if (!vehicleSearchQuery.trim()) return liveVehicles
    const q = vehicleSearchQuery.trim().toLowerCase()
    return liveVehicles.filter(v =>
      v.vehicleNo.toLowerCase().includes(q) ||
      v.journeyId.toLowerCase().includes(q) ||
      (v.fuid && v.fuid.toLowerCase().includes(q))
    )
  }, [liveVehicles, vehicleSearchQuery])

  const filteredExceptions = useMemo(() => {
    let result = exceptions
    if (activeSeverityFilter) {
      result = result.filter(e => e.severity === activeSeverityFilter)
    }
    if (activeCategoryFilter) {
      result = result.filter(e => e.category === activeCategoryFilter)
    }
    if (activeDelayBucket) {
      const m360 = 360
      const m720 = 720
      if (activeDelayBucket === '0-6') result = result.filter(e => (e.durationMins ?? 0) < m360)
      else if (activeDelayBucket === '6-12') result = result.filter(e => (e.durationMins ?? 0) >= m360 && (e.durationMins ?? 0) < m720)
      else result = result.filter(e => (e.durationMins ?? 0) >= m720)
    }
    if (activeDimensionFilter) {
      const { type, name } = activeDimensionFilter
      if (type === 'branch') result = result.filter(e => (e.originName || e.location || 'Unknown') === name)
      else if (type === 'transporter') result = result.filter(e => (e.transporterName || 'Others') === name)
      else if (type === 'consignee') result = result.filter(e => (e.destinationName || 'Unknown') === name)
    }
    return result
  }, [exceptions, activeSeverityFilter, activeCategoryFilter, activeDelayBucket, activeDimensionFilter])

  // exceptionsForSlice = same as filteredExceptions (no separate dimension filter)
  const exceptionsBeforeDimensionFilter = filteredExceptions

  const handleSeverityFilter = useCallback((severity: Severity | null) => {
    setActiveSeverityFilter(severity)
    setSelectedExceptionId(null)
    setIsDetailOpen(false)
  }, [])

  const handleCategoryFilter = useCallback((category: ExceptionCategory | null) => {
    setActiveCategoryFilter(category)
    setSelectedExceptionId(null)
    setIsDetailOpen(false)
  }, [])

  const handleDimensionFilter = useCallback((filter: { type: 'branch' | 'transporter' | 'consignee'; name: string } | null) => {
    setActiveDimensionFilter(prev => {
      if (!filter) return null
      if (prev && prev.type === filter.type && prev.name === filter.name) return null
      return filter
    })
  }, [])

  const handleDelayBucketFilter = useCallback((bucket: string | null) => {
    setActiveDelayBucket(prev => (prev === bucket ? null : bucket))
    setSelectedExceptionId(null)
    setIsDetailOpen(false)
  }, [])

  const handleStatusTabFilter = useCallback((tab: string) => {
    setActiveStatusTab(tab)
  }, [])

  const handleExceptionClick = useCallback((exception: ExceptionItem) => {
    setSelectedVehicleId(null)
    const deselecting = selectedExceptionId === exception.id
    setSelectedExceptionId(deselecting ? null : exception.id)
    if (deselecting) {
      setIsDetailOpen(false)
    } else {
      setDetailException(exception)
      setIsDetailOpen(true)
      setIsFeedCollapsed(true)
    }
  }, [selectedExceptionId])

  const handleVehicleClick = useCallback((vehicle: LiveVehicleLocation) => {
    // Second click on same truck — map handles zoom to 15, don't deselect
    if (selectedVehicleId === vehicle.journeyId) return

    setSelectedExceptionId(null)
    setSelectedVehicleId(vehicle.journeyId)
    {
      const syntheticException: ExceptionItem = {
        id: vehicle.journeyId,
        title: vehicle.speed > 0 ? 'In Transit' : 'Vehicle Halted',
        category: vehicle.speed > 0 ? 'diversions' : 'long_stoppages',
        severity: vehicle.speed === 0 ? 'high' : 'low',
        status: 'investigating',
        location: vehicle.origin || 'Unknown',
        position: [vehicle.longitude, vehicle.latitude],
        originName: vehicle.origin || 'Unknown',
        originPosition: [vehicle.longitude - 2 + Math.random() * 4, vehicle.latitude - 2 + Math.random() * 4],
        destinationName: vehicle.destination || 'Unknown',
        destinationPosition: [vehicle.longitude + 1 + Math.random() * 3, vehicle.latitude + 1 + Math.random() * 3],
        transporterName: vehicle.transporterName || 'Unknown',
        affectedJourneys: 1,
        durationMins: 0,
        delayRiskMins: 0,
        slaBreach: false,
        responsibleDimension: 'transporter',
        responsibleValue: vehicle.transporterName || 'Unknown',
        rootCause: vehicle.speed === 0 ? 'Vehicle stopped' : 'In transit',
        startedAt: vehicle.lastUpdated || new Date().toISOString(),
        updatedAt: vehicle.lastUpdated || new Date().toISOString(),
        vehicle: {
          vehicleNo: vehicle.vehicleNo || 'N/A',
          journeyId: vehicle.journeyId,
          driverPhone: vehicle.driverPhone || 'N/A',
          lastKnownLocation: `${vehicle.latitude.toFixed(4)}, ${vehicle.longitude.toFixed(4)}`,
          truckType: 'N/A',
        },
        agentActions: [],
        aiAssigned: false,
      }
      setDetailException(syntheticException)
      setIsDetailOpen(true)
      setIsFeedCollapsed(true)
    }
  }, [selectedVehicleId])

  const handleExceptionSelect = useCallback((exception: ExceptionItem) => {
    setSelectedExceptionId(exception.id)
    setSelectedVehicleId(exception.vehicle?.journeyId ?? null)
    setDetailException(exception)
    setIsDetailOpen(true)
    setIsFeedCollapsed(true)
  }, [])

  const handleCloseDetail = useCallback(() => {
    if (isReplaying) {
      // During replay — just hide the overlay, keep vehicle selected & replay running
      setIsDetailOpen(false)
      return
    }
    // Not replaying — full close: stop replay, deselect, zoom back
    cancelAnimationFrame(replayTimerRef.current)
    setIsReplaying(false)
    setIsReplayPaused(false)
    setReplayProgress(0)
    replayPausedProgressRef.current = 0
    setIsFollowingReplay(false)
    setReplaySpeed(0.5)
    setIsDetailOpen(false)
    setSelectedExceptionId(null)
    setSelectedVehicleId(null)
    setIsFeedCollapsed(false)
  }, [isReplaying])

  const containerRef = useRef<HTMLDivElement>(null)

  // TigerSight: start with rule-based, then upgrade to LLM
  const ruleBasedInsight = useMemo(() => {
    if (!severitySummary && categorySummary.length === 0) return null
    return analyzeExceptions({
      severitySummary,
      categorySummary,
      delayBuckets: delayBuckets ?? null,
      transporterBreakdown: transporterBreakdown ?? [],
      branchBreakdown: branchBreakdown ?? [],
      routeBreakdown: routeBreakdown ?? [],
      totalDelayed: totalDelayed ?? 0,
      liveLiteJourneyCount: liveVehicles.length,
    })
  }, [severitySummary, categorySummary, delayBuckets, transporterBreakdown, branchBreakdown, routeBreakdown, totalDelayed, liveVehicles.length])

  const [llmInsight, setLlmInsight] = useState<typeof ruleBasedInsight>(null)
  const llmRequestRef = useRef(0)

  useEffect(() => {
    if (!severitySummary && categorySummary.length === 0) {
      setLlmInsight(null)
      return
    }
    const requestId = ++llmRequestRef.current
    const input = {
      severitySummary,
      categorySummary,
      delayBuckets: delayBuckets ?? null,
      transporterBreakdown: transporterBreakdown ?? [],
      branchBreakdown: branchBreakdown ?? [],
      routeBreakdown: routeBreakdown ?? [],
      totalDelayed: totalDelayed ?? 0,
      liveLiteJourneyCount: liveVehicles.length,
    }
    generateFleetInsight(input)
      .then(insight => {
        if (llmRequestRef.current === requestId) setLlmInsight(insight)
      })
      .catch(() => {
        // LLM failed — rule-based fallback is already in ruleBasedInsight
      })
  }, [severitySummary, categorySummary, delayBuckets, transporterBreakdown, branchBreakdown, routeBreakdown, totalDelayed, liveVehicles.length])

  const tigerSightInsight = llmInsight ?? ruleBasedInsight

  /** Left 25% | map 50% | right 25% (percent of grid container). Two-column: left 25% | map remaining (~75%). */
  const GRID_THREE_COL = 'minmax(0, 25%) minmax(0, 50%) minmax(0, 25%)'
  const GRID_TWO_COL = 'minmax(0, 25%) minmax(0, 1fr)'

  return (
    <div style={{
      height: '100%',
      minHeight: '500px',
      display: 'grid',
      gridTemplateColumns: (() => {
        const hasRightPanel = viewMode === 'exceptions' && activeCategoryFilter
        const hasDetail = isDetailOpen && selectedVehicleId
        const hasStatusList = viewMode === 'vehicles' && selectedVehicleStatus
        if (hasRightPanel || hasDetail || hasStatusList) return GRID_THREE_COL
        return GRID_TWO_COL
      })(),
      gridTemplateRows: 'auto 1fr',
      overflow: 'hidden',
      backgroundColor: 'var(--bg-primary)',
    }}>
      <style>{`
        @keyframes exc-shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        @keyframes exc-fade-up {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes exc-slide-left {
          from { opacity: 0; transform: translateX(-20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes exc-slide-right {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes exc-feed-slide-in {
          from { opacity: 0; transform: translateX(calc(100% + 24px)); }
          to { opacity: 1; transform: translateX(0); }
        }
        .exc-scrollbar::-webkit-scrollbar { width: 4px; }
        .exc-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .exc-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: var(--radius-sm); }
        .exc-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
      `}</style>

      {/* TOP BAR — Status filter bar (grid column 2+, row 1) */}
      {introComplete && !selectedVehicleId && !selectedExceptionId && (
        <div style={{
          gridColumn: ((viewMode === 'exceptions' && activeCategoryFilter) || (viewMode === 'vehicles' && selectedVehicleStatus) || (isDetailOpen && selectedVehicleId)) ? '2 / -1' : '2',
          gridRow: '1',
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--spacing-x3)',
          padding: 'var(--spacing-x2) var(--spacing-x4)',
          background: 'var(--color-bg-primary)',
          borderBottom: '1px solid var(--color-border-primary)',
          overflow: 'hidden',
          zIndex: 12,
        }}>
          {/* Status tabs — ft-ds Tabs tertiary variant */}
          <Tabs
            type="tertiary"
            activeTab={STATUS_TABS.indexOf(activeStatusTab as typeof STATUS_TABS[number])}
            onTabChange={(idx) => handleStatusTabFilter(STATUS_TABS[idx] as typeof activeStatusTab)}
            style={{ flex: 1, minWidth: 0, overflow: 'auto' }}
          >
            <TabsList>
              {STATUS_TABS.map((tab) => {
                let badgeCount: number | undefined
                if (tab === 'All') {
                  badgeCount = countResult?.total ?? undefined
                } else if (tab === 'Last Mile') {
                  badgeCount = lastMileCount ?? undefined
                } else {
                  const mk = STATUS_TO_MILESTONE[tab]
                  const mb = mk ? countResult?.milestoneBreakdown.find(m => m.milestone === mk) : null
                  badgeCount = mb?.count ?? undefined
                }
                let trackableCount: number | undefined
                if (tab === 'All') {
                  trackableCount = allVehiclesCache.length > 0 ? allVehiclesCache.length : undefined
                } else if (tab !== 'Last Mile') {
                  const js = STATUS_TO_JOURNEY_STATUS[tab]
                  if (js && allVehiclesCache.length > 0) {
                    trackableCount = allVehiclesCache.filter(v => v.journeyStatus === js).length
                  }
                }
                const displayCount = trackableCount != null && badgeCount != null && trackableCount !== badgeCount
                  ? trackableCount : badgeCount
                return (
                  <TabsTrigger key={tab} value={tab} badge={displayCount != null} badgeCount={displayCount}>
                    {tab}
                  </TabsTrigger>
                )
              })}
            </TabsList>
          </Tabs>

          {/* Search & filter icons — right side of filter bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', flexShrink: 0, marginLeft: 'auto' }}>
            <button type="button" style={{
              width: 36, height: 36, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-primary)',
              background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--secondary)',
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </button>
            <button type="button" style={{
              width: 36, height: 36, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-primary)',
              background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--secondary)',
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Map + globe wrapper (grid column 2, row 2) */}
      <div ref={containerRef} style={{ gridColumn: '2', gridRow: '2 / -1', position: 'relative', overflow: 'hidden' }}>
      {/* Full-bleed Map */}
      <ExceptionNetworkMap
        viewMode={viewMode}
        exceptions={filteredExceptions}
        liveVehicles={statusFilteredVehicles}
        selectedExceptionId={selectedExceptionId}
        selectedVehicleId={selectedVehicleId}
        vehicleTrackingDetails={vehicleTrackingDetails}
        journeyPath={journeyPath}
        rawGpsPings={rawGpsPings}
        activeCategoryFilter={activeCategoryFilter}
        onExceptionClick={handleExceptionClick}
        onVehicleClick={handleVehicleClick}
        isLoading={isLoading}
        deferRender={!introComplete}
        isReplaying={isReplaying}
        isReplayPaused={isReplayPaused}
        replayProgress={replayProgress}
        isFollowingReplay={isFollowingReplay}
        onReplayPlayPause={journeyPath.length >= 2 ? handleReplayPlayPause : undefined}
        onReplayStop={journeyPath.length >= 2 ? handleReplayStop : undefined}
        onFollowToggle={handleFollowToggle}
        replaySpeed={replaySpeed}
        onReplaySpeedChange={setReplaySpeed}
        onReplaySeek={handleReplaySeek}
        onReplaySkip={handleReplaySkip}
        replayDurationMs={REPLAY_DURATION_MS}
        journeyAlerts={journeyAlerts}
        alertAgentData={alertAgentDataMap}
        hoveredAlertId={hoveredAlertId}
        onAlertHover={setHoveredAlertId}
        tigerSightActive={showAIOverlay}
        streetViewMode={streetViewMode}
        onStreetViewClick={handleStreetViewClick}
      />

      {/* TigerSight map HUD overlay during AI analysis */}
      <TigerSightMapEffect active={showAIOverlay} tracking={vehicleTrackingDetails} alerts={journeyAlerts} />

      {/* Globe intro: spin → fly to India → hold until data ready → fade to map */}
      <NetworkGlobeLoader visible={!introComplete} canComplete={realDataReady} onComplete={() => setIntroComplete(true)} />

      </div>
      {/* End map wrapper (grid column 2) */}

      {/* LEFT — Structural sidebar panel (grid column 1, spans all rows) */}
      <div style={{
        gridColumn: '1',
        gridRow: '1 / -1',
        background: 'var(--color-bg-primary)',
        borderRight: '1px solid var(--color-border-primary)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 10,
      }}>
        {/* View switcher dropdown — matches Figma "Live view ▾" */}
        <ViewSwitcherDropdown
          currentView={viewMode}
          onViewChange={(v) => { setViewMode(v); setVehicleSearchQuery('') }}
        />
        <ExceptionSummaryPanel
          severitySummary={severitySummary}
          categorySummary={categorySummary}
          trends={[]}
          isLoading={isLoading}
          activeSeverityFilter={activeSeverityFilter}
          activeCategoryFilter={activeCategoryFilter}
          activeDelayBucket={activeDelayBucket}
          activeStatusTab={activeStatusTab}
          onSeverityFilter={handleSeverityFilter}
          onCategoryFilter={handleCategoryFilter}
          onDelayBucketFilter={handleDelayBucketFilter}
          onStatusTabFilter={handleStatusTabFilter}
          leftPanelView={viewMode}
          onLeftPanelViewChange={(v) => { setViewMode(v); setVehicleSearchQuery('') }}
          exceptions={filteredExceptions}
          exceptionsForSlice={exceptionsBeforeDimensionFilter}
          branchFilterOptions={branchOptions}
          transporterFilterOptions={transporterOptions}
          selectedBranchFilter={selectedBranchFilter}
          selectedTransporterFilter={selectedTransporterFilter}
          onBranchFilterChange={setSelectedBranchFilter}
          onTransporterFilterChange={setSelectedTransporterFilter}
          isDropdownFiltering={isDropdownFiltering}
          liveLiteJourneyCount={liveVehicles.length}
          totalDelayed={totalDelayed}
          delayBuckets={delayBuckets}
          delayBucketConfig={delayBucketConfig}
          onBucketConfigChange={handleBucketConfigChange}
          isDelayFiltering={isDelayFiltering}
          allVehicles={activeStatusTab === 'Last Mile' ? lastMileVehicles : allVehiclesCache}
          transporterBreakdown={transporterBreakdown}
          branchBreakdown={branchBreakdown}
          consigneeBreakdown={consigneeBreakdown}
          routeBreakdown={routeBreakdown}
          isGroupLogin={isGroupLogin}
          lastMileRadiusKm={lastMileRadiusKm}
          onLastMileRadiusChange={setLastMileRadiusKm}
          lastMileCount={lastMileCount}
          onExceptionClick={handleExceptionClick}
          selectedVehicleStatus={selectedVehicleStatus}
          onVehicleStatusClick={setSelectedVehicleStatus}
        />
      </div>

      {/* RIGHT — Vehicle status journey list (live view) */}
      {viewMode === 'vehicles' && selectedVehicleStatus && !(isDetailOpen && selectedVehicleId) && (
      <div style={{
        gridRow: '2 / -1',
        gridColumn: 3,
        borderLeft: '1px solid var(--border-primary)',
        background: 'var(--bg-primary)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'var(--spacing-x4) var(--spacing-x5)', flexShrink: 0 }}>
          <span style={{ fontSize: 'var(--font-size-md-rem)', fontWeight: 600, color: 'var(--primary)' }}>
            {STATUS_TABS_LABEL[selectedVehicleStatus] || selectedVehicleStatus} Journeys
          </span>
          <button type="button" onClick={() => setSelectedVehicleStatus(null)} style={{
            background: 'none', border: 'none', cursor: 'pointer', color: 'var(--secondary)', padding: 'var(--spacing-x1)', display: 'flex',
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="exc-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '0 var(--spacing-x4) var(--spacing-x4)', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)' }}>
          {allVehiclesCache
            .filter(v => v.journeyStatus === selectedVehicleStatus)
            .map(v => (
            <div
              key={v.journeyId}
              onClick={() => handleVehicleClick(v)}
              style={{
                padding: 'var(--spacing-x3)', borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-primary)',
                background: selectedVehicleId === v.journeyId ? 'var(--bg-secondary)' : 'transparent',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--spacing-x2)',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)', minWidth: 0 }}>
                <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: 'var(--primary)' }}>{v.vehicleNo}</span>
                <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.transporterName || v.origin || '—'}</span>
              </div>
              {v.delayMinutes != null && v.delayMinutes > 0 && (
                <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'var(--critical)', whiteSpace: 'nowrap' }}>
                  Delayed by {v.delayMinutes >= 60 ? `${Math.floor(v.delayMinutes / 60)} hr` : `${v.delayMinutes}m`}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>)}

      {/* RIGHT — Exception journey list OR detail panel as structural column */}
      {viewMode === 'exceptions' && activeCategoryFilter && !(isDetailOpen && selectedVehicleId) && (
      <div style={{
        gridRow: '2 / -1',
        gridColumn: 3,
        borderLeft: '1px solid var(--color-border-primary)',
        background: 'var(--color-bg-primary)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'var(--spacing-x4) var(--spacing-x5)', flexShrink: 0 }}>
          <span style={{ fontSize: 'var(--font-size-md-rem)', fontWeight: 600, color: 'var(--primary)' }}>Journeys</span>
          <button type="button" onClick={() => handleCategoryFilter(null)} style={{
            background: 'none', border: 'none', cursor: 'pointer', color: 'var(--secondary)', padding: 'var(--spacing-x1)', display: 'flex',
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        {/* Journey cards */}
        <div className="exc-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '0 var(--spacing-x4) var(--spacing-x4)', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)' }}>
          {allVehiclesCache
            .filter(v => v.slaStatus === 'DELAYED' || (v.delayMinutes && v.delayMinutes > 0))
            .sort((a, b) => (b.delayMinutes ?? 0) - (a.delayMinutes ?? 0))
            .map(v => (
            <div
              key={v.journeyId}
              onClick={() => handleVehicleClick(v)}
              style={{
                padding: 'var(--spacing-x3) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
                border: `1px solid var(--color-border-primary)`,
                background: selectedVehicleId === v.journeyId ? 'var(--bg-secondary)' : 'transparent',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--spacing-x2)',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)', minWidth: 0 }}>
                <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: 'var(--primary)' }}>{v.vehicleNo}</span>
                <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.transporterName || v.origin || '—'}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)', flexShrink: 0 }}>
                {v.delayMinutes != null && v.delayMinutes > 0 && (
                  <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: '#EF4444', whiteSpace: 'nowrap' }}>
                    Delayed by {v.delayMinutes >= 60 ? `${Math.floor(v.delayMinutes / 60)} hr` : `${v.delayMinutes}m`}
                  </span>
                )}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--secondary)" strokeWidth="2" strokeLinecap="round"><line x1="7" y1="17" x2="17" y2="7" /><polyline points="7,7 17,7 17,17" /></svg>
              </div>
            </div>
          ))}
        </div>
      </div>)}

      {/* Journey Detail — structural panel (col 3), opens from journey list or map click */}
      {isDetailOpen && selectedVehicleId && (
      <div style={{ gridRow: '1 / -1', gridColumn: 3, overflow: 'hidden' }}>
        <JourneyDetailOverlay
          tracking={vehicleTrackingDetails}
          alerts={journeyAlerts}
          isOpen={true}
          onClose={handleCloseDetail}
          vehicleNo={detailException?.vehicle?.vehicleNo || selectedVehicleId}
          journeyId={detailException?.id || selectedVehicleId}
          isReplaying={isReplaying}
          isReplayPaused={isReplayPaused}
          onReplayPlayPause={journeyPath.length >= 2 ? handleReplayPlayPause : undefined}
          onReplayStop={journeyPath.length >= 2 ? handleReplayStop : undefined}
          isFollowingReplay={isFollowingReplay}
          onFollowToggle={isReplaying ? handleFollowToggle : undefined}
          alertTitle={detailException?.title}
          alertSeverity={detailException?.severity}
          alertDurationMins={detailException?.durationMins}
          aiAssigned={detailException?.aiAssigned}
          agentActions={detailException?.agentActions}
          truckType={detailException?.vehicle?.truckType}
          hoveredAlertId={hoveredAlertId}
          onAlertHover={setHoveredAlertId}
          truePathDistanceKm={truePathDistanceKm}
          onRefresh={() => setRefreshTick((t) => t + 1)}
        />
      </div>)}

      {/* ── Floating "Analyze with TigerSight" trigger ── */}
      {isDetailOpen && vehicleTrackingDetails && !showAIOverlay && (
        <>
          <style>{`
            @keyframes ts-float-shimmer {
              0% { background-position: -200% center; }
              100% { background-position: 200% center; }
            }
            @keyframes ts-float-glow {
              0%, 100% { box-shadow: 0 4px 20px rgba(0,0,0,0.4), 0 0 0 0 rgba(254,142,17,0); }
              50% { box-shadow: 0 4px 20px rgba(0,0,0,0.4), 0 0 24px rgba(254,142,17,0.2); }
            }
          `}</style>
          <button
            type="button"
            onClick={() => setShowAIOverlay(true)}
            style={{
              position: 'absolute',
              bottom: 80,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 18,
              display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)',
              padding: 'var(--spacing-x3) var(--spacing-x5)',
              borderRadius: 50,
              border: '1px solid rgba(254,142,17,0.25)',
              background: 'rgba(10,10,14,0.85)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              cursor: 'pointer',
              transition: 'all 0.2s',
              animation: 'ts-float-glow 3s ease-in-out infinite',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.borderColor = 'rgba(254,142,17,0.5)'
              e.currentTarget.style.transform = 'translateX(-50%) translateY(-2px)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.borderColor = 'rgba(254,142,17,0.25)'
              e.currentTarget.style.transform = 'translateX(-50%)'
            }}
          >
            {/* Shimmer */}
            <div style={{
              position: 'absolute', inset: 0, borderRadius: 50,
              background: 'linear-gradient(90deg, transparent 0%, rgba(254,142,17,0.06) 50%, transparent 100%)',
              backgroundSize: '200% 100%',
              animation: 'ts-float-shimmer 3s ease-in-out infinite',
              pointerEvents: 'none',
            }} />
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, position: 'relative' }}>
              <path d="M12 2L2 7l10 5 10-5-10-5z" />
              <path d="M2 17l10 5 10-5" />
              <path d="M2 12l10 5 10-5" />
            </svg>
            <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 700, color: '#FE8E11', letterSpacing: '0.01em', position: 'relative' }}>
              Analyze with TigerSight
            </span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(254,142,17,0.5)" strokeWidth="2.5" strokeLinecap="round" style={{ flexShrink: 0, position: 'relative' }}>
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}

      {/* TigerSight AI Analysis Overlay */}
      <TigerSightAnalysisOverlay
        isOpen={showAIOverlay}
        onClose={() => setShowAIOverlay(false)}
        tracking={vehicleTrackingDetails}
        alerts={journeyAlerts}
      />

      {/* Floating "Show Details" pill — visible when overlay is closed but vehicle still selected */}
      {!isDetailOpen && (selectedVehicleId || selectedExceptionId) && (
        <button
          type="button"
          onClick={() => setIsDetailOpen(true)}
          style={{
            position: 'absolute',
            top: '20px',
            right: '20px',
            zIndex: 15,
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--spacing-x1)',
            padding: 'var(--spacing-x2) var(--spacing-x4)',
            borderRadius: '10px',
            border: '1px solid var(--color-border-primary)',
            background: 'var(--color-bg-primary)',
            backdropFilter: 'blur(12px)',
            color: 'var(--color-primary)',
            fontSize: 'var(--font-size-xs-rem)',
            fontWeight: 600,
            cursor: 'pointer',
            transition: 'all 0.15s',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-bg-secondary)'; e.currentTarget.style.borderColor = 'var(--color-border-secondary)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'var(--color-bg-primary)'; e.currentTarget.style.borderColor = 'var(--color-border-primary)' }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          {detailException?.vehicle?.vehicleNo || 'Details'}
        </button>
      )}

      {/* Street View toggle button */}
      {introComplete && (
        <button
          type="button"
          onClick={() => {
            if (streetViewMode) {
              handleStreetViewClose()
            } else {
              setStreetViewMode(true)
            }
          }}
          title={streetViewMode ? 'Exit Street View mode' : 'Enter Street View mode'}
          style={{
            position: 'absolute',
            bottom: '20px',
            right: '20px',
            zIndex: 15,
            width: '40px',
            height: '40px',
            borderRadius: '10px',
            border: streetViewMode ? '2px solid #3B82F6' : '1px solid var(--color-border-primary)',
            background: streetViewMode ? 'rgba(59,130,246,0.15)' : 'var(--color-bg-primary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: streetViewMode ? '#3B82F6' : 'var(--color-secondary)',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => {
            if (!streetViewMode) {
              e.currentTarget.style.background = 'var(--color-bg-secondary)'
              e.currentTarget.style.borderColor = 'var(--color-border-secondary)'
            }
          }}
          onMouseLeave={e => {
            if (!streetViewMode) {
              e.currentTarget.style.background = 'var(--color-bg-primary)'
              e.currentTarget.style.borderColor = 'var(--color-border-primary)'
            }
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 21V5a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v16" />
            <circle cx="12" cy="9" r="2.5" />
            <path d="M12 11.5V14" />
            <line x1="3" y1="21" x2="21" y2="21" />
          </svg>
        </button>
      )}

      {/* Street View mode indicator */}
      {streetViewMode && !streetViewCoords && introComplete && (
        <div style={{
          position: 'absolute',
          top: '20px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 25,
          padding: 'var(--spacing-x2) var(--spacing-x5)',
          borderRadius: '10px',
          background: 'rgba(59,130,246,0.9)',
          color: '#fff',
          fontSize: 'var(--font-size-sm-rem)',
          fontWeight: 600,
          boxShadow: '0 4px 16px rgba(59,130,246,0.4)',
          pointerEvents: 'none',
          animation: 'exc-fade-up 0.3s ease-out',
        }}>
          Click anywhere on the map to view street imagery
        </div>
      )}

      {/* Mapillary Street View panel */}
      {streetViewCoords && (
        <MapillaryStreetView
          latitude={streetViewCoords.lat}
          longitude={streetViewCoords.lng}
          onClose={handleStreetViewClose}
        />
      )}
    </div>
  )
}
