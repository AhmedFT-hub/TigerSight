import { useState, useEffect, useMemo, useCallback } from 'react'
import { useFTTheme } from 'ft-design-system'
import { getCartoTileUrlsForTheme, resolveFtMapTheme } from '../../utils/mapTheme'
import MapBasemapVeil from '../ExceptionConsole/shared/MapBasemapVeil'
import DeckGL from '@deck.gl/react'
import { ScatterplotLayer } from '@deck.gl/layers'
import { createIndiaBoundaryLayer } from '../../../../map/layers/indiaBoundaryLayer'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'

// --- Types ---

interface Mission {
  id: string
  missionNumber: string
  origin: string
  originCode: string
  destination: string
  destinationCode: string
  status: 'on_time' | 'delayed' | 'at_risk' | 'completed'
  progress: number
  primaryTask: string
  deliveryStatus: string
  alertDate: string
  requestedDeliveryDate: string
  predictedDeliveryDate: string
  position: [number, number]
  destPosition: [number, number]
  delayDays?: number
  alertMessage?: string
  category: 'intelligence' | 'weather' | 'anomaly' | 'operational'
  contributionBreakdown: { label: string; value: number; color: string }[]
  predictionHistory: number[]
}

interface Port {
  name: string
  code: string
  bars: { label: string; start: number; duration: number; color: string }[]
}

// --- Mock Data ---

const MOCK_MISSIONS: Mission[] = [
  {
    id: 'M001', missionNumber: '1298VB', origin: 'Incheon', originCode: 'KOR', destination: 'Guam', destinationCode: 'GU',
    status: 'delayed', progress: 20, primaryTask: 'Resupply Class III - POL',
    deliveryStatus: 'Predicted delayed', alertDate: '08/12/2023 at 17:15',
    requestedDeliveryDate: '08/14/2023', predictedDeliveryDate: '09/5/2023',
    position: [126.45, 37.47], destPosition: [144.79, 13.44], delayDays: 22,
    alertMessage: 'Mission #: 1298VB is predicted to be delayed by 22 days. SUSPECTED ADVERSARY BLOCKADE',
    category: 'intelligence',
    contributionBreakdown: [
      { label: 'Intelligence Reporting', value: 45, color: '#06B6D4' },
      { label: 'Anomalous AIS Tracks', value: 30, color: '#8B5CF6' },
      { label: 'Weather', value: 25, color: '#F59E0B' },
    ],
    predictionHistory: [0, 0, 2, 3, 5, 8, 12, 15, 18, 20, 22],
  },
  {
    id: 'M002', missionNumber: '59621BN', origin: 'Osaka', originCode: 'JPN', destination: 'Manila', destinationCode: 'PH',
    status: 'on_time', progress: 65, primaryTask: 'Equipment Transfer - Heavy',
    deliveryStatus: 'On schedule', alertDate: '-',
    requestedDeliveryDate: '08/20/2023', predictedDeliveryDate: '08/19/2023',
    position: [135.50, 34.69], destPosition: [120.98, 14.60],
    category: 'operational',
    contributionBreakdown: [
      { label: 'Weather', value: 60, color: '#F59E0B' },
      { label: 'Operational', value: 40, color: '#10B981' },
    ],
    predictionHistory: [0, 0, 0, -1, -1, -1, -1, -1, -1, -1, -1],
  },
  {
    id: 'M003', missionNumber: '7921WE', origin: 'Osaka', originCode: 'JPN', destination: 'Singapore', destinationCode: 'SG',
    status: 'on_time', progress: 85, primaryTask: 'Personnel Transfer',
    deliveryStatus: 'On schedule', alertDate: '-',
    requestedDeliveryDate: '08/10/2023', predictedDeliveryDate: '08/09/2023',
    position: [130.40, 25.50], destPosition: [103.85, 1.35],
    category: 'operational',
    contributionBreakdown: [
      { label: 'Operational', value: 80, color: '#10B981' },
      { label: 'Weather', value: 20, color: '#F59E0B' },
    ],
    predictionHistory: [0, 0, 0, 0, 0, -1, -1, -1, -1, -1, -1],
  },
  {
    id: 'M004', missionNumber: '4592V8', origin: 'Busan', originCode: 'KOR', destination: 'Darwin', destinationCode: 'AUS',
    status: 'on_time', progress: 50, primaryTask: 'Fuel Resupply',
    deliveryStatus: 'On schedule', alertDate: '-',
    requestedDeliveryDate: '08/25/2023', predictedDeliveryDate: '08/24/2023',
    position: [120.00, 10.00], destPosition: [130.84, -12.46],
    category: 'weather',
    contributionBreakdown: [
      { label: 'Weather', value: 70, color: '#F59E0B' },
      { label: 'Intelligence Reporting', value: 30, color: '#06B6D4' },
    ],
    predictionHistory: [0, 0, 1, 1, 0, 0, 0, -1, -1, -1, -1],
  },
  {
    id: 'M005', missionNumber: '7812NM', origin: 'Darwin', originCode: 'AUS', destination: 'Guam', destinationCode: 'GU',
    status: 'at_risk', progress: 35, primaryTask: 'Munitions Transfer',
    deliveryStatus: 'At risk', alertDate: '08/11/2023 at 09:30',
    requestedDeliveryDate: '08/18/2023', predictedDeliveryDate: '08/22/2023',
    position: [135.00, 0.00], destPosition: [144.79, 13.44], delayDays: 4,
    alertMessage: 'Mission #: 7812NM may be delayed by 4 days due to adverse weather conditions in the Western Pacific.',
    category: 'weather',
    contributionBreakdown: [
      { label: 'Weather', value: 65, color: '#F59E0B' },
      { label: 'Anomalous AIS Tracks', value: 20, color: '#8B5CF6' },
      { label: 'Operational', value: 15, color: '#10B981' },
    ],
    predictionHistory: [0, 0, 0, 1, 2, 3, 3, 4, 4, 4, 4],
  },
  {
    id: 'M006', missionNumber: '3341KP', origin: 'Jeju', originCode: 'KOR', destination: 'Okinawa', destinationCode: 'JPN',
    status: 'completed', progress: 100, primaryTask: 'Medical Supplies',
    deliveryStatus: 'Delivered', alertDate: '-',
    requestedDeliveryDate: '08/05/2023', predictedDeliveryDate: '08/04/2023',
    position: [128.50, 30.00], destPosition: [127.68, 26.34],
    category: 'operational',
    contributionBreakdown: [
      { label: 'Operational', value: 100, color: '#10B981' },
    ],
    predictionHistory: [0, 0, 0, 0, 0, 0, -1, -1, -1, -1, -1],
  },
]

const MOCK_PORTS: Port[] = [
  {
    name: 'Incheon', code: 'KOR',
    bars: [
      { label: 'Loading', start: 0, duration: 4, color: '#10B981' },
    ],
  },
  {
    name: 'Jeju', code: 'KOR',
    bars: [
      { label: 'Transit', start: 2, duration: 12, color: '#3B82F6' },
    ],
  },
  {
    name: 'Okinawa', code: 'JPN',
    bars: [
      { label: 'Delayed', start: 8, duration: 2, color: '#EF4444' },
      { label: 'Loading', start: 10, duration: 3, color: '#10B981' },
    ],
  },
  {
    name: 'Ph', code: 'GUAM',
    bars: [
      { label: 'Transit', start: 5, duration: 8, color: '#3B82F6' },
    ],
  },
]

const STATUS_CONFIG = {
  on_time: { label: 'On Time', color: '#10B981', bg: 'rgba(16,185,129,0.15)' },
  delayed: { label: 'Delayed', color: '#EF4444', bg: 'rgba(239,68,68,0.15)' },
  at_risk: { label: 'At Risk', color: '#F59E0B', bg: 'rgba(245,158,11,0.15)' },
  completed: { label: 'Completed', color: '#6366F1', bg: 'rgba(99,102,241,0.15)' },
}

const buildMapStyle = (tiles: string[]) => ({
  version: 8 as const,
  sources: {
    'raster-tiles': {
      type: 'raster' as const,
      tiles,
      tileSize: 256,
      attribution: ''
    }
  },
  layers: [
    { id: 'base-tiles', type: 'raster' as const, source: 'raster-tiles', minzoom: 0, maxzoom: 22 }
  ]
})

const QUICK_ACTIONS = [
  { label: 'Missions', icon: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5', color: '#06B6D4' },
  { label: 'Facilities', icon: 'M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3', color: '#8B5CF6' },
  { label: 'Assets', icon: 'M20 7h-4V3H8v4H4c-1.1 0-2 .9-2 2v11h20V9c0-1.1-.9-2-2-2zM10 5h4v2h-4V5z', color: '#10B981' },
  { label: 'Units', icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75', color: '#F43F5E' },
]

// --- Component ---

export default function CockpitDashboard() {
  const { isDark, isNight } = useFTTheme()
  const mapTheme = useMemo(() => resolveFtMapTheme(isDark, isNight), [isDark, isNight])
  const mapStyle = useMemo(() => buildMapStyle(getCartoTileUrlsForTheme(mapTheme)), [mapTheme])

  const [selectedMission, setSelectedMission] = useState<Mission>(MOCK_MISSIONS[0])
  const [sidebarTab, setSidebarTab] = useState<'summary' | 'list'>('list')
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<'progress_asc' | 'progress_desc'>('progress_asc')
  const [currentTime, setCurrentTime] = useState(new Date())

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  const missionsAtRisk = useMemo(() => MOCK_MISSIONS.filter(m => m.status === 'delayed' || m.status === 'at_risk').length, [])

  const filteredMissions = useMemo(() => {
    let list = MOCK_MISSIONS.filter(m =>
      m.missionNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.origin.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.destination.toLowerCase().includes(searchQuery.toLowerCase())
    )
    list.sort((a, b) => sortBy === 'progress_asc' ? a.progress - b.progress : b.progress - a.progress)
    return list
  }, [searchQuery, sortBy])

  const handleMissionClick = useCallback((mission: Mission) => {
    setSelectedMission(mission)
  }, [])

  const maxDays = 16
  const dayWidth = `${100 / maxDays}%`

  // Map layers
  const layers = useMemo(() => {
    const result: any[] = [createIndiaBoundaryLayer()]

    // All mission origin markers
    result.push(
      new ScatterplotLayer<Mission>({
        id: 'mission-origins',
        data: MOCK_MISSIONS,
        getPosition: (d) => d.position,
        getRadius: 180,
        getFillColor: (d) => {
          if (d.id === selectedMission?.id) return [6, 182, 212, 255]
          if (d.status === 'delayed') return [239, 68, 68, 220]
          if (d.status === 'at_risk') return [245, 158, 11, 220]
          return [16, 185, 129, 200]
        },
        getLineColor: (d) => d.id === selectedMission?.id ? [6, 182, 212, 255] : [255, 255, 255, 60],
        lineWidthMinPixels: 1,
        stroked: true,
        pickable: true,
        radiusMinPixels: 6,
        radiusMaxPixels: 14,
        onClick: (info) => {
          if (info.object) setSelectedMission(info.object)
        },
        updateTriggers: {
          getFillColor: [selectedMission?.id],
          getLineColor: [selectedMission?.id],
        },
      })
    )

    // Destination markers
    const destPoints = MOCK_MISSIONS.map(m => ({ ...m, position: m.destPosition }))
    result.push(
      new ScatterplotLayer<Mission & { position: [number, number] }>({
        id: 'mission-dests',
        data: destPoints,
        getPosition: (d) => d.position,
        getRadius: 120,
        getFillColor: [139, 92, 246, 180],
        getLineColor: [255, 255, 255, 40],
        lineWidthMinPixels: 1,
        stroked: true,
        pickable: false,
        radiusMinPixels: 5,
        radiusMaxPixels: 10,
      })
    )

    // Selected mission highlight ring
    if (selectedMission) {
      result.push(
        new ScatterplotLayer({
          id: 'selected-ring',
          data: [selectedMission],
          getPosition: (d: Mission) => d.position,
          getRadius: 400,
          getFillColor: [6, 182, 212, 30],
          getLineColor: [6, 182, 212, 150],
          lineWidthMinPixels: 2,
          stroked: true,
          filled: true,
          pickable: false,
          radiusMinPixels: 18,
          radiusMaxPixels: 28,
        })
      )
    }

    return result
  }, [selectedMission])

  const statusCfg = STATUS_CONFIG[selectedMission?.status || 'on_time']
  const timeStr = currentTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

  return (
    <div style={{
      height: '100%',
      minHeight: '500px',
      backgroundColor: '#000000',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      position: 'relative',
    }}>
      <style>{`
        @keyframes cp-fade-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes cp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
        @keyframes cp-glow { 0%, 100% { box-shadow: 0 0 8px rgba(6,182,212,0.2); } 50% { box-shadow: 0 0 16px rgba(6,182,212,0.4); } }
        @keyframes cp-bar-fill { from { width: 0%; } }
        .cp-scrollbar::-webkit-scrollbar { width: 4px; }
        .cp-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .cp-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 2px; }
        .cp-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.14); }
        .maplibregl-ctrl-attrib, .maplibregl-ctrl-logo, .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right { display: none !important; }
      `}</style>

      {/* Main area: sidebar + map + detail */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>

        {/* ===== LEFT SIDEBAR ===== */}
        <div style={{
          width: '280px',
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          borderRight: '1px solid rgba(255,255,255,0.05)',
          background: 'linear-gradient(180deg, rgba(12,16,28,0.98), rgba(8,12,22,0.99))',
        }}>
          {/* Overview header */}
          <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#E2E8F0', letterSpacing: '0.02em' }}>Overview</span>
              <span style={{ fontSize: '10px', color: 'rgba(148,163,184,0.5)', fontVariantNumeric: 'tabular-nums' }}>{timeStr}</span>
            </div>

            {/* Quick Actions */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '16px' }}>
              {QUICK_ACTIONS.map(action => (
                <button key={action.label} type="button" style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '10px 4px 8px',
                  border: 'none',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.03)' }}
                >
                  <div style={{
                    width: '32px', height: '32px', borderRadius: '50%',
                    backgroundColor: action.color, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: `0 0 10px ${action.color}40`,
                  }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d={action.icon} />
                    </svg>
                  </div>
                  <span style={{ fontSize: '9px', color: 'rgba(203,213,225,0.7)', fontWeight: 500 }}>{action.label}</span>
                </button>
              ))}
            </div>

            {/* Missions at risk */}
            <div style={{
              padding: '10px 12px',
              borderRadius: '10px',
              backgroundColor: 'rgba(239,68,68,0.06)',
              border: '1px solid rgba(239,68,68,0.12)',
            }}>
              <div style={{ fontSize: '10px', color: 'rgba(148,163,184,0.6)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '4px' }}>
                No. of Missions at Risk
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span style={{ fontSize: '22px', fontWeight: 800, color: '#F1F5F9' }}>{missionsAtRisk}</span>
                <span style={{ fontSize: '11px', color: '#EF4444', fontWeight: 600 }}>/ {MOCK_MISSIONS.length}</span>
              </div>
              {/* Mini sparkline */}
              <svg width="100%" height="28" viewBox="0 0 200 28" style={{ marginTop: '6px' }}>
                <polyline
                  points="0,22 20,18 40,20 60,14 80,16 100,10 120,12 140,8 160,6 180,10 200,8"
                  fill="none" stroke="#EF4444" strokeWidth="1.5" opacity="0.6"
                />
                <polyline
                  points="0,22 20,18 40,20 60,14 80,16 100,10 120,12 140,8 160,6 180,10 200,8"
                  fill="url(#risk-gradient)" opacity="0.15"
                />
                <defs>
                  <linearGradient id="risk-gradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EF4444" />
                    <stop offset="100%" stopColor="transparent" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          </div>

          {/* Tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid rgba(255,255,255,0.04)', flexShrink: 0 }}>
            {(['summary', 'list'] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setSidebarTab(tab)}
                style={{
                  flex: 1,
                  padding: '10px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: sidebarTab === tab ? '#E2E8F0' : 'rgba(148,163,184,0.4)',
                  fontSize: '11px',
                  fontWeight: sidebarTab === tab ? 600 : 400,
                  cursor: 'pointer',
                  borderBottom: sidebarTab === tab ? '2px solid #06B6D4' : '2px solid transparent',
                  textTransform: 'capitalize',
                }}
              >
                {tab === 'list' ? 'List of Missions' : 'Summary'}
              </button>
            ))}
          </div>

          {/* Search & Sort */}
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px', flexShrink: 0 }}>
            <div style={{ position: 'relative' }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="rgba(148,163,184,0.4)" strokeWidth="2" strokeLinecap="round" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}>
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '7px 10px 7px 30px',
                  borderRadius: '8px',
                  border: '1px solid rgba(255,255,255,0.06)',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  color: '#E2E8F0',
                  fontSize: '12px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.06)',
                backgroundColor: 'rgba(255,255,255,0.03)',
                color: 'rgba(203,213,225,0.7)',
                fontSize: '11px',
                outline: 'none',
                cursor: 'pointer',
                appearance: 'none',
                WebkitAppearance: 'none',
                backgroundImage: `url("data:image/svg+xml,%3Csvg width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%2394A3B8' stroke-width='2' xmlns='http://www.w3.org/2000/svg'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'right 10px center',
              }}
            >
              <option value="progress_asc" style={{ backgroundColor: '#111111' }}>Sort by Progress (Low to High)</option>
              <option value="progress_desc" style={{ backgroundColor: '#111111' }}>Sort by Progress (High to Low)</option>
            </select>
          </div>

          {/* Mission List */}
          <div className="cp-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 12px' }}>
            {filteredMissions.map((mission, idx) => {
              const sc = STATUS_CONFIG[mission.status]
              const isSelected = selectedMission?.id === mission.id
              return (
                <div
                  key={mission.id}
                  onClick={() => handleMissionClick(mission)}
                  style={{
                    padding: '12px',
                    borderRadius: '10px',
                    marginBottom: '6px',
                    cursor: 'pointer',
                    backgroundColor: isSelected ? 'rgba(6,182,212,0.08)' : 'rgba(255,255,255,0.02)',
                    border: isSelected ? '1px solid rgba(6,182,212,0.2)' : '1px solid rgba(255,255,255,0.03)',
                    transition: 'all 0.15s',
                    animation: `cp-fade-in 0.3s ease-out ${idx * 0.05}s both`,
                  }}
                  onMouseEnter={e => { if (!isSelected) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)' }}
                  onMouseLeave={e => { if (!isSelected) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.02)' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#E2E8F0' }}>
                      Mon #: {mission.missionNumber}
                    </span>
                    <span style={{
                      fontSize: '9px', fontWeight: 600, padding: '2px 7px', borderRadius: '4px',
                      backgroundColor: sc.bg, color: sc.color,
                    }}>
                      {sc.label}
                    </span>
                  </div>
                  <div style={{ fontSize: '10px', color: 'rgba(148,163,184,0.6)', marginBottom: '8px' }}>
                    {mission.origin}, {mission.originCode}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ fontSize: '10px', color: 'rgba(148,163,184,0.5)', whiteSpace: 'nowrap' }}>
                      Progress to Destination
                    </div>
                    <div style={{ flex: 1, height: '4px', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: '2px', overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${mission.progress}%`,
                        backgroundColor: sc.color,
                        borderRadius: '2px',
                        transition: 'width 0.5s ease',
                      }} />
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#E2E8F0', fontVariantNumeric: 'tabular-nums', minWidth: '28px', textAlign: 'right' }}>
                      {mission.progress}%
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* ===== CENTER MAP ===== */}
        <div style={{ flex: 1, position: 'relative', minWidth: 0 }}>
          <DeckGL
            initialViewState={{
              longitude: 130,
              latitude: 15,
              zoom: 3.2,
              pitch: 0,
              bearing: 0,
              minZoom: 2,
              maxZoom: 12,
            }}
            controller={true}
            layers={layers}
            style={{ position: 'absolute', top: '0', left: '0', width: '100%', height: '100%' }}
          >
            <MapLibreMap mapStyle={mapStyle as any} attributionControl={false} />
          </DeckGL>
          <MapBasemapVeil theme={mapTheme} />

          {/* Map overlay labels */}
          <div style={{
            position: 'absolute', top: '12px', left: '12px',
            display: 'flex', gap: '8px', zIndex: 5,
          }}>
            {['Geospatial', 'Satellite'].map((label, i) => (
              <button key={label} type="button" style={{
                padding: '5px 12px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.08)',
                backgroundColor: i === 0 ? 'rgba(6,182,212,0.15)' : 'rgba(255,255,255,0.03)',
                color: i === 0 ? '#06B6D4' : 'rgba(148,163,184,0.5)',
                fontSize: '11px', fontWeight: 500, cursor: 'pointer',
              }}>
                <span style={{ marginRight: '5px' }}>{i === 0 ? '●' : '○'}</span>
                {label}
              </button>
            ))}
          </div>

          {/* Top map nav */}
          <div style={{
            position: 'absolute', top: '12px', left: '50%', transform: 'translateX(-50%)',
            display: 'flex', gap: '2px', zIndex: 5,
            background: 'rgba(15,20,35,0.7)', backdropFilter: 'blur(8px)',
            borderRadius: '8px', padding: '3px', border: '1px solid rgba(255,255,255,0.06)',
          }}>
            {['Node Graph View', 'Visualizations', 'Actions'].map((label, i) => (
              <button key={label} type="button" style={{
                padding: '5px 14px', borderRadius: '6px', border: 'none',
                backgroundColor: i === 0 ? 'rgba(6,182,212,0.12)' : 'transparent',
                color: i === 0 ? '#06B6D4' : 'rgba(148,163,184,0.5)',
                fontSize: '11px', fontWeight: 500, cursor: 'pointer',
                transition: 'all 0.15s',
              }}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* ===== RIGHT DETAIL PANEL ===== */}
        <div className="cp-scrollbar" style={{
          width: '300px',
          flexShrink: 0,
          borderLeft: '1px solid rgba(255,255,255,0.05)',
          background: 'linear-gradient(180deg, rgba(12,16,28,0.98), rgba(8,12,22,0.99))',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
        }}>
          {/* Detail Header */}
          <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#E2E8F0' }}>Details</span>
            <button type="button" style={{
              fontSize: '10px', color: '#06B6D4', border: '1px solid rgba(6,182,212,0.2)', backgroundColor: 'transparent',
              padding: '3px 10px', borderRadius: '5px', cursor: 'pointer',
            }}>
              Zoom in
            </button>
          </div>

          {selectedMission && (
            <div style={{ padding: '14px 16px', flex: 1 }}>
              {/* Alert Card */}
              {selectedMission.alertMessage && (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(6,182,212,0.06)',
                  border: '1px solid rgba(6,182,212,0.12)',
                  marginBottom: '16px',
                  animation: 'cp-fade-in 0.3s ease-out',
                }}>
                  <div style={{ fontSize: '11px', color: '#CBD5E1', lineHeight: 1.5 }}>
                    {selectedMission.alertMessage}
                  </div>
                </div>
              )}

              {/* Contribution by Category */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'rgba(148,163,184,0.7)', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  Contribution by Category
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="rgba(148,163,184,0.4)" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
                </div>
                {/* Stacked bar */}
                <div style={{ display: 'flex', height: '14px', borderRadius: '4px', overflow: 'hidden', marginBottom: '10px' }}>
                  {selectedMission.contributionBreakdown.map((seg, i) => (
                    <div key={i} style={{
                      width: `${seg.value}%`, height: '100%', backgroundColor: seg.color,
                      animation: `cp-bar-fill 0.6s ease-out ${i * 0.15}s both`,
                    }} />
                  ))}
                </div>
                {/* Scale */}
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  {['10%', '20%', '30%', '40%', '50%', '60%', '70%', '80%', '90%'].map(p => (
                    <span key={p} style={{ fontSize: '8px', color: 'rgba(148,163,184,0.3)' }}>{p}</span>
                  ))}
                </div>
                {/* Legend */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {selectedMission.contributionBreakdown.map((seg, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <div style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: seg.color }} />
                      <span style={{ fontSize: '9px', color: 'rgba(148,163,184,0.6)' }}>{seg.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* View Detail link */}
              <div style={{ marginBottom: '18px' }}>
                <a href="#" onClick={e => e.preventDefault()} style={{
                  fontSize: '11px', color: '#06B6D4', textDecoration: 'none',
                  display: 'flex', alignItems: 'center', gap: '4px',
                }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" /></svg>
                  View Detail in Evidence Package
                </a>
              </div>

              {/* Mission Detail */}
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '14px', marginBottom: '16px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#E2E8F0', marginBottom: '12px' }}>Mission Detail</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px' }}>
                  {[
                    { label: 'MISSION NUMBER', value: selectedMission.missionNumber, link: true },
                    { label: 'PRIMARY TASK', value: selectedMission.primaryTask },
                    { label: 'DELIVERY STATUS', value: selectedMission.deliveryStatus, statusColor: statusCfg.color },
                    { label: 'ALERT DATE', value: selectedMission.alertDate },
                    { label: 'REQUESTED DELIVERY DATE', value: selectedMission.requestedDeliveryDate },
                    { label: 'PREDICTED DELIVERY DATE', value: selectedMission.predictedDeliveryDate },
                  ].map(item => (
                    <div key={item.label}>
                      <div style={{ fontSize: '8px', fontWeight: 600, color: 'rgba(148,163,184,0.45)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '3px' }}>
                        {item.label}
                      </div>
                      <div style={{ fontSize: '11px', color: item.statusColor || '#CBD5E1', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {item.value}
                        {item.link && (
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#06B6D4" strokeWidth="2"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" /></svg>
                        )}
                        {item.statusColor && (
                          <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: item.statusColor, display: 'inline-block' }} />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Delivery Prediction Overtime */}
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '14px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#E2E8F0', marginBottom: '4px' }}>Delivery Prediction Overtime</div>
                <div style={{ fontSize: '9px', color: 'rgba(148,163,184,0.4)', marginBottom: '10px' }}>Last 1 Month</div>
                <svg width="100%" height="80" viewBox="0 0 260 80">
                  {/* Grid lines */}
                  {[0, 20, 40, 60].map(y => (
                    <line key={y} x1="0" y1={y} x2="260" y2={y} stroke="rgba(255,255,255,0.04)" strokeWidth="0.5" />
                  ))}
                  {/* Requested line */}
                  <line x1="0" y1="40" x2="260" y2="40" stroke="#3B82F6" strokeWidth="1" strokeDasharray="3,3" opacity="0.4" />
                  {/* Prediction line */}
                  <polyline
                    points={selectedMission.predictionHistory.map((v, i) => `${i * 26},${40 - v * 2}`).join(' ')}
                    fill="none" stroke="#EF4444" strokeWidth="1.5" opacity="0.8"
                  />
                  {/* End dot */}
                  <circle
                    cx={selectedMission.predictionHistory.length * 26 - 26}
                    cy={40 - selectedMission.predictionHistory[selectedMission.predictionHistory.length - 1] * 2}
                    r="3" fill="#EF4444"
                  />
                </svg>
                <div style={{ display: 'flex', gap: '14px', marginTop: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <div style={{ width: '12px', height: '2px', backgroundColor: '#3B82F6', borderRadius: '1px' }} />
                    <span style={{ fontSize: '9px', color: 'rgba(148,163,184,0.5)' }}>Requested</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <div style={{ width: '12px', height: '2px', backgroundColor: '#EF4444', borderRadius: '1px' }} />
                    <span style={{ fontSize: '9px', color: 'rgba(148,163,184,0.5)' }}>Predicted</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ===== BOTTOM STRIP: PORTS TIMELINE ===== */}
      <div style={{
        height: '130px',
        flexShrink: 0,
        borderTop: '1px solid rgba(255,255,255,0.05)',
        background: 'linear-gradient(180deg, rgba(12,16,28,0.98), rgba(8,12,22,0.99))',
        padding: '10px 16px',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <div style={{ fontSize: '11px', fontWeight: 600, color: '#E2E8F0', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#06B6D4" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
          Ports
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {/* Day headers */}
          <div style={{ display: 'flex', paddingLeft: '100px' }}>
            {Array.from({ length: maxDays }, (_, i) => (
              <div key={i} style={{ width: dayWidth, fontSize: '8px', color: 'rgba(148,163,184,0.3)', textAlign: 'center' }}>
                {i > 0 && i % 4 === 0 ? `${i} days` : ''}
              </div>
            ))}
          </div>
          {/* Port rows */}
          {MOCK_PORTS.map(port => (
            <div key={port.name} style={{ display: 'flex', alignItems: 'center', height: '20px' }}>
              <div style={{ width: '100px', flexShrink: 0, fontSize: '10px', color: 'rgba(203,213,225,0.7)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {port.name}, {port.code}
              </div>
              <div style={{ flex: 1, position: 'relative', height: '12px', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: '3px' }}>
                {port.bars.map((bar, i) => (
                  <div
                    key={i}
                    style={{
                      position: 'absolute',
                      left: `${(bar.start / maxDays) * 100}%`,
                      width: `${(bar.duration / maxDays) * 100}%`,
                      height: '100%',
                      backgroundColor: bar.color,
                      borderRadius: '3px',
                      opacity: 0.7,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span style={{ fontSize: '8px', color: '#fff', fontWeight: 600, textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}>
                      {bar.duration} days
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
