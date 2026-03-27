import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchBranchesForNetworkStreaming, type BranchForNetwork } from '../../data/branchApiService'
import { fetchBranchJourneysOutboundAndInbound, fetchPlaceJourneysOutboundAndInbound, fetchConsigneeJourneysOutboundAndInbound, fetchJourneyCountForBranch, fetchJourneyCountForPlace, fetchJourneyCountForConsignee, getTotalCountFromJourneyCountResponse, fetchActiveTripJourneysForFacility, type JourneyCountResponse, type TripForMap } from '../../data/journeyRisksApiService'
import type { BranchJourneyDirection, ActiveJourneyForBranch } from '../../data/journeyRisksApiService'
import { fetchConsigneesWithLocations } from '../../data/consigneeApiService'
import { getPlaceById, getGeofenceFromPlace, fetchPlacesForNetworkStreaming, type PlaceForNetwork } from '../../data/placeApiService'
import {
  getNetworkConsignees,
  getNetworkLanes,
  getNetworkTrips,
  clampLngLatToIndia,
  type NetworkConsignee,
  type NetworkLane,
  type NetworkFacility,
  type ZoneFilter,
} from '../../data/networkData'
import type { ArcData } from './NetworkMap'
import type { LocationFilter } from './NetworkFiltersPanel'
import NetworkMap from './NetworkMap'
import NetworkNodeGraph from './NetworkNodeGraph'
import type { NodeGraphConsignee } from './NetworkNodeGraph'
import NetworkFiltersPanel from './NetworkFiltersPanel'
import NetworkInsightPanel from './NetworkInsightPanel'
import LaneDetailSheet from './LaneDetailSheet'
import BranchSearchDropdown from './BranchSearchDropdown'
import NetworkGlobeLoader from './NetworkGlobeLoader'
import TigerSightPanel from '../TigerSightPanel'
import MapShell from '../MapShell'
import { analyzeNetwork } from '../../data/tigerSightEngine'
import {
  MAP_FLOATER_BAR_STYLE,
  MAP_FLOATER_DIVIDER_STYLE,
  MAP_FLOATER_GROUP_STYLE,
  mapFloaterCheckboxStyle,
  mapFloaterPillStyle,
} from '../shared/mapFloaterStyles'
import { useChromeMode } from '../shared/chromeMode'
import { getChromeInsetClass, getChromeInsetStyle } from '../shared/chromeSurface'

const DEFAULT_VIEW = {
  longitude: 77.5946,
  latitude: 18.2,
  zoom: 5,
  pitch: 30,
  bearing: 0,
}

const ZOOM_DURATION_MS = 500
const MAX_ZOOM = 15
const DETAILS_PANEL_SLIDE_MS = 350
const INTRO_OVERLAY_SLIDE_MS = 500

const VIEW_OPTIONS = [
  { id: 'vehicles', label: 'Live view' },
  { id: 'exceptions', label: 'Exceptions' },
  { id: 'network', label: 'Network' },
  { id: 'summary', label: 'Summary Dashboard' },
] as const

function NetworkViewSwitcher() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const nav = useNavigate()
  const { chromeMode } = useChromeMode()

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <div ref={ref} style={{ position: 'relative', padding: 'var(--spacing-x4) var(--spacing-x5) 0' }}>
      <button type="button" onClick={() => setOpen(!open)} style={{
        display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)',
        background: 'none', border: 'none', cursor: 'pointer', padding: 0,
        color: 'var(--primary)', fontSize: 'var(--font-size-lg-rem)', fontWeight: 600,
      }}>
        Network
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 'var(--spacing-x5)', marginTop: 'var(--spacing-x1)',
          minWidth: 200,
          background: chromeMode === 'glass'
            ? 'color-mix(in srgb, var(--glass-bg-liquid, var(--bg-primary)) 82%, transparent)'
            : 'var(--bg-primary)',
          backdropFilter: chromeMode === 'glass' ? 'blur(var(--glass-blur-liquid, 20px)) saturate(var(--glass-saturate-liquid, 1.8))' : undefined,
          WebkitBackdropFilter: chromeMode === 'glass' ? 'blur(var(--glass-blur-liquid, 20px)) saturate(var(--glass-saturate-liquid, 1.8))' : undefined,
          border: chromeMode === 'glass'
            ? '1px solid color-mix(in srgb, var(--glass-border-soft, var(--border-primary)) 78%, transparent)'
            : '1px solid var(--border-primary)',
          borderRadius: 'var(--radius-md)',
          boxShadow: chromeMode === 'glass'
            ? '0 12px 32px color-mix(in srgb, black 18%, transparent), inset 0 1px 0 color-mix(in srgb, white 12%, transparent)'
            : '0 8px 24px rgba(0,0,0,0.15)',
          zIndex: 100, overflow: 'hidden',
        }}>
          {VIEW_OPTIONS.map(opt => (
            <button key={opt.id} type="button" onClick={() => {
              if (opt.id === 'vehicles') nav('/summarydashboard/execute/liveview')
              else if (opt.id === 'exceptions') nav('/summarydashboard/execute/exceptions')
              else if (opt.id === 'summary') nav('/summarydashboard/execute/summary')
              else setOpen(false) // already on network
              setOpen(false)
            }} style={{
              width: '100%', padding: 'var(--spacing-x2) var(--spacing-x4)', border: 'none',
              background: opt.id === 'network' ? 'var(--bg-secondary)' : 'transparent',
              color: 'var(--primary)', fontSize: 'var(--font-size-sm-rem)',
              fontWeight: opt.id === 'network' ? 600 : 400, cursor: 'pointer', textAlign: 'left',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              {opt.label}
              {opt.id === 'network' && (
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

export default function NetworkDashboard() {
  const { chromeMode } = useChromeMode()
  const [introComplete, setIntroComplete] = useState(false)
  const [branches, setBranches] = useState<BranchForNetwork[]>([])
  const [loadingBranches, setLoadingBranches] = useState(true)
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null)
  const [selectedLaneId, setSelectedLaneId] = useState<string | null>(null)
  const [laneDetailOpen, setLaneDetailOpen] = useState(false)
  const [isDetailsPanelClosing, setIsDetailsPanelClosing] = useState(false)
  const [locationFilter, setLocationFilter] = useState<LocationFilter>('branches')
  const [showConsigneeLabels, setShowConsigneeLabels] = useState(true)
  const [viewState, setViewState] = useState(DEFAULT_VIEW)
  const [geofencePolygon, setGeofencePolygon] = useState<number[][][] | null>(null)
  const [showServedConsignees, setShowServedConsignees] = useState(false)
  const [networkViewMode, setNetworkViewMode] = useState<'map' | 'nodeGraph'>('map')
  const [journeyDirection, setJourneyDirection] = useState<BranchJourneyDirection>('outbound')
  const [outboundJourneys, setOutboundJourneys] = useState<import('../../data/journeyRisksApiService').ActiveJourneyForBranch[]>([])
  const [inboundJourneys, setInboundJourneys] = useState<import('../../data/journeyRisksApiService').ActiveJourneyForBranch[]>([])
  const [showLanePerformance, setShowLanePerformance] = useState(false)
  const [showLiveTrips, setShowLiveTrips] = useState(false)
  const [apiConsignees, setApiConsignees] = useState<NetworkConsignee[] | null>(null)
  const [loadingConsignees, setLoadingConsignees] = useState(false)
  const [places, setPlaces] = useState<PlaceForNetwork[]>([])
  const [loadingPlaces, setLoadingPlaces] = useState(false)
  const [journeyCount, setJourneyCount] = useState<JourneyCountResponse | null>(null)
  const [journeyCountInbound, setJourneyCountInbound] = useState<JourneyCountResponse | null>(null)
  const [loadingJourneyCount, setLoadingJourneyCount] = useState(false)
  const [selectedConsigneeKey, setSelectedConsigneeKey] = useState<string | null>(null)
  const [showAtRiskOnly, setShowAtRiskOnly] = useState(false)
  const [showDelayedOnly, setShowDelayedOnly] = useState(false)
  const [consigneeCounts, setConsigneeCounts] = useState<Record<string, number>>({})
  const [showViewTrips, setShowViewTrips] = useState(false)
  const [tripJourneys, setTripJourneys] = useState<TripForMap[]>([])
  const [loadingTripJourneys, setLoadingTripJourneys] = useState(false)

  useEffect(() => {
    if (locationFilter !== 'branches') return
    let cancelled = false
    setBranches([])
    setLoadingBranches(true)
    fetchBranchesForNetworkStreaming((batch) => {
      if (!cancelled) setBranches((prev) => [...prev, ...batch])
      // Keep all branches; do not deduplicate by id/fteid so every API row is shown
    })
      .finally(() => {
        if (!cancelled) setLoadingBranches(false)
      })
    return () => { cancelled = true }
  }, [locationFilter])

  useEffect(() => {
    if (locationFilter !== 'consignees') return
    let cancelled = false
    setApiConsignees([])
    setLoadingConsignees(true)
    fetchConsigneesWithLocations((consignee) => {
      if (!cancelled) setApiConsignees((prev) => [...prev, consignee])
    })
      .finally(() => { if (!cancelled) setLoadingConsignees(false) })
    return () => { cancelled = true }
  }, [locationFilter])

  useEffect(() => {
    if (locationFilter !== 'places') return
    let cancelled = false
    setPlaces([])
    setLoadingPlaces(true)
    fetchPlacesForNetworkStreaming((batch) => {
      if (!cancelled) setPlaces((prev) => [...prev, ...batch])
    })
      .finally(() => {
        if (!cancelled) setLoadingPlaces(false)
      })
    return () => { cancelled = true }
  }, [locationFilter])

  const facilities = useMemo(() => {
    const branchList =
      branches.length > 0
        ? branches.map((b) => {
            const [lng, lat] = clampLngLatToIndia(b.longitude, b.latitude)
            return {
              id: b.id,
              name: b.name,
              type: 'branch' as const,
              longitude: lng,
              latitude: lat,
              zone: 'all' as ZoneFilter,
              status: 'active' as const,
              health: 'green' as const,
              throughput: 300,
              placeFteid: b.placeFteid,
              ...(b.metadata && { metadata: b.metadata }),
            }
          })
        : []
    const placeList =
      places.length > 0
        ? places.map((p) => {
            const [lng, lat] = clampLngLatToIndia(p.longitude, p.latitude)
            return {
              id: p.id,
              name: p.name,
              type: 'warehouse' as const,
              longitude: lng,
              latitude: lat,
              zone: 'all' as ZoneFilter,
              status: 'active' as const,
              health: 'green' as const,
              throughput: 300,
            }
          })
        : []
    return [...branchList, ...placeList]
  }, [branches, places])

  useEffect(() => {
    if (!selectedFacilityId) {
      setGeofencePolygon(null)
      setOutboundJourneys([])
      setInboundJourneys([])
      return
    }
    const isPlace = places.some((p) => p.id === selectedFacilityId)
    if (!isPlace) {
      setGeofencePolygon(null)
    }
    let cancelled = false
    const run = async () => {
      const isBranch = branches.some((b) => b.id === selectedFacilityId)
      const isPlaceCheck = places.some((p) => p.id === selectedFacilityId)
      if (isPlaceCheck) {
        const place = await getPlaceById(selectedFacilityId)
        if (cancelled) return
        const poly = getGeofenceFromPlace(place ?? null)
        setGeofencePolygon(poly)
      }
      const { outbound, inbound } = isBranch
        ? await fetchBranchJourneysOutboundAndInbound(selectedFacilityId)
        : isPlaceCheck
          ? await fetchPlaceJourneysOutboundAndInbound(selectedFacilityId)
          : await fetchConsigneeJourneysOutboundAndInbound(selectedFacilityId)
      if (cancelled) return
      setOutboundJourneys(outbound)
      setInboundJourneys(inbound)
    }
    run()
    return () => { cancelled = true }
  }, [selectedFacilityId, branches, places])

  const facilityForJourneys = useMemo(
    () => branches.find((b) => b.id === selectedFacilityId) ?? facilities.find((f) => f.id === selectedFacilityId),
    [selectedFacilityId, branches, facilities]
  )

  const { journeyArcs, consigneesForMap } = useMemo(() => {
    const arcs: ArcData[] = []
    const consigneeMap = new Map<string, { name: string; lat: number; lng: number; count: number; delayedCount: number }>()
    const facility = facilityForJourneys
    const journeys = journeyDirection === 'outbound' ? outboundJourneys : inboundJourneys
    if (!facility) return { journeyArcs: [], consigneesForMap: [] }
    const isDelayed = (j: { delay_in_minutes?: number; actual_delay_in_minutes?: number | null }) => {
      const d = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
      return typeof d === 'number' && d > 0
    }
    if (journeyDirection === 'outbound') {
      journeys.forEach((j) => {
        const destLat = j.destination_latitude
        const destLng = j.destination_longitude
        if (destLat == null || destLng == null) return
        const [lng, lat] = clampLngLatToIndia(destLng, destLat)
        const key = j.consignee_fteid ?? `${lng.toFixed(4)}-${lat.toFixed(4)}`
        const prev = consigneeMap.get(key)
        if (prev) {
          prev.count += 1
          if (isDelayed(j)) prev.delayedCount += 1
        } else {
          consigneeMap.set(key, {
            name: j.destination_city ?? 'Destination',
            lat,
            lng,
            count: 1,
            delayedCount: isDelayed(j) ? 1 : 0,
          })
        }
      })
      consigneeMap.forEach((v, key) => {
        arcs.push({
          sourcePosition: [facility.longitude, facility.latitude],
          targetPosition: [v.lng, v.lat],
          sourceName: facility.name,
          targetName: v.name,
          count: v.count,
          consigneeKey: key,
        })
      })
    } else {
      journeys.forEach((j) => {
        const origLat = j.origin_latitude
        const origLng = j.origin_longitude
        if (origLat == null || origLng == null) return
        const [lng, lat] = clampLngLatToIndia(origLng, origLat)
        const key = `${lng.toFixed(4)}-${lat.toFixed(4)}`
        const prev = consigneeMap.get(key)
        if (prev) {
          prev.count += 1
          if (isDelayed(j)) prev.delayedCount += 1
        } else {
          consigneeMap.set(key, {
            name: j.origin_city ?? 'Origin',
            lat,
            lng,
            count: 1,
            delayedCount: isDelayed(j) ? 1 : 0,
          })
        }
      })
      consigneeMap.forEach((v, key) => {
        arcs.push({
          sourcePosition: [v.lng, v.lat],
          targetPosition: [facility.longitude, facility.latitude],
          sourceName: v.name,
          targetName: facility.name,
          count: v.count,
          consigneeKey: key,
        })
      })
    }
    const consigneesForMapList = Array.from(consigneeMap.entries()).map(([id, v]) => ({
      id,
      name: v.name,
      city: v.name,
      longitude: v.lng,
      latitude: v.lat,
      facilityId: selectedFacilityId!,
      activeShipments: v.count,
      delayedCount: v.delayedCount,
      delayRisk: 'low' as const,
      avgTransitTimeHours: 0,
    }))
    return { journeyArcs: arcs, consigneesForMap: consigneesForMapList }
  }, [journeyDirection, outboundJourneys, inboundJourneys, facilityForJourneys, selectedFacilityId])

  /** When analytics toggles are on, restrict arcs and consignees to at-risk/delayed only */
  const { journeyArcsFiltered, consigneesForMapFiltered } = useMemo(() => {
    const filterOn = showAtRiskOnly || showDelayedOnly
    if (!filterOn) return { journeyArcsFiltered: journeyArcs, consigneesForMapFiltered: consigneesForMap }
    const atRiskConsigneeKeys = new Set(
      consigneesForMap.filter((c) => ((c as NetworkConsignee & { delayedCount?: number }).delayedCount ?? 0) > 0).map((c) => c.id)
    )
    const journeyArcsFiltered = journeyArcs.filter((a) => a.consigneeKey && atRiskConsigneeKeys.has(a.consigneeKey))
    const consigneesForMapFiltered = consigneesForMap.filter((c) => atRiskConsigneeKeys.has(c.id))
    return { journeyArcsFiltered, consigneesForMapFiltered }
  }, [journeyArcs, consigneesForMap, showAtRiskOnly, showDelayedOnly])

  const journeysForSelectedArc = useMemo((): ActiveJourneyForBranch[] => {
    if (!selectedConsigneeKey) return []
    const journeys = journeyDirection === 'outbound' ? outboundJourneys : inboundJourneys
    if (journeyDirection === 'outbound') {
      return journeys.filter((j) => {
        const destLat = j.destination_latitude
        const destLng = j.destination_longitude
        if (destLat == null || destLng == null) return false
        const key = j.consignee_fteid ?? `${destLng.toFixed(4)}-${destLat.toFixed(4)}`
        return key === selectedConsigneeKey
      })
    }
    return journeys.filter((j) => {
      const origLat = j.origin_latitude
      const origLng = j.origin_longitude
      if (origLat == null || origLng == null) return false
      const key = `${origLng.toFixed(4)}-${origLat.toFixed(4)}`
      return key === selectedConsigneeKey
    })
  }, [selectedConsigneeKey, journeyDirection, outboundJourneys, inboundJourneys])

  /** When analytics toggles are on, filter the journey list shown in the panel */
  const journeysForSelectedArcFiltered = useMemo((): ActiveJourneyForBranch[] => {
    const list = journeysForSelectedArc
    if (!showAtRiskOnly && !showDelayedOnly) return list
    return list.filter((j) => {
      const delayMin = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
      const hasDelay = typeof delayMin === 'number' && delayMin > 0
      const hasAlert = !!(j as any).primary_alert
      if (showDelayedOnly) return hasDelay
      return hasDelay || hasAlert
    })
  }, [journeysForSelectedArc, showAtRiskOnly, showDelayedOnly])

  const allConsignees = useMemo(() => {
    if (locationFilter === 'consignees') {
      return apiConsignees ?? []
    }
    return getNetworkConsignees()
  }, [locationFilter, apiConsignees])
  const allLanes = useMemo(() => getNetworkLanes(), [])
  const allTrips = useMemo(() => getNetworkTrips(), [])

  /** Fetch journey counts from count API for each consignee when in Consignees view (for list display). */
  useEffect(() => {
    if (locationFilter !== 'consignees' || allConsignees.length === 0 || loadingConsignees) {
      if (locationFilter !== 'consignees') setConsigneeCounts({})
      return
    }
    let cancelled = false
    const list = allConsignees
    setConsigneeCounts({})
    const run = async () => {
      const next: Record<string, number> = {}
      for (const c of list) {
        if (cancelled) return
        const data = await fetchJourneyCountForConsignee(c.id, 'outbound')
        if (cancelled) return
        next[c.id] = getTotalCountFromJourneyCountResponse(data)
        setConsigneeCounts((prev) => ({ ...prev, ...next }))
      }
    }
    run()
    return () => { cancelled = true }
  }, [locationFilter, allConsignees, loadingConsignees])

  const filteredFacilities = useMemo(() => {
    if (locationFilter === 'branches') {
      return facilities.filter((f) => (f as NetworkFacility).type === 'branch')
    }
    if (locationFilter === 'places') {
      return facilities.filter((f) => {
        const type = (f as NetworkFacility).type
        return type === 'plant' || type === 'warehouse'
      })
    }
    if (locationFilter === 'consignees') {
      return allConsignees.map((c) => {
        const [lng, lat] = clampLngLatToIndia(c.longitude, c.latitude)
        return {
          id: c.id,
          name: c.name,
          type: 'consignee' as const,
          longitude: lng,
          latitude: lat,
          throughput: c.activeShipments,
        }
      })
    }
    return facilities
  }, [facilities, allConsignees, locationFilter])

  const laneArcsWithMeta = useMemo(() => {
    if (!selectedFacilityId || !showServedConsignees) return []
    const facilityLanesList = allLanes.filter((l) => l.facilityId === selectedFacilityId)
    const facility = filteredFacilities.find((f) => f.id === selectedFacilityId)
    if (!facility) return journeyArcsFiltered.map((a) => ({ ...a, performance: undefined, laneId: undefined }))
    const arcsFromLanes: ArcData[] = facilityLanesList.map((lane) => ({
      sourcePosition: lane.from,
      targetPosition: lane.to,
      sourceName: facility.name,
      targetName: lane.name.split(' → ')[1],
      count: lane.volume,
      laneId: lane.id,
      performance: lane.performance,
    }))
    return arcsFromLanes.length > 0 ? arcsFromLanes : journeyArcsFiltered.map((a) => ({ ...a, performance: undefined, laneId: undefined }))
  }, [selectedFacilityId, showServedConsignees, allLanes, filteredFacilities, journeyArcsFiltered])

  const consigneesToShow = selectedFacilityId && showServedConsignees && locationFilter !== 'consignees'
    ? (consigneesForMapFiltered.length > 0 ? consigneesForMapFiltered : allConsignees.filter((c) => c.facilityId === selectedFacilityId))
    : []
  const nodeGraphConsignees = useMemo((): NodeGraphConsignee[] => {
    return consigneesToShow.map((c) => ({
      id: c.id,
      name: c.name,
      journeyCount: c.activeShipments,
      delayedCount: (c as NetworkConsignee & { delayedCount?: number }).delayedCount ?? 0,
    }))
  }, [consigneesToShow])

  /** Inbound origins (left) and outbound consignees (right) for the facility node graph with both directions */
  const { inboundNodesForGraph, outboundNodesForGraph } = useMemo(() => {
    const facility = facilityForJourneys
    if (!facility) return { inboundNodesForGraph: [], outboundNodesForGraph: [] }
    const isDelayed = (j: { delay_in_minutes?: number; actual_delay_in_minutes?: number | null }) => {
      const d = (j as any).delay_in_minutes ?? (j as any).actual_delay_in_minutes
      return typeof d === 'number' && d > 0
    }
    const inboundMap = new Map<string, { name: string; count: number; delayedCount: number }>()
    inboundJourneys.forEach((j) => {
      const origLat = j.origin_latitude
      const origLng = j.origin_longitude
      if (origLat == null || origLng == null) return
      const key = `${origLng.toFixed(4)}-${origLat.toFixed(4)}`
      const prev = inboundMap.get(key)
      if (prev) {
        prev.count += 1
        if (isDelayed(j)) prev.delayedCount += 1
      } else {
        inboundMap.set(key, { name: j.origin_city ?? 'Origin', count: 1, delayedCount: isDelayed(j) ? 1 : 0 })
      }
    })
    const outboundMap = new Map<string, { name: string; count: number; delayedCount: number }>()
    outboundJourneys.forEach((j) => {
      const destLat = j.destination_latitude
      const destLng = j.destination_longitude
      if (destLat == null || destLng == null) return
      const key = j.consignee_fteid ?? `${destLng.toFixed(4)}-${destLat.toFixed(4)}`
      const prev = outboundMap.get(key)
      if (prev) {
        prev.count += 1
        if (isDelayed(j)) prev.delayedCount += 1
      } else {
        outboundMap.set(key, { name: j.destination_city ?? 'Destination', count: 1, delayedCount: isDelayed(j) ? 1 : 0 })
      }
    })
    const inboundNodesForGraph: NodeGraphConsignee[] = Array.from(inboundMap.entries()).map(([id, v]) => ({
      id,
      name: v.name,
      journeyCount: v.count,
      delayedCount: v.delayedCount,
    }))
    const outboundNodesForGraph: NodeGraphConsignee[] = Array.from(outboundMap.entries()).map(([id, v]) => ({
      id,
      name: v.name,
      journeyCount: v.count,
      delayedCount: v.delayedCount,
    }))
    return { inboundNodesForGraph, outboundNodesForGraph }
  }, [facilityForJourneys, inboundJourneys, outboundJourneys])

  const arcsToShow = selectedFacilityId && showServedConsignees ? laneArcsWithMeta.length > 0 ? laneArcsWithMeta : journeyArcsFiltered : []
  const liveTripsToShow = selectedFacilityId && showLiveTrips ? allTrips.filter((t) => t.facilityId === selectedFacilityId) : []

  const selectedFacility = useMemo(
    () => filteredFacilities.find((f) => f.id === selectedFacilityId) ?? null,
    [filteredFacilities, selectedFacilityId]
  )
  const facilityLanes = selectedFacility ? allLanes.filter((l) => l.facilityId === selectedFacility.id) : []
  const facilityConsignees = selectedFacility ? allConsignees.filter((c) => c.facilityId === selectedFacility.id) : []
  const selectedLane = useMemo(() => (selectedLaneId ? allLanes.find((l) => l.id === selectedLaneId) ?? null : null), [selectedLaneId, allLanes])

  useEffect(() => {
    if (!selectedFacilityId || !selectedFacility) {
      setJourneyCount(null)
      setJourneyCountInbound(null)
      return
    }
    setSelectedConsigneeKey(null)
    const type = (selectedFacility as NetworkFacility).type
    if (type !== 'branch' && type !== 'warehouse' && type !== 'consignee') {
      setJourneyCount(null)
      setJourneyCountInbound(null)
      return
    }
    const isBranch = type === 'branch'
    const isPlace = type === 'warehouse'
    let cancelled = false
    setLoadingJourneyCount(true)
    const branchPlaceFteid = isBranch ? (selectedFacility as NetworkFacility).placeFteid : undefined
    const outboundPromise = isBranch
      ? fetchJourneyCountForBranch(selectedFacility.id, 'outbound')
      : isPlace
        ? fetchJourneyCountForPlace(selectedFacility.id, 'outbound')
        : fetchJourneyCountForConsignee(selectedFacility.id, 'outbound')
    const inboundPromise = isBranch
      ? fetchJourneyCountForBranch(selectedFacility.id, 'inbound', branchPlaceFteid)
      : isPlace
        ? fetchJourneyCountForPlace(selectedFacility.id, 'inbound')
        : fetchJourneyCountForConsignee(selectedFacility.id, 'inbound')
    Promise.all([outboundPromise, inboundPromise])
      .then(([outboundData, inboundData]) => {
        if (!cancelled) {
          setJourneyCount(outboundData ?? null)
          setJourneyCountInbound(inboundData ?? null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingJourneyCount(false)
      })
    return () => { cancelled = true }
  }, [selectedFacilityId, selectedFacility?.id, selectedFacility?.type])

  useEffect(() => {
    setSelectedConsigneeKey(null)
  }, [journeyDirection])

  /** When "View trips" is on, fetch active trips for the selected facility (snapshot API, IN_TRANSIT only). */
  useEffect(() => {
    if (!showViewTrips || !selectedFacilityId || !selectedFacility) {
      setTripJourneys([])
      return
    }
    const type = (selectedFacility as NetworkFacility).type
    const facilityType = type === 'branch' ? 'branch' : type === 'warehouse' ? 'warehouse' : type === 'consignee' ? 'consignee' : null
    if (!facilityType) {
      setTripJourneys([])
      return
    }
    let cancelled = false
    setLoadingTripJourneys(true)
    fetchActiveTripJourneysForFacility(facilityType, selectedFacilityId, journeyDirection)
      .then((list) => {
        if (!cancelled) setTripJourneys(list)
      })
      .finally(() => {
        if (!cancelled) setLoadingTripJourneys(false)
      })
    return () => { cancelled = true }
  }, [showViewTrips, selectedFacilityId, selectedFacility?.id, (selectedFacility as NetworkFacility)?.type, journeyDirection])

  useEffect(() => {
    if (!selectedFacilityId) setNetworkViewMode('map')
  }, [selectedFacilityId])

  useEffect(() => {
    if (!selectedFacilityId || !selectedFacility) return
    setViewState((prev) => ({
      ...prev,
      longitude: selectedFacility.longitude,
      latitude: selectedFacility.latitude,
      zoom: Math.max(prev.zoom ?? 5, 7),
      pitch: 30,
      bearing: 0,
      transitionDuration: ZOOM_DURATION_MS,
    }))
  }, [selectedFacilityId, selectedFacility?.id])

  /** When Served Consignees is toggled on, zoom out to fit facility + all consignees.
   *  Only triggers on showServedConsignees toggle or facility change — NOT on array reference changes,
   *  which would cause the map to snap back to computed zoom on every user interaction. */
  const consigneeMapKey = consigneesForMapFiltered.length
  useEffect(() => {
    if (!showServedConsignees || !selectedFacility || consigneesForMapFiltered.length === 0) return
    const lngs = [selectedFacility.longitude, ...consigneesForMapFiltered.map((c) => c.longitude)]
    const lats = [selectedFacility.latitude, ...consigneesForMapFiltered.map((c) => c.latitude)]
    let minLng = Math.min(...lngs)
    let maxLng = Math.max(...lngs)
    let minLat = Math.min(...lats)
    let maxLat = Math.max(...lats)
    const padding = 0.15
    const lngSpan = maxLng - minLng || 0.5
    const latSpan = maxLat - minLat || 0.5
    minLng -= lngSpan * padding
    maxLng += lngSpan * padding
    minLat -= latSpan * padding
    maxLat += latSpan * padding
    const centerLng = (minLng + maxLng) / 2
    const centerLat = (minLat + maxLat) / 2
    const span = Math.max(maxLng - minLng, (maxLat - minLat) * 1.2)
    const zoom = Math.min(10, Math.max(3, 8.5 - Math.log2(span)))
    setViewState((prev) => ({
      ...prev,
      longitude: centerLng,
      latitude: centerLat,
      zoom,
      pitch: 30,
      bearing: 0,
      transitionDuration: ZOOM_DURATION_MS,
    }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showServedConsignees, selectedFacility?.id, consigneeMapKey])

  const handleViewStateChange = useCallback((args: { viewState: typeof viewState }) => {
    setViewState((prev) => ({ ...args.viewState, transitionDuration: 0 }))
  }, [])

  /** Click on facility: select it, or if already selected zoom to max zoom on it */
  const handleFacilityClick = useCallback(
    (id: string) => {
      if (id === selectedFacilityId && selectedFacility) {
        setViewState((prev) => ({
          ...prev,
          longitude: selectedFacility.longitude,
          latitude: selectedFacility.latitude,
          zoom: MAX_ZOOM,
          pitch: prev.pitch ?? 30,
          bearing: prev.bearing ?? 0,
          transitionDuration: ZOOM_DURATION_MS,
        }))
        return
      }
      setSelectedFacilityId(id)
    },
    [selectedFacilityId, selectedFacility]
  )

  const handleResetView = useCallback(() => {
    setViewState({ ...DEFAULT_VIEW, transitionDuration: ZOOM_DURATION_MS })
  }, [])

  const handleClearSelection = useCallback(() => {
    setSelectedFacilityId(null)
    setSelectedLaneId(null)
    setSelectedConsigneeKey(null)
    setShowViewTrips(false)
    setLaneDetailOpen(false)
    setViewState((prev) => ({ ...DEFAULT_VIEW, transitionDuration: ZOOM_DURATION_MS }))
  }, [])

  const handleCloseDetailsPanel = useCallback(() => {
    setIsDetailsPanelClosing(true)
    setViewState((prev) => ({ ...DEFAULT_VIEW, transitionDuration: ZOOM_DURATION_MS }))
    setShowViewTrips(false)
    setTimeout(() => {
      setSelectedFacilityId(null)
      setSelectedLaneId(null)
      setLaneDetailOpen(false)
      setIsDetailsPanelClosing(false)
    }, DETAILS_PANEL_SLIDE_MS)
  }, [])

  const handleLaneClick = useCallback((laneId: string) => {
    setSelectedLaneId(laneId)
    setLaneDetailOpen(true)
  }, [])

  const handleArcClick = useCallback((arc: ArcData) => {
    if (arc.consigneeKey) setSelectedConsigneeKey(arc.consigneeKey)
  }, [])

  const facilitiesAtRisk = useMemo(
    () => facilities.filter((f) => ((f as NetworkFacility).health === 'red' || (f as NetworkFacility).health === 'critical' || (f as NetworkFacility).health === 'yellow')).length,
    [facilities]
  )
  const networkHealthScore = useMemo(() => Math.max(0, 100 - facilitiesAtRisk * 8), [facilitiesAtRisk])
  const activeTripsInNetwork = allTrips.length

  const tigerSightInsight = useMemo(() => {
    return analyzeNetwork({
      totalFacilities: filteredFacilities.length,
      facilitiesAtRisk,
      networkHealthScore,
      milestoneData: (journeyDirection === 'outbound' ? journeyCount : journeyCountInbound)?.data?.milestone ?? null,
      consignees: facilityConsignees,
      lanes: facilityLanes,
    })
  }, [filteredFacilities.length, facilitiesAtRisk, networkHealthScore, journeyCount, journeyCountInbound, journeyDirection, facilityConsignees, facilityLanes])

  const branchOptions = useMemo(() => {
    if (locationFilter === 'consignees') {
      return allConsignees.map((c) => ({
        id: c.id,
        name: c.name,
        longitude: c.longitude,
        latitude: c.latitude,
        fteid: c.id,
        count: consigneeCounts[c.id],
      }))
    }
    if (locationFilter === 'places' && places.length > 0) {
      return places
    }
    if (branches.length && locationFilter === 'branches') {
      return branches
    }
    return filteredFacilities.map((f) => ({ id: f.id, name: f.name, longitude: f.longitude, latitude: f.latitude, fteid: f.id }))
  }, [locationFilter, branches, places, filteredFacilities, allConsignees, consigneeCounts])

  const showGlobe = !introComplete

  const containerRef = useRef<HTMLDivElement>(null)
  const [isLeftPanelCollapsed, setIsLeftPanelCollapsed] = useState(false)
  useEffect(() => {
    if (selectedFacilityId) setIsLeftPanelCollapsed(true)
    else setIsLeftPanelCollapsed(false)
  }, [selectedFacilityId])

  const leftPanelContent = isLeftPanelCollapsed ? (
    <button type="button" onClick={() => setIsLeftPanelCollapsed(false)} aria-label="Expand panel"
      style={{ width: '100%', height: '100%', border: 'none', backgroundColor: 'transparent', cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 'var(--spacing-x2)',
        color: 'var(--tertiary)', transition: 'color 0.15s' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <polyline points="9,6 15,12 9,18" />
      </svg>
      <span style={{ writingMode: 'vertical-rl', fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, letterSpacing: '0.1em' }}>NETWORK</span>
    </button>
  ) : (
    <div className="exc-scrollbar" style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
      <NetworkViewSwitcher />
      <div style={{ padding: 'var(--spacing-x4) var(--spacing-x5)', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 'var(--spacing-x2)' }}>
          <div className={getChromeInsetClass(chromeMode)} style={{ ...getChromeInsetStyle(chromeMode), flex: 1, padding: 'var(--spacing-x3)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-secondary)' }}>
            <div style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, color: 'var(--tertiary)', marginBottom: 'var(--spacing-x1)' }}>Facilities</div>
            <div style={{ fontSize: 'var(--font-size-xl-rem)', fontWeight: 700, color: 'var(--primary)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
              {locationFilter === 'consignees' && loadingConsignees ? '—' : locationFilter === 'places' && loadingPlaces ? '—' : filteredFacilities.length}
            </div>
          </div>
          <div className={facilitiesAtRisk > 0 ? undefined : getChromeInsetClass(chromeMode)} style={{ flex: 1, padding: 'var(--spacing-x3)', borderRadius: 'var(--radius-md)',
            ...(facilitiesAtRisk > 0
              ? { background: 'color-mix(in srgb, var(--critical) 14%, transparent)' }
              : getChromeInsetStyle(chromeMode)),
            border: `1px solid ${facilitiesAtRisk > 0 ? 'var(--critical)' : 'var(--border-secondary)'}` }}>
            <div style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 500, color: 'var(--tertiary)', marginBottom: 'var(--spacing-x1)' }}>At Risk</div>
            <div style={{ fontSize: 'var(--font-size-xl-rem)', fontWeight: 700,
              color: facilitiesAtRisk > 0 ? 'var(--critical)' : 'var(--primary)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
              {facilitiesAtRisk}
            </div>
          </div>
        </div>
      </div>
      <div style={{ flexShrink: 0, padding: 'var(--spacing-x4) var(--spacing-x5) var(--spacing-x5)' }}>
        <NetworkFiltersPanel
          locationFilter={locationFilter} onLocationFilterChange={setLocationFilter}
          showAtRiskOnly={showAtRiskOnly} onAtRiskOnlyChange={setShowAtRiskOnly}
          showDelayedOnly={showDelayedOnly} onDelayedOnlyChange={setShowDelayedOnly}
        />
        <div style={{ marginTop: 'var(--spacing-x3)' }}>
          <BranchSearchDropdown branches={branchOptions} selectedId={selectedFacilityId} onSelect={setSelectedFacilityId} placeholder="Search facility…" />
        </div>
      </div>
    </div>
  )

  return (
    <div style={{ height: '100%', minHeight: '500px' }}>
      <style>{`
        @keyframes exc-fade-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes exc-slide-left { from { opacity: 0; transform: translateX(-20px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes exc-slide-right { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } }
        .exc-scrollbar::-webkit-scrollbar { width: 4px; }
        .exc-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .exc-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 4px; }
      `}</style>

      <MapShell
        panelMode="auto"
        leftPanelWidth="25%"
        rightPanelWidth={420}
        leftPanel={{
          content: leftPanelContent,
          collapsible: true,
          collapsed: isLeftPanelCollapsed,
          onCollapse: setIsLeftPanelCollapsed,
        }}
        mapContent={(
          <div ref={containerRef} style={{ position: 'relative', overflow: 'hidden', width: '100%', height: '100%' }}>
            {networkViewMode === 'nodeGraph' && selectedFacility && (nodeGraphConsignees.length > 0 || inboundNodesForGraph.length > 0 || outboundNodesForGraph.length > 0) ? (
              <NetworkNodeGraph
                facilityName={selectedFacility.name}
                facilityId={selectedFacility.id}
                inboundNodes={inboundNodesForGraph}
                outboundNodes={outboundNodesForGraph}
                consignees={nodeGraphConsignees}
                direction={journeyDirection}
                onNodeClick={setSelectedConsigneeKey}
                selectedConsigneeId={selectedConsigneeKey}
              />
            ) : (
              <NetworkMap
                facilities={
                  showServedConsignees && selectedFacilityId && selectedFacility
                    ? [selectedFacility]
                    : filteredFacilities
                }
                consignees={consigneesToShow}
                arcs={arcsToShow}
                showConsigneeLabels={showConsigneeLabels}
                showLanePerformance={showLanePerformance}
                showLiveTrips={showLiveTrips}
                liveTrips={liveTripsToShow}
                geofencePolygon={geofencePolygon}
                viewState={viewState}
                onViewStateChange={handleViewStateChange}
                selectedFacilityId={selectedFacilityId}
                selectedLaneId={selectedLaneId}
                onFacilityClick={handleFacilityClick}
                onLaneClick={handleLaneClick}
                onArcClick={showServedConsignees && journeyArcs.length > 0 ? handleArcClick : undefined}
                onResetView={handleResetView}
                onClearSelection={handleClearSelection}
                arcDirection={showServedConsignees && selectedFacilityId ? journeyDirection : null}
                selectedConsigneeKey={selectedConsigneeKey}
                tripJourneys={showViewTrips ? tripJourneys : []}
              />
            )}
            <NetworkGlobeLoader visible={showGlobe} onComplete={() => { setViewState(DEFAULT_VIEW); setIntroComplete(true) }} />
          </div>
        )}
        rightPanel={selectedFacility ? (
          <NetworkInsightPanel
            selectedFacility={selectedFacility}
            consignees={consigneesToShow.length > 0 ? consigneesToShow : facilityConsignees}
            lanes={facilityLanes}
            totalFacilities={filteredFacilities.length}
            activeTripsInNetwork={activeTripsInNetwork}
            facilitiesAtRisk={facilitiesAtRisk}
            networkHealthScore={networkHealthScore}
            journeyCount={journeyDirection === 'outbound' ? journeyCount : journeyCountInbound}
            loadingJourneyCount={loadingJourneyCount}
            journeyDirection={journeyDirection}
            servedCountFromJourneys={consigneesForMapFiltered.length}
            selectedConsigneeKey={selectedConsigneeKey}
            journeysForSelectedArc={journeysForSelectedArcFiltered}
            showAtRiskOnly={showAtRiskOnly}
            showDelayedOnly={showDelayedOnly}
            showServedConsignees={showServedConsignees}
            onClose={handleCloseDetailsPanel}
          />
        ) : null}
        floatingOverlays={(
          <>
            {introComplete && (
              <div style={{
                position: 'absolute',
                top: 20,
                left: '50%',
                transform: 'translateX(-50%)',
                width: selectedFacility ? 'min(50%, 700px)' : 'min(80%, 1100px)',
                zIndex: 12,
                transition: 'width 0.35s ease',
              }}>
                <TigerSightPanel insight={tigerSightInsight} isLoading={loadingJourneyCount} />
              </div>
            )}
            {selectedFacilityId && (
              <div
                style={{
                  position: 'absolute',
                  bottom: '56px',
                  left: '50%',
                  transform: introComplete ? 'translateX(-50%) translateY(0)' : 'translateX(-50%) translateY(60px)',
                  opacity: introComplete ? 1 : 0,
                  transition: `transform ${INTRO_OVERLAY_SLIDE_MS}ms ease-out, opacity ${INTRO_OVERLAY_SLIDE_MS}ms ease-out`,
                  zIndex: 11,
                  ...MAP_FLOATER_BAR_STYLE,
                }}
              >
                <div style={MAP_FLOATER_GROUP_STYLE}>
                  {(['map', 'nodeGraph'] as const).map((mode) => {
                    const active = networkViewMode === mode
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setNetworkViewMode(mode)}
                        style={mapFloaterPillStyle(active)}
                      >
                        {mode === 'nodeGraph' ? 'Orbital' : 'Map'}
                      </button>
                    )
                  })}
                </div>
                <div style={MAP_FLOATER_DIVIDER_STYLE} />
                <div style={MAP_FLOATER_GROUP_STYLE}>
                  {(['outbound', 'inbound'] as const).map((dir) => {
                    const active = journeyDirection === dir
                    return (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setJourneyDirection(dir)}
                        style={{ ...mapFloaterPillStyle(active), textTransform: 'capitalize' }}
                      >
                        {dir}
                      </button>
                    )
                  })}
                </div>
                <div style={MAP_FLOATER_DIVIDER_STYLE} />
                <button
                  type="button"
                  onClick={() => setShowServedConsignees((v) => !v)}
                  style={{ ...mapFloaterPillStyle(showServedConsignees), display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <span style={mapFloaterCheckboxStyle(showServedConsignees)} />
                  Consignees
                </button>
                <div style={MAP_FLOATER_DIVIDER_STYLE} />
                <button
                  type="button"
                  onClick={() => setShowViewTrips((v) => !v)}
                  disabled={loadingTripJourneys}
                  style={{
                    ...mapFloaterPillStyle(showViewTrips),
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: loadingTripJourneys ? 'wait' : 'pointer',
                    opacity: loadingTripJourneys ? 0.6 : 1,
                  }}
                >
                  <span style={mapFloaterCheckboxStyle(showViewTrips)} />
                  {loadingTripJourneys ? 'Loading…' : 'Trips'}
                  {showViewTrips && tripJourneys.length > 0 && (
                    <span style={{ fontSize: '10px', color: 'var(--text-tertiary)' }}>({tripJourneys.length})</span>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      />

      <LaneDetailSheet lane={selectedLane} isOpen={laneDetailOpen} onClose={() => { setLaneDetailOpen(false); setSelectedLaneId(null) }} />
    </div>
  )
}
