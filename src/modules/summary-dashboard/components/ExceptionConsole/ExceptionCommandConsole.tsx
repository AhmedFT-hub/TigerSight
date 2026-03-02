import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import ExceptionSummaryPanel, { type LeftPanelView } from './ExceptionSummaryPanel'
import ExceptionNetworkMap from './ExceptionNetworkMap'
import ExceptionFeedPanel from './ExceptionFeedPanel'
import JourneyDetailOverlay from './JourneyDetailOverlay'
import NetworkGlobeLoader from '../Network/NetworkGlobeLoader'
import {
  fetchExceptionItems,
  fetchTrends,
  fetchExceptionCountFromApi,
  fetchExceptionDimensionBreakdowns,
} from '../../data/exceptionCommandService'
import type {
  ExceptionItem,
  Severity,
  ExceptionCategory,
  SeveritySummary,
  CategorySummary,
  TrendItem,
  DelayBuckets,
  DimensionCount,
  ExceptionCountResult,
} from '../../data/exceptionCommandService'
import { fetchLiveVehicleLocations, enrichVehiclesWithBearing, fetchJourneyTrackingDetails, fetchJourneyAlerts, fetchJourneyPath, type LiveVehicleLocation, type JourneyTrackingDetails, type JourneyAlert, type PathPoint } from '../../data/liveVehicleService'
import TigerSightPanel from '../TigerSightPanel'
import { analyzeExceptions } from '../../data/tigerSightEngine'

/** Map status tab labels → API milestone keys */
const STATUS_TO_MILESTONE: Record<string, string> = {
  'En route to loading': 'BEFORE_ORIGIN',
  'At Plant': 'AT_ORIGIN',
  'In-Transit': 'IN_TRANSIT',
  'At Destination': 'AT_DESTINATION',
}

const CATEGORY_LABELS: Record<ExceptionCategory, string> = {
  long_stoppages: 'Long Stoppages',
  reporting_delays: 'Reporting Delay',
  route_deviations: 'Route Deviations',
  diversions: 'Diversions',
  detention: 'Detention',
}

export default function ExceptionCommandConsole() {
  const [introComplete, setIntroComplete] = useState(false)
  const [exceptions, setExceptions] = useState<ExceptionItem[]>([])
  const [severitySummary, setSeveritySummary] = useState<SeveritySummary | null>(null)
  const [categorySummary, setCategorySummary] = useState<CategorySummary[]>([])
  const [trends, setTrends] = useState<TrendItem[]>([])

  const [isLoading, setIsLoading] = useState(true)

  const [activeSeverityFilter, setActiveSeverityFilter] = useState<Severity | null>(null)
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<ExceptionCategory | null>(null)
  const [activeDelayBucket, setActiveDelayBucket] = useState<'0-6' | '6-12' | '12+' | null>(null)
  const [activeDimensionFilter, setActiveDimensionFilter] = useState<{ type: 'branch' | 'transporter' | 'route'; value: string } | null>(null)
  const [activeStatusTab, setActiveStatusTab] = useState<string>('All')

  const [liveVehicles, setLiveVehicles] = useState<LiveVehicleLocation[]>([])

  /** Full count API result — kept so we can derive per-milestone data when status tab changes */
  const [countResult, setCountResult] = useState<ExceptionCountResult | null>(null)
  const [totalDelayed, setTotalDelayed] = useState<number | null>(null)
  const [delayBuckets, setDelayBuckets] = useState<DelayBuckets | null>(null)
  const [transporterBreakdown, setTransporterBreakdown] = useState<DimensionCount[] | null>(null)
  const [branchBreakdown, setBranchBreakdown] = useState<DimensionCount[] | null>(null)
  const [_consigneeBreakdown, setConsigneeBreakdown] = useState<DimensionCount[] | null>(null)
  const [routeBreakdown, setRouteBreakdown] = useState<DimensionCount[] | null>(null)

  const [viewMode, setViewMode] = useState<LeftPanelView>('vehicles')
  const [selectedExceptionId, setSelectedExceptionId] = useState<string | null>(null)
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null)
  const [detailException, setDetailException] = useState<ExceptionItem | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [isFeedCollapsed, setIsFeedCollapsed] = useState(false)
  const [vehicleTrackingDetails, setVehicleTrackingDetails] = useState<JourneyTrackingDetails | null>(null)
  const [journeyAlerts, setJourneyAlerts] = useState<JourneyAlert[]>([])
  const [journeyPath, setJourneyPath] = useState<PathPoint[]>([])

  // ── Replay animation state ──
  const [isReplaying, setIsReplaying] = useState(false)
  const [isReplayPaused, setIsReplayPaused] = useState(false)
  const [replayProgress, setReplayProgress] = useState(0)
  const [isFollowingReplay, setIsFollowingReplay] = useState(false)
  const [replaySpeed, setReplaySpeed] = useState(0.5) // 0.5, 1, 2
  const replayTimerRef = useRef<number>(0)
  const replayStartRef = useRef<number>(0)
  const replaySpeedRef = useRef(replaySpeed)
  const replayPausedProgressRef = useRef(0)
  replaySpeedRef.current = replaySpeed
  const REPLAY_DURATION_MS = 10000 // 10 seconds for full replay at 1x

  // Animation loop using requestAnimationFrame (speed scales: 0.5x = 20s, 2x = 5s)
  useEffect(() => {
    if (!isReplaying || isReplayPaused) return
    const startProgress = replayPausedProgressRef.current
    const speed = replaySpeedRef.current
    const totalDuration = REPLAY_DURATION_MS / speed
    const remainingDuration = totalDuration * (1 - startProgress)
    replayStartRef.current = performance.now()
    const animate = (now: number) => {
      const elapsed = now - replayStartRef.current
      const progress = Math.min(1, startProgress + (elapsed / totalDuration))
      setReplayProgress(progress)
      if (progress < 1) {
        replayTimerRef.current = requestAnimationFrame(animate)
      } else {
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
  }, [selectedVehicleId, selectedExceptionId])

  // Play/Pause toggle
  const handleReplayPlayPause = useCallback(() => {
    if (!isReplaying) {
      // Start fresh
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

  // Stop — reset everything, map will fly back to truck's live position
  const handleReplayStop = useCallback(() => {
    cancelAnimationFrame(replayTimerRef.current)
    setIsReplaying(false)
    setIsReplayPaused(false)
    setReplayProgress(0)
    replayPausedProgressRef.current = 0
    setIsFollowingReplay(false)
  }, [])

  const handleFollowToggle = useCallback(() => {
    setIsFollowingReplay(prev => !prev)
  }, [])

  // Fetch journey tracking details + alerts + path when a vehicle or exception is selected
  useEffect(() => {
    // Determine journey ID: from selected vehicle or from selected exception's vehicle.journeyId
    const journeyId = selectedVehicleId
      || (selectedExceptionId ? exceptions.find(e => e.id === selectedExceptionId)?.vehicle?.journeyId : null)
    if (!journeyId) {
      setVehicleTrackingDetails(null)
      setJourneyAlerts([])
      setJourneyPath([])
      return
    }
    let cancelled = false
    const load = async () => {
      const [details, alerts, pathPoints] = await Promise.all([
        fetchJourneyTrackingDetails(journeyId).catch(() => null),
        fetchJourneyAlerts(journeyId).catch(() => [] as JourneyAlert[]),
        fetchJourneyPath(journeyId).catch(() => [] as PathPoint[]),
      ])
      if (!cancelled) {
        setVehicleTrackingDetails(details)
        setJourneyAlerts(alerts)
        setJourneyPath(pathPoints)
      }
    }
    load()
    return () => { cancelled = true }
  }, [selectedVehicleId, selectedExceptionId, exceptions])

  // Phase 1: Load local/mock data immediately so the UI is never blocked
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        setIsLoading(true)
        const [items, trendData] = await Promise.all([
          fetchExceptionItems(),
          fetchTrends(),
        ])
        if (!cancelled) {
          setExceptions(items)
          setTrends(trendData)
          // Derive summaries from items so panels render instantly
          setSeveritySummary({
            critical: items.filter(e => e.severity === 'critical').length,
            high: items.filter(e => e.severity === 'high').length,
            medium: items.filter(e => e.severity === 'medium').length,
            low: items.filter(e => e.severity === 'low').length,
          })
          const cats: ExceptionCategory[] = ['long_stoppages', 'reporting_delays', 'route_deviations', 'diversions', 'detention']
          setCategorySummary(cats.map(cat => ({
            category: cat,
            label: cat.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            count: items.filter(e => e.category === cat).length,
          })))
          setIsLoading(false)
        }
      } catch (err) {
        console.error('[ExceptionConsole] Failed to load:', err)
        if (!cancelled) setIsLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  // Phase 2: Fetch real API data in background — updates arrive without blocking the UI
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
      }
    }
    loadRealData()
    return () => { cancelled = true }
  }, [])

  // Re-derive categorySummary and delayBuckets when status tab changes
  useEffect(() => {
    if (!countResult) return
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
        { category: 'reporting_delays', label: CATEGORY_LABELS.reporting_delays, count: milestone.alerts.eway_bill },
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
  }, [activeStatusTab, countResult])

  // Filter live vehicles by active status tab
  const statusFilteredVehicles = useMemo(() => {
    const milestoneKey = STATUS_TO_MILESTONE[activeStatusTab]
    if (!milestoneKey) return liveVehicles // "All"
    return liveVehicles.filter(v => v.journeyStatus === milestoneKey)
  }, [liveVehicles, activeStatusTab])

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
      const { type, value } = activeDimensionFilter
      if (type === 'branch') result = result.filter(e => (e.originName || e.location) === value)
      else if (type === 'transporter') result = result.filter(e => e.transporterName === value)
      else result = result.filter(e => `${e.originName || 'Unknown'} → ${e.destinationName || 'Unknown'}` === value)
    }
    return result
  }, [exceptions, activeSeverityFilter, activeCategoryFilter, activeDelayBucket, activeDimensionFilter])

  const exceptionsBeforeDimensionFilter = useMemo(() => {
    let result = exceptions
    if (activeSeverityFilter) result = result.filter(e => e.severity === activeSeverityFilter)
    if (activeCategoryFilter) result = result.filter(e => e.category === activeCategoryFilter)
    if (activeDelayBucket) {
      const m360 = 360
      const m720 = 720
      if (activeDelayBucket === '0-6') result = result.filter(e => (e.durationMins ?? 0) < m360)
      else if (activeDelayBucket === '6-12') result = result.filter(e => (e.durationMins ?? 0) >= m360 && (e.durationMins ?? 0) < m720)
      else result = result.filter(e => (e.durationMins ?? 0) >= m720)
    }
    return result
  }, [exceptions, activeSeverityFilter, activeCategoryFilter, activeDelayBucket])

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

  const handleDelayBucketFilter = useCallback((bucket: '0-6' | '6-12' | '12+' | null) => {
    setActiveDelayBucket(prev => (prev === bucket ? null : bucket))
    setSelectedExceptionId(null)
    setIsDetailOpen(false)
  }, [])

  const handleDimensionFilter = useCallback((filter: { type: 'branch' | 'transporter' | 'route'; value: string } | null) => {
    setActiveDimensionFilter(filter)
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
    // Stop replay if running
    cancelAnimationFrame(replayTimerRef.current)
    setIsReplaying(false)
    setIsReplayPaused(false)
    setReplayProgress(0)
    replayPausedProgressRef.current = 0
    setIsFollowingReplay(false)
    // Close overlay and deselect — map will zoom back to default view
    setIsDetailOpen(false)
    setSelectedExceptionId(null)
    setSelectedVehicleId(null)
    setIsFeedCollapsed(false)
  }, [])

  const containerRef = useRef<HTMLDivElement>(null)

  const tigerSightInsight = useMemo(() => {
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

  return (
    <div style={{
      height: 'calc(100vh - 140px)',
      minHeight: '500px',
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: '#000000',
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
        .exc-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 4px; }
        .exc-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
      `}</style>

      {/* Map + globe wrapper */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }}>
      {/* Full-bleed Map */}
      <ExceptionNetworkMap
        viewMode={viewMode}
        exceptions={filteredExceptions}
        liveVehicles={statusFilteredVehicles}
        selectedExceptionId={selectedExceptionId}
        selectedVehicleId={selectedVehicleId}
        vehicleTrackingDetails={vehicleTrackingDetails}
        journeyPath={journeyPath}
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
        onFollowToggle={isReplaying ? handleFollowToggle : undefined}
        replaySpeed={replaySpeed}
        onReplaySpeedChange={setReplaySpeed}
      />

      {/* Globe intro: 5s spin → India → zoom → fade to map; then overlays slide in */}
      <NetworkGlobeLoader visible={!introComplete} onComplete={() => setIntroComplete(true)} />

      </div>
      {/* End map wrapper */}

      {/* TOP CENTER — TigerSight AI summary bar */}
      {introComplete && !isDetailOpen && (
        <div style={{
          position: 'absolute',
          top: 20,
          left: 520,
          right: activeCategoryFilter ? 492 : 20,
          zIndex: 12,
          transition: 'right 0.3s ease, opacity 0.3s ease',
        }}>
          <TigerSightPanel insight={tigerSightInsight} isLoading={isLoading} />
        </div>
      )}

      {/* LEFT — Summary panel; slides in from left when intro complete */}
      <div style={{
        position: 'absolute',
        top: '20px',
        left: '20px',
        bottom: '20px',
        width: '480px',
        zIndex: 10,
        borderRadius: '8px',
        background: '#000000',
        border: '1px solid #404040',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.03) inset',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        transform: introComplete && !isDetailOpen ? 'translateX(0)' : 'translateX(-520px)',
        opacity: introComplete && !isDetailOpen ? 1 : 0,
        pointerEvents: introComplete && !isDetailOpen ? 'auto' : 'none',
        transition: 'transform 500ms ease-out, opacity 500ms ease-out',
      }}>
        <ExceptionSummaryPanel
          severitySummary={severitySummary}
          categorySummary={categorySummary}
          trends={trends}
          isLoading={isLoading}
          activeSeverityFilter={activeSeverityFilter}
          activeCategoryFilter={activeCategoryFilter}
          activeDelayBucket={activeDelayBucket}
          activeDimensionFilter={activeDimensionFilter}
          activeStatusTab={activeStatusTab}
          onSeverityFilter={handleSeverityFilter}
          onCategoryFilter={handleCategoryFilter}
          onDelayBucketFilter={handleDelayBucketFilter}
          onDimensionFilter={handleDimensionFilter}
          onStatusTabFilter={handleStatusTabFilter}
          leftPanelView={viewMode}
          onLeftPanelViewChange={setViewMode}
          exceptions={filteredExceptions}
          exceptionsForSlice={exceptionsBeforeDimensionFilter}
          liveLiteJourneyCount={liveVehicles.length}
          totalDelayed={totalDelayed}
          delayBuckets={delayBuckets}
          transporterBreakdown={transporterBreakdown}
          branchBreakdown={branchBreakdown}
          routeBreakdown={routeBreakdown}
        />
      </div>

      {/* RIGHT — Feed / detail panel; only visible when an exception category is filtered */}
      {viewMode === 'exceptions' && activeCategoryFilter && (<div style={{
        position: 'absolute',
        top: '20px',
        right: '20px',
        bottom: '20px',
        width: isFeedCollapsed ? '48px' : '452px',
        zIndex: 10,
        borderRadius: '8px',
        background: '#000000',
        border: '1px solid #404040',
        overflow: 'hidden',
        animation: 'exc-feed-slide-in 0.45s ease-out',
        transition: 'width 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
      }}>
        {isFeedCollapsed ? (
          <button type="button" onClick={() => setIsFeedCollapsed(false)} style={{
            width: '100%', height: '100%', border: 'none', backgroundColor: 'transparent',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexDirection: 'column', gap: '8px',
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a0a0a0" strokeWidth="2" strokeLinecap="round">
              <polyline points="15,18 9,12 15,6" />
            </svg>
            <span style={{
              writingMode: 'vertical-lr', fontSize: '11px', fontWeight: 600,
              color: '#a0a0a0', letterSpacing: '0.06em',
            }}>FEED</span>
          </button>
        ) : (
          <>
            <button type="button" onClick={() => setIsFeedCollapsed(true)} style={{
              position: 'absolute', top: '14px', right: '14px', zIndex: 5,
              width: '26px', height: '26px', borderRadius: '8px',
              border: '1px solid #404040',
              backgroundColor: '#1a1a1a', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#a0a0a0',
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <polyline points="9,18 15,12 9,6" />
              </svg>
            </button>
            <ExceptionFeedPanel
              exceptions={filteredExceptions}
              isLoading={isLoading}
              selectedExceptionId={selectedExceptionId}
              activeCategoryFilter={activeCategoryFilter}
              activeDelayBucket={activeDelayBucket}
              activeDimensionFilter={activeDimensionFilter}
              onExceptionClick={handleExceptionClick}
              onExceptionSelect={handleExceptionSelect}
              onDelayBucketFilter={handleDelayBucketFilter}
              onDimensionFilter={handleDimensionFilter}
              onBack={() => handleCategoryFilter(null)}
              delayBuckets={delayBuckets}
              transporterBreakdown={transporterBreakdown}
              branchBreakdown={branchBreakdown}
              routeBreakdown={routeBreakdown}
            />
          </>
        )}
      </div>)}

      {/* Journey Detail Overlay — real tracking + alerts data */}
      <JourneyDetailOverlay
        tracking={vehicleTrackingDetails}
        alerts={journeyAlerts}
        isOpen={isDetailOpen}
        onClose={handleCloseDetail}
        vehicleNo={detailException?.vehicle?.vehicleNo}
        journeyId={detailException?.id}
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
      />
    </div>
  )
}
