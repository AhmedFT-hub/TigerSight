import { useState, useCallback, useMemo, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Typography, Row, Col, Spacer, Card, Loader } from 'ft-design-system'
import type { TabId, GlobalFilters } from '../types/metrics'
import AppHeader from '../components/AppHeader'
import TitleBar from '../components/TitleBar'
import type { ViewMode, PriorityFilter, PrioritySelection } from '../components/TabControls'
import NewLifecycleBoard from '../components/NewLifecycleBoard'
import OrdersTableView from '../components/OrdersTableView'
import FilterPane from '../components/FilterPane'
import OrderDetailsDrawer from '../components/OrderDetailsDrawer'
import JourneyRiskDashboard from '../components/JourneyRiskDashboard'
import JourneysMapView from '../components/JourneysMapView'
import LiveJourneysWarRoom from '../components/WarRoom/LiveJourneysWarRoom'
import CockpitDashboard from '../components/Cockpit/CockpitDashboard'
import ExceptionCommandConsole from '../components/ExceptionConsole/ExceptionCommandConsole'
import NetworkDashboard from '../components/Network/NetworkDashboard'
import AgentsDashboard from '../components/Agents/AgentsDashboard'
import { useMetricsData } from '../data/useMetricsData'
import { usePermissions } from '../hooks/usePermissions'
import { useOrdersTableData } from '../hooks/useOrdersTableData'
import { useAppLoader } from '../../../AppLoaderContext'

const ALL_TABS: { id: TabId; label: string }[] = [
  { id: 'orders', label: 'Orders' },
  { id: 'journeys', label: 'FTL' },
  { id: 'journeys-at-risk', label: 'Journeys At-Risk' },
  { id: 'shipments', label: 'FTL' },
  { id: 'ptl', label: 'PTL' },
  { id: 'invoices', label: 'Invoices' },
]

const getDefaultDateRange = () => {
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 30)
  return { start, end }
}

export default function SummaryDashboardPage() {
  const { availableTabs, canAccessTab } = usePermissions()
  const { setAppLoading } = useAppLoader()
  const location = useLocation()
  const navigate = useNavigate()
  
  // Check if this is the initial load after login (not a navigation from another internal route)
  const isInitialLoad = useMemo(() => {
    const hasLoadedBefore = sessionStorage.getItem('summary-dashboard-initial-load-completed')
    const isFromInternalRoute = location.state?.from?.startsWith('/')
    return !hasLoadedBefore && !isFromInternalRoute
  }, [location.state])
  
  const [hasInitialLoadCompleted, setHasInitialLoadCompleted] = useState(!isInitialLoad)


  const tabs = useMemo(() => {
    return ALL_TABS.filter((tab) => canAccessTab(tab.id))
  }, [canAccessTab])

  // Pulse secondary tabs: Orders, FTL (shipments), PTL (shown when Pulse is active)
  const pulseSecondaryTabs = useMemo(() => {
    return tabs.filter((tab) => tab.id === 'orders' || tab.id === 'shipments' || tab.id === 'ptl')
  }, [tabs])

  const defaultTab = tabs[0]?.id || 'journeys'
  const defaultPulseTab = pulseSecondaryTabs[0]?.id || 'orders'
  
  // Check if URL indicates tab. Active Journeys defaults to map (journeys); chip filter toggles to journeys-at-risk
  const initialTab = useMemo(() => {
    if (location.pathname === '/journeys-at-risk' || location.pathname.startsWith('/journeys-at-risk')) {
      return 'journeys-at-risk' as TabId
    }
    const searchParams = new URLSearchParams(location.search)
    const tabParam = searchParams.get('tab')
    if (tabParam === 'war-room') return 'war-room' as TabId
    if (tabParam === 'cockpit') return 'cockpit' as TabId
    if (tabParam === 'exceptions') return 'exceptions' as TabId
    if (tabParam === 'network') return 'network' as TabId
    if (tabParam === 'agents' || tabParam?.startsWith('agents-')) return tabParam as TabId
    if (tabParam === 'journeys') return 'journeys' as TabId
    if (tabParam === 'journeys-at-risk' && canAccessTab('journeys-at-risk')) return 'journeys-at-risk' as TabId
    if (tabParam === 'orders' && canAccessTab('orders')) return 'orders' as TabId
    if (tabParam === 'shipments' && canAccessTab('shipments')) return 'shipments' as TabId
    if (tabParam === 'ptl' && canAccessTab('ptl')) return 'ptl' as TabId
    // Default to exceptions tab
    return 'exceptions' as TabId
  }, [location.pathname, location.search, defaultTab, defaultPulseTab, pulseSecondaryTabs, canAccessTab])
  
  const [activeTab, setActiveTab] = useState<TabId>(initialTab)
  
  // Update active tab when URL changes
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search)
    
    if (location.pathname === '/journeys-at-risk' || location.pathname.startsWith('/journeys-at-risk')) {
      setActiveTab('journeys-at-risk')
    } else if (location.pathname === '/summarydashboard' || location.pathname.startsWith('/summarydashboard')) {
      const tabParam = searchParams.get('tab')
      if (tabParam === 'war-room') {
        setActiveTab('war-room')
      } else if (tabParam === 'cockpit') {
        setActiveTab('cockpit')
      } else if (tabParam === 'exceptions') {
        setActiveTab('exceptions')
      } else if (tabParam === 'network') {
        setActiveTab('network')
      } else if (tabParam === 'agents' || tabParam?.startsWith('agents-')) {
        setActiveTab(tabParam as TabId)
      } else if (tabParam === 'journeys') {
        setActiveTab('journeys')
      } else if (tabParam === 'journeys-at-risk' && canAccessTab('journeys-at-risk')) {
        setActiveTab('journeys-at-risk')
      } else if (tabParam === 'orders' && canAccessTab('orders')) {
        setActiveTab('orders')
      } else if (tabParam === 'shipments' && canAccessTab('shipments')) {
        setActiveTab('shipments')
      } else if (tabParam === 'ptl' && canAccessTab('ptl')) {
        setActiveTab('ptl')
      } else if (!tabParam) {
        setActiveTab('exceptions')
      }
    }
  }, [location.pathname, location.search, defaultTab, defaultPulseTab, pulseSecondaryTabs, activeTab, canAccessTab])
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    // Default to 'grid' for orders, 'grid' for journeys
    return 'grid'
  })
  const [priorityFilter, setPriorityFilter] = useState<PrioritySelection>([])
  const [selectedFilters, setSelectedFilters] = useState<Set<'inbound' | 'outbound' | 'ftl' | 'ptl' | 'delivery-delayed'>>(new Set())
  const [selectedOutboundOption, setSelectedOutboundOption] = useState<string | null>(null)
  const [isFilterPaneOpen, setIsFilterPaneOpen] = useState(false)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  const [globalFilters, setGlobalFilters] = useState<GlobalFilters>({
    locationId: undefined,
    locationName: 'All Locations',
    transporterId: undefined,
    transporterName: 'All Transporters',
    consigneeId: undefined,
    consigneeName: 'All Consignees',
    dateRange: getDefaultDateRange(),
    priority: defaultTab === 'shipments' ? priorityFilter : undefined
  })

  const { tabData, isLoading, error, refetch } = useMetricsData(activeTab, globalFilters)

  useEffect(() => {
    // Only show loader on true initial load (after login), not on navigation between tabs
    if (!isInitialLoad) {
      // Not initial load, skip loader logic
      return
    }

    if (!hasInitialLoadCompleted && isLoading) {
      setAppLoading(true)
      return
    }

    if (!hasInitialLoadCompleted && !isLoading) {
      setHasInitialLoadCompleted(true)
      setAppLoading(false)
      // Mark initial load as completed in session storage
      sessionStorage.setItem('summary-dashboard-initial-load-completed', 'true')
    }
  }, [hasInitialLoadCompleted, isLoading, setAppLoading, isInitialLoad])

  // Fetch orders data for quick filter counts (only when orders tab is active)
  const { summary: ordersSummary } = useOrdersTableData({
    selectedFilters: new Set(),
    selectedOutboundOption: null,
    globalFilters,
    page: 1,
    pageSize: 1, // We only need the summary, not the actual orders
    enabled: activeTab === 'orders',
  })

  const handleTabChange = useCallback((tabId: TabId) => {
    setActiveTab(tabId)
    setGlobalFilters((prev) => ({
      ...prev,
      priority: tabId === 'shipments' && priorityFilter.length > 0 ? priorityFilter : undefined,
      shipmentTripType: tabId === 'shipments' ? prev.shipmentTripType : undefined
    }))
    
    // Update URL when switching tabs (for module nav sync)
    if (tabId === 'war-room') {
      navigate('/summarydashboard?tab=war-room', { replace: true })
    } else if (tabId === 'cockpit') {
      navigate('/summarydashboard?tab=cockpit', { replace: true })
    } else if (tabId === 'exceptions') {
      navigate('/summarydashboard?tab=exceptions', { replace: true })
    } else if (tabId === 'network') {
      navigate('/summarydashboard?tab=network', { replace: true })
    } else if (tabId === 'agents' || tabId.startsWith('agents-')) {
      navigate(`/summarydashboard?tab=${tabId}`, { replace: true })
    } else if (tabId === 'journeys-at-risk') {
      navigate('/summarydashboard?tab=journeys-at-risk', { replace: true })
    } else if (tabId === 'journeys') {
      navigate('/summarydashboard?tab=journeys', { replace: true })
    } else if (tabId === 'orders') {
      navigate('/summarydashboard?tab=orders', { replace: true })
    } else if (tabId === 'shipments') {
      navigate('/summarydashboard?tab=shipments', { replace: true })
    } else if (tabId === 'ptl') {
      navigate('/summarydashboard?tab=ptl', { replace: true })
    } else if (location.pathname === '/journeys-at-risk') {
      navigate('/summarydashboard', { replace: true })
    } else if (tabId !== 'journeys' && new URLSearchParams(location.search).get('tab') === 'journeys') {
      navigate('/summarydashboard', { replace: true })
    }
  }, [priorityFilter, navigate, location.pathname])

  const handleFiltersChange = useCallback((filters: Partial<GlobalFilters>) => {
    setGlobalFilters((prev) => ({ ...prev, ...filters }))
  }, [])

  const handleRefresh = useCallback(() => {
    refetch()
  }, [refetch])

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode)
    if (mode === 'table') {
      console.log('Table view selected - implementation pending design')
    }
  }, [])

  const handlePriorityFilterChange = useCallback((priority: PrioritySelection) => {
    setPriorityFilter(priority)

    if (activeTab === 'shipments') {
      setGlobalFilters((prev) => ({
        ...prev,
        priority: priority.length > 0 ? priority : undefined
      }))
    }
  }, [activeTab])

  const handleFilterClick = useCallback(() => {
    setIsFilterPaneOpen(true)
  }, [])

  const handleQuickFilterClick = useCallback((filterId: string, optionId?: string) => {
    if (filterId === 'outbound' && optionId) {
      // Handle outbound sub-options (FTL/PTL)
      const newOption = selectedOutboundOption === optionId ? null : optionId
      setSelectedOutboundOption(newOption)
      
      // Update parent outbound filter state
      setSelectedFilters(prev => {
        const newSet = new Set(prev)
        if (newOption) {
          // Selecting an option - ensure outbound is selected and inbound is deselected
          newSet.delete('inbound')
          newSet.add('outbound')
        } else {
          // Deselecting option - deselect outbound parent too
          newSet.delete('outbound')
        }
        return newSet
      })
    } else {
      // Handle main filters
      const typedFilterId = filterId as 'inbound' | 'outbound' | 'ftl' | 'ptl' | 'delivery-delayed'
      setSelectedFilters(prev => {
        const newSet = new Set(prev)
        const isCurrentlySelected = newSet.has(typedFilterId)
        
        if (isCurrentlySelected) {
          // Deselecting
          newSet.delete(typedFilterId)
          // If deselecting outbound, also clear the selected option
          if (typedFilterId === 'outbound') {
            setSelectedOutboundOption(null)
          }
        } else {
          // Selecting
          if (typedFilterId === 'inbound') {
            // Deselect outbound when selecting inbound (mutually exclusive)
            newSet.delete('outbound')
            setSelectedOutboundOption(null)
          } else if (typedFilterId === 'outbound') {
            // Deselect inbound when selecting outbound (mutually exclusive)
            newSet.delete('inbound')
          }
          newSet.add(typedFilterId)
        }
        return newSet
      })
    }
  }, [selectedOutboundOption])

  // Calculate filtered counts for QuickFilters from API summary
  const quickFilterCounts = useMemo(() => {
    if (activeTab !== 'orders' || !ordersSummary) {
      return {
        inbound: 0,
        outbound: 0,
        ftl: 0,
        ptl: 0,
        deliveryDelayed: 0,
      }
    }

    return {
      inbound: ordersSummary.inbound || 0,
      outbound: ordersSummary.outbound || 0,
      ftl: ordersSummary.ftl || 0,
      ptl: ordersSummary.ptl || 0,
      deliveryDelayed: ordersSummary.deliveryDelayed || 0,
    }
  }, [activeTab, ordersSummary])

  const handleOpenOrderDetails = useCallback((orderId: string) => {
    setSelectedOrderId(orderId)
    setIsDrawerOpen(true)
  }, [])

  const handleCloseDrawer = useCallback(() => {
    setIsDrawerOpen(false)
    setSelectedOrderId(null)
  }, [])

  if (!hasInitialLoadCompleted && isLoading) {
    return null
  }

  if (availableTabs.length === 0) {
    return (
      <div>
        <AppHeader />
        <TitleBar
          globalFilters={globalFilters}
          onFiltersChange={handleFiltersChange}
        />
        <div>
          <Row justify="center" align="middle" style={{ minHeight: '60vh' }}>
            <Col span={12}>
              <Card style={{ textAlign: 'center' }}>
                <Typography variant="title-secondary">Access Restricted</Typography>
                <Spacer size="small" />
                <Typography variant="body-primary-regular">You don't have permission to view the Summary Dashboard.</Typography>
                <Typography variant="body-primary-regular">Please contact your administrator for access.</Typography>
              </Card>
            </Col>
          </Row>
        </div>
      </div>
    )
  }

  return (
    <>
      <AppHeader />

      <TitleBar
        globalFilters={globalFilters}
        onFiltersChange={handleFiltersChange}
        pulseSecondaryTabs={(activeTab === 'orders' || activeTab === 'shipments' || activeTab === 'ptl') ? pulseSecondaryTabs : []}
        activePulseTab={pulseSecondaryTabs.length > 0 && (activeTab === 'orders' || activeTab === 'shipments' || activeTab === 'ptl') ? activeTab : pulseSecondaryTabs[0]?.id}
        onPulseTabChange={handleTabChange}
        journeysAtRiskFilter={activeTab === 'journeys-at-risk'}
        onJourneysAtRiskFilterChange={(showAtRisk) => handleTabChange(showAtRisk ? 'journeys-at-risk' : 'journeys')}
        shipmentTripType={activeTab === 'shipments' ? globalFilters.shipmentTripType : undefined}
        onShipmentTripTypeChange={(tripType) => handleFiltersChange({ shipmentTripType: tripType })}
      />

      <FilterPane
        open={isFilterPaneOpen}
        onOpenChange={setIsFilterPaneOpen}
        globalFilters={globalFilters}
        onFiltersChange={handleFiltersChange}
        transporterPtlOnly={activeTab === 'shipments'}
      />

      <OrderDetailsDrawer
        open={isDrawerOpen}
        orderId={selectedOrderId}
        onClose={handleCloseDrawer}
      />

      <div style={{ padding: 0, backgroundColor: 'var(--background)', minHeight: 'calc(100vh - 140px)' }}>
        <Row>
          <Col span={24}>
            {activeTab === 'war-room' ? (
              <LiveJourneysWarRoom />
            ) : activeTab === 'cockpit' ? (
              <CockpitDashboard />
            ) : activeTab === 'exceptions' ? (
              <ExceptionCommandConsole />
            ) : activeTab === 'network' ? (
              <NetworkDashboard />
            ) : activeTab === 'agents' || activeTab.startsWith('agents-') ? (
              <AgentsDashboard activeTab={activeTab} onTabChange={handleTabChange} />
            ) : activeTab === 'journeys-at-risk' ? (
              <JourneyRiskDashboard globalFilters={globalFilters} />
            ) : activeTab === 'orders' && viewMode === 'table' ? (
              <OrdersTableView
                selectedFilters={selectedFilters}
                selectedOutboundOption={selectedOutboundOption}
                globalFilters={globalFilters}
                onOpenDetails={handleOpenOrderDetails}
              />
            ) : activeTab === 'journeys' ? (
              <JourneysMapView globalFilters={globalFilters} />
            ) : (
              <NewLifecycleBoard
                tabData={tabData}
                globalFilters={globalFilters}
                isLoading={isLoading}
                error={error}
                onRetry={handleRefresh}
              />
            )}
          </Col>
        </Row>
      </div>

    </>
  )
}
