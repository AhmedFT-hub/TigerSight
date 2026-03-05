import { useLocation } from 'react-router-dom'
import { useState, useCallback, useEffect } from 'react'
import { Icon, Row, Col, SegmentedTabs as FTSegmentedTabs, SegmentedTabItem } from 'ft-design-system'
import type { GlobalFilters, TabId } from '../types/metrics'
import ModuleNavigationTabs from './ModuleNavigationTabs'

interface TitleBarProps {
  globalFilters: GlobalFilters
  onFiltersChange: (filters: Partial<GlobalFilters>) => void
  /** Secondary tabs shown when Pulse is active (Orders, Shipments) */
  pulseSecondaryTabs?: { id: TabId; label: string }[]
  activePulseTab?: TabId
  onPulseTabChange?: (tabId: TabId) => void
  /** Chip filter for Active Journeys: "All" (map) | "Journeys At-Risk" (dashboard) */
  journeysAtRiskFilter?: boolean
  onJourneysAtRiskFilterChange?: (showAtRisk: boolean) => void
  /** Shipments FTL/PTL filter - shown when Shipments tab is active */
  shipmentTripType?: 'ftl' | 'ptl'
  onShipmentTripTypeChange?: (tripType: 'ftl' | 'ptl' | undefined) => void
}

export default function TitleBar({ globalFilters, onFiltersChange, pulseSecondaryTabs = [], activePulseTab, onPulseTabChange, journeysAtRiskFilter = false, onJourneysAtRiskFilterChange, shipmentTripType, onShipmentTripTypeChange }: TitleBarProps) {
  const location = useLocation()
  const searchParams = new URLSearchParams(location.search)
  const tabParam = searchParams.get('tab')
  const isPulseActive = (location.pathname === '/summarydashboard' || location.pathname.startsWith('/summarydashboard')) && tabParam !== 'journeys' && tabParam !== 'journeys-at-risk' && tabParam !== 'war-room' && tabParam !== 'cockpit' && tabParam !== 'exceptions'
  const isActiveJourneys = (location.pathname === '/summarydashboard' || location.pathname.startsWith('/summarydashboard')) && (tabParam === 'journeys' || tabParam === 'journeys-at-risk')
  const isLegacyJourneysAtRisk = location.pathname === '/journeys-at-risk' || location.pathname.startsWith('/journeys-at-risk')
  const showPulseSecondaryTabs = isPulseActive && pulseSecondaryTabs.length > 0 && activePulseTab && onPulseTabChange
  const showJourneysAtRiskChip = (isActiveJourneys || isLegacyJourneysAtRisk) && onJourneysAtRiskFilterChange
  const showShipmentTripTypeFilter = false // FTL/PTL are now separate tabs

  const [isFullscreen, setIsFullscreen] = useState(!!document.fullscreenElement)
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
    } else {
      document.exitFullscreen().catch(() => {})
    }
  }, [])
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  return (
    <div style={{ backgroundColor: 'var(--background)', padding: 'var(--spacing-x5)', borderBottom: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>
        <Row align="middle" justify="space-between" style={{ flexWrap: 'nowrap' }}>
          {/* Title — left */}
          <Col flex="0 0 auto" style={{ width: 'fit-content', display: 'flex' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x3)' }}>
              <Icon name="dashboard" size={24} color="var(--muted-foreground)" />
              <span style={{ fontSize: '20px', fontWeight: 600, color: 'var(--foreground)', fontFamily: 'var(--font-family-primary, Inter, sans-serif)' }}>TigerSight</span>
            </div>
          </Col>

          {/* Module navigation tabs — center */}
          <Col flex="1 1 auto" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minWidth: 0 }}>
            <ModuleNavigationTabs />
          </Col>

          {/* Fullscreen button — right */}
          <Col flex="0 0 auto" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--background)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--muted-foreground)',
                transition: 'all 0.15s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--border)'
                e.currentTarget.style.color = 'var(--foreground)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--background)'
                e.currentTarget.style.color = 'var(--muted-foreground)'
              }}
            >
              {isFullscreen ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                </svg>
              )}
            </button>
          </Col>
        </Row>
        {(showPulseSecondaryTabs || showJourneysAtRiskChip) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x4)', flexWrap: 'wrap' }}>
            {showPulseSecondaryTabs && (
            <FTSegmentedTabs
              value={activePulseTab}
              onChange={(value) => onPulseTabChange(value as TabId)}
              style={{
                backgroundColor: 'var(--secondary)',
                padding: 'var(--spacing-x1) var(--spacing-x2)',
                borderRadius: 'var(--radius-lg)',
                gap: 'var(--spacing-x1)',
                height: 'var(--component-height-md)',
                width: 'fit-content',
                justifyContent: 'center',
                alignItems: 'center',
                display: 'flex',
              }}
            >
              {pulseSecondaryTabs.map((tab) => (
                <SegmentedTabItem
                  key={tab.id}
                  value={tab.id}
                  label={tab.label}
                  style={{ width: 'fit-content', paddingLeft: '8px', paddingRight: '8px', pointerEvents: 'auto', cursor: 'pointer' }}
                />
              ))}
            </FTSegmentedTabs>
            )}
            {showJourneysAtRiskChip && (
              <button
                type="button"
                onClick={() => onJourneysAtRiskFilterChange(!journeysAtRiskFilter)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-lg)',
                  border: journeysAtRiskFilter
                    ? '1.5px solid var(--primary)'
                    : '1px solid var(--border)',
                  backgroundColor: journeysAtRiskFilter
                    ? 'var(--secondary)'
                    : 'var(--background)',
                  color: journeysAtRiskFilter
                    ? 'var(--primary)'
                    : 'var(--muted-foreground)',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: journeysAtRiskFilter ? 600 : 400,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  height: 'var(--component-height-md)',
                  whiteSpace: 'nowrap',
                }}
              >
                <Icon name="alert" size={14} />
                Journeys At-Risk
                {journeysAtRiskFilter && (
                  <Icon name="close" size={12} style={{ marginLeft: '2px' }} />
                )}
              </button>
            )}
            {showShipmentTripTypeFilter && (
              <FTSegmentedTabs
                value={shipmentTripType ?? 'all'}
                onChange={(value) => onShipmentTripTypeChange(value === 'all' ? undefined : (value as 'ftl' | 'ptl'))}
                style={{
                  backgroundColor: 'var(--secondary)',
                  padding: 'var(--spacing-x1) var(--spacing-x2)',
                  borderRadius: 'var(--radius-lg)',
                  gap: 'var(--spacing-x1)',
                  height: 'var(--component-height-md)',
                  width: 'fit-content',
                  justifyContent: 'center',
                  alignItems: 'center',
                  display: 'flex',
                }}
              >
                <SegmentedTabItem value="all" label="All" style={{ width: 'fit-content', paddingLeft: '8px', paddingRight: '8px', pointerEvents: 'auto', cursor: 'pointer' }} />
                <SegmentedTabItem value="ftl" label="FTL" style={{ width: 'fit-content', paddingLeft: '8px', paddingRight: '8px', pointerEvents: 'auto', cursor: 'pointer' }} />
                <SegmentedTabItem value="ptl" label="PTL" style={{ width: 'fit-content', paddingLeft: '8px', paddingRight: '8px', pointerEvents: 'auto', cursor: 'pointer' }} />
              </FTSegmentedTabs>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
