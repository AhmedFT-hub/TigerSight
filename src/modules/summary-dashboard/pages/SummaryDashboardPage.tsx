import { useState, useCallback, useMemo, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Typography, Row, Col, Spacer, Card, Loader } from 'ft-design-system'
import type { TabId, GlobalFilters } from '../types/metrics'
import AppHeader from '../components/AppHeader'
import PageHeader from '../components/TitleBar'
import { ChromeModeProvider } from '../components/shared/chromeMode'
import type { ViewMode, PriorityFilter, PrioritySelection } from '../components/TabControls'
import NewLifecycleBoard from '../components/NewLifecycleBoard'
import OrdersTableView from '../components/OrdersTableView'
import OrdersContainer, { OrdersQuickFilters, useOrdersQuickFilters } from '../containers/OrdersContainer'
import FilterPane from '../components/FilterPane'
import OrderDetailsDrawer from '../components/OrderDetailsDrawer'
import JourneyRiskDashboard from '../components/JourneyRiskDashboard'
import JourneysMapView from '../components/JourneysMapView'
import LiveJourneysWarRoom from '../components/WarRoom/LiveJourneysWarRoom'
import SummaryOverviewDashboard from '../components/SummaryOverviewDashboard'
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
  const PAGE_HEADER_HEIGHT = 48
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

  /** Resolve TabId from path segments: /summarydashboard/{module}/{view} */
  const resolveTabFromPath = useCallback((pathname: string): TabId => {
    const segments = pathname.replace('/summarydashboard', '').split('/').filter(Boolean)
    const module = segments[0] || 'execute'
    const view = segments[1] || ''

    if (module === 'overview') return 'war-room' as TabId
    if (module === 'plan') {
      if (view === 'shipments' && canAccessTab('shipments')) return 'shipments' as TabId
      if (view === 'ptl' && canAccessTab('ptl')) return 'ptl' as TabId
      return (canAccessTab('orders') ? 'orders' : 'orders') as TabId
    }
    if (module === 'audit') return 'audit' as TabId
    if (module === 'agents') return (view ? `agents-${view}` : 'agents') as TabId
    // execute module
    if (view === 'liveview' || view === 'vehicles') return 'exceptions' as TabId
    if (view === 'exceptions') return 'exceptions' as TabId
    if (view === 'network') return 'network' as TabId
    if (view === 'summary') return 'summary' as TabId
    if (view === 'journeys') return 'journeys' as TabId
    if (view === 'journeys-at-risk') return 'journeys-at-risk' as TabId
    if (view === 'cockpit') return 'cockpit' as TabId
    // default
    return 'exceptions' as TabId
  }, [canAccessTab])

  /** Determine the execute sub-view from path (used by ExceptionCommandConsole) */
  const resolveViewFromPath = useCallback((pathname: string): 'vehicles' | 'exceptions' => {
    const segments = pathname.replace('/summarydashboard', '').split('/').filter(Boolean)
    if (segments[0] === 'execute' && segments[1] === 'exceptions') return 'exceptions'
    return 'vehicles'
  }, [])

  const tabs = useMemo(() => {
    return ALL_TABS.filter((tab) => canAccessTab(tab.id))
  }, [canAccessTab])

  // Pulse secondary tabs: Orders, FTL (shipments), PTL (shown when Pulse is active)
  const pulseSecondaryTabs = useMemo(() => {
    return tabs.filter((tab) => tab.id === 'orders' || tab.id === 'shipments' || tab.id === 'ptl')
  }, [tabs])

  const defaultTab = tabs[0]?.id || 'journeys'
  const defaultPulseTab = pulseSecondaryTabs[0]?.id || 'orders'

  const initialTab = useMemo(() => {
    return resolveTabFromPath(location.pathname)
  }, [location.pathname, resolveTabFromPath])

  const [activeTab, setActiveTab] = useState<TabId>(initialTab)

  // Update active tab when URL path changes
  useEffect(() => {
    if (location.pathname.startsWith('/summarydashboard')) {
      const segments = location.pathname.replace('/summarydashboard', '').split('/').filter(Boolean)
      if (segments.length === 0) {
        // Bare /summarydashboard → redirect to default
        navigate('/summarydashboard/execute/liveview', { replace: true })
        return
      }
      setActiveTab(resolveTabFromPath(location.pathname))
    }
  }, [location.pathname, resolveTabFromPath, navigate])
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    // Default to 'grid' for orders, 'grid' for journeys
    return 'grid'
  })
  const [priorityFilter, setPriorityFilter] = useState<PrioritySelection>([])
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

  // Orders quick filters — must be after globalFilters declaration
  const ordersQF = useOrdersQuickFilters(globalFilters)
  const selectedFilters = ordersQF.selectedFilters
  const selectedOutboundOption = ordersQF.selectedOutboundOption

  const dataTab = activeTab === 'summary' ? 'exceptions' : activeTab
  const { tabData, isLoading, error, refetch } = useMetricsData(dataTab, globalFilters)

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

  /** Map a TabId to its path-based URL */
  const tabToPath = useCallback((tabId: TabId): string => {
    switch (tabId) {
      case 'war-room': return '/summarydashboard/overview'
      case 'summary': return '/summarydashboard/execute/summary'
      case 'cockpit': return '/summarydashboard/execute/cockpit'
      case 'exceptions': return '/summarydashboard/execute/liveview'
      case 'network': return '/summarydashboard/execute/network'
      case 'journeys': return '/summarydashboard/execute/journeys'
      case 'journeys-at-risk': return '/summarydashboard/execute/journeys-at-risk'
      case 'orders': return '/summarydashboard/plan/orders'
      case 'shipments': return '/summarydashboard/plan/shipments'
      case 'ptl': return '/summarydashboard/plan/ptl'
      case 'audit': return '/summarydashboard/audit'
      default:
        if (tabId === 'agents' || tabId.startsWith('agents-')) {
          const suffix = tabId === 'agents' ? '' : `/${tabId.replace('agents-', '')}`
          return `/summarydashboard/agents${suffix}`
        }
        return '/summarydashboard/execute/liveview'
    }
  }, [])

  const handleTabChange = useCallback((tabId: TabId) => {
    setActiveTab(tabId)
    setGlobalFilters((prev) => ({
      ...prev,
      priority: tabId === 'shipments' && priorityFilter.length > 0 ? priorityFilter : undefined,
      shipmentTripType: tabId === 'shipments' ? prev.shipmentTripType : undefined
    }))

    navigate(tabToPath(tabId), { replace: true })
  }, [priorityFilter, navigate, tabToPath])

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

  const handleQuickFilterClick = ordersQF.handleQuickFilterClick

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

  // Determine layout mode (war-room scrolls like Figma; map tabs fill viewport with hidden overflow)
  const isWarRoomView = activeTab === 'war-room'
  const isMapView = ['exceptions', 'war-room', 'cockpit', 'network', 'journeys', 'journeys-at-risk'].includes(activeTab)
  const isAgentsView = activeTab === 'agents' || activeTab.startsWith('agents-')

  if (availableTabs.length === 0) {
    return (
      <ChromeModeProvider>
        <div style={{ height: '100vh', overflow: 'auto' }}>
          <AppHeader />
          <PageHeader />
          <div>
            <Row justify="center" align="middle" style={{ minHeight: '60vh' }}>
              <Col span={12}>
                <Card style={{ textAlign: 'center' }}>
                  <Typography variant="title-secondary">Access Restricted</Typography>
                  <Spacer size="x2" />
                  <Typography variant="body-primary-regular">You don't have permission to view the Summary Dashboard.</Typography>
                  <Typography variant="body-primary-regular">Please contact your administrator for access.</Typography>
                </Card>
              </Col>
            </Row>
          </div>
        </div>
      </ChromeModeProvider>
    )
  }

  return (
    <ChromeModeProvider>
      <div style={{ height: '100vh', overflowY: 'auto', overflowX: 'hidden' }}>
        <AppHeader />

        <PageHeader />

        {/* Overlays (rendered via portals, always available) */}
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

        <div style={{
          backgroundColor: 'var(--bg-primary)',
          height: isMapView ? `calc(100vh - ${PAGE_HEADER_HEIGHT}px)` : 'auto',
          minHeight: isMapView ? `calc(100vh - ${PAGE_HEADER_HEIGHT}px)` : `calc(100vh - ${PAGE_HEADER_HEIGHT}px)`,
          overflow: isWarRoomView ? 'auto' : isMapView ? 'hidden' : 'visible',
        }}>
          {activeTab === 'war-room' ? (
            <LiveJourneysWarRoom />
          ) : activeTab === 'summary' ? (
            <SummaryOverviewDashboard onOpenFilter={handleFilterClick} />
          ) : activeTab === 'cockpit' ? (
            <CockpitDashboard />
          ) : activeTab === 'exceptions' ? (
            <ExceptionCommandConsole />
          ) : activeTab === 'network' ? (
            <NetworkDashboard />
          ) : isAgentsView ? (
            <AgentsDashboard activeTab={activeTab} onTabChange={handleTabChange} />
          ) : activeTab === 'journeys-at-risk' ? (
            <JourneyRiskDashboard globalFilters={globalFilters} />
          ) : activeTab === 'orders' ? (
            <OrdersContainer
              tabData={tabData}
              globalFilters={globalFilters}
              isLoading={isLoading}
              error={error}
              onRetry={handleRefresh}
              viewMode={viewMode}
              selectedFilters={selectedFilters}
              selectedOutboundOption={selectedOutboundOption}
              quickFilterCounts={ordersQF.quickFilterCounts}
              onQuickFilterClick={ordersQF.handleQuickFilterClick}
              onViewModeChange={setViewMode}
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
        </div>
      </div>
    </ChromeModeProvider>
  )
}
