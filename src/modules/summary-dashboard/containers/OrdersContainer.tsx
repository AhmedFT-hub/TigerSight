import { useState, useCallback, useMemo } from 'react'
import { QuickFilters, QuickFilter, FilterOption, Icon, SegmentedTabs, SegmentedTabItem } from 'ft-design-system'
import type { TabData, GlobalFilters } from '../types/metrics'
import { useOrdersTableData } from '../hooks/useOrdersTableData'
import OrderDetailsDrawer from '../components/OrderDetailsDrawer'
import OrdersTableView from '../components/OrdersTableView'
import NewLifecycleBoard from '../components/NewLifecycleBoard'

type ViewMode = 'grid' | 'table' | 'map'
type QuickFilterId = 'inbound' | 'outbound' | 'ftl' | 'ptl' | 'delivery-delayed'

interface OrdersContainerProps {
  tabData: TabData | null
  globalFilters: GlobalFilters
  isLoading: boolean
  error: string | null
  onRetry: () => void
  viewMode: ViewMode
  selectedFilters: Set<QuickFilterId>
  selectedOutboundOption: string | null
  quickFilterCounts?: { inbound: number; outbound: number; ftl: number; ptl: number; deliveryDelayed: number }
  onQuickFilterClick?: (filterId: string, optionId?: string) => void
  onViewModeChange?: (mode: ViewMode) => void
}

export interface OrdersQuickFiltersProps {
  selectedFilters: Set<'inbound' | 'outbound' | 'ftl' | 'ptl' | 'delivery-delayed'>
  selectedOutboundOption: string | null
  quickFilterCounts: {
    inbound: number
    outbound: number
    ftl: number
    ptl: number
    deliveryDelayed: number
  }
  onFilterClick: (filterId: string, optionId?: string) => void
}

export function OrdersQuickFilters({
  selectedFilters,
  selectedOutboundOption,
  quickFilterCounts,
  onFilterClick
}: OrdersQuickFiltersProps) {
  return (
    <QuickFilters onFilterClick={onFilterClick}>
      <QuickFilter
        id="inbound"
        label="Inbound"
        count={quickFilterCounts.inbound}
        selected={selectedFilters.has('inbound')}
      />
      <QuickFilter
        id="outbound"
        label="Outbound"
        count={quickFilterCounts.outbound}
        selected={selectedFilters.has('outbound')}
        selectedOption={selectedOutboundOption || undefined}
      >
        <FilterOption
          id="ftl"
          label="FTL"
          count={quickFilterCounts.ftl}
        />
        <FilterOption
          id="ptl"
          label="PTL"
          count={quickFilterCounts.ptl}
        />
      </QuickFilter>
      <QuickFilter
        id="delivery-delayed"
        label="Delivery delayed"
        count={quickFilterCounts.deliveryDelayed}
        type="warning"
        selected={selectedFilters.has('delivery-delayed')}
      />
    </QuickFilters>
  )
}

export default function OrdersContainer({
  tabData,
  globalFilters,
  isLoading,
  error,
  onRetry,
  viewMode,
  selectedFilters,
  selectedOutboundOption,
  quickFilterCounts,
  onQuickFilterClick,
  onViewModeChange,
}: OrdersContainerProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  const handleOpenOrderDetails = useCallback((orderId: string) => {
    setSelectedOrderId(orderId)
    setIsDrawerOpen(true)
  }, [])

  const handleCloseDrawer = useCallback(() => {
    setIsDrawerOpen(false)
    setSelectedOrderId(null)
  }, [])

  return (
    <>
      <OrderDetailsDrawer
        open={isDrawerOpen}
        orderId={selectedOrderId}
        onClose={handleCloseDrawer}
      />

      {/* Quick filters + view toggle bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'var(--spacing-x2) var(--spacing-x4)', borderBottom: '1px solid var(--border-primary)', flexShrink: 0 }}>
        {quickFilterCounts && onQuickFilterClick ? (
          <OrdersQuickFilters
            selectedFilters={selectedFilters}
            selectedOutboundOption={selectedOutboundOption}
            quickFilterCounts={quickFilterCounts}
            onFilterClick={onQuickFilterClick}
          />
        ) : <div />}
        {onViewModeChange && (
          <SegmentedTabs
            value={viewMode}
            onChange={(v) => onViewModeChange(v as ViewMode)}
            variant="icon-only"
            style={{
              backgroundColor: 'var(--bg-secondary)',
              padding: 'var(--spacing-x1) var(--spacing-x2)',
              borderRadius: 'var(--radius-lg)',
              gap: 'var(--spacing-x1)',
              height: 'var(--component-height-lg)',
              width: 'fit-content',
              display: 'flex', alignItems: 'center',
            }}
          >
            <SegmentedTabItem value="grid" icon={<Icon name="data-stack" size={16} />} variant="icon-only" style={{ width: 'fit-content', paddingLeft: '8px', paddingRight: '8px' }} />
            <SegmentedTabItem value="table" icon={<Icon name="menu" size={16} />} variant="icon-only" style={{ width: 'fit-content', paddingLeft: '8px', paddingRight: '8px' }} />
          </SegmentedTabs>
        )}
      </div>

      {viewMode === 'table' ? (
        <OrdersTableView
          selectedFilters={selectedFilters}
          selectedOutboundOption={selectedOutboundOption}
          globalFilters={globalFilters}
          onOpenDetails={handleOpenOrderDetails}
        />
      ) : (
        <NewLifecycleBoard
          tabData={tabData}
          globalFilters={globalFilters}
          isLoading={isLoading}
          error={error}
          onRetry={onRetry}
        />
      )}
    </>
  )
}

// Export hook for parent to access quick filter state for rendering controls
export function useOrdersQuickFilters(globalFilters: GlobalFilters) {
  const [selectedFilters, setSelectedFilters] = useState<Set<'inbound' | 'outbound' | 'ftl' | 'ptl' | 'delivery-delayed'>>(new Set())
  const [selectedOutboundOption, setSelectedOutboundOption] = useState<string | null>(null)

  const { summary: ordersSummary } = useOrdersTableData({
    selectedFilters: new Set(),
    selectedOutboundOption: null,
    globalFilters,
    page: 1,
    pageSize: 1,
  })

  const quickFilterCounts = useMemo(() => {
    if (!ordersSummary) {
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
  }, [ordersSummary])

  const handleQuickFilterClick = useCallback((filterId: string, optionId?: string) => {
    if (filterId === 'outbound' && optionId) {
      const newOption = selectedOutboundOption === optionId ? null : optionId
      setSelectedOutboundOption(newOption)

      setSelectedFilters(prev => {
        const newSet = new Set(prev)
        if (newOption) {
          newSet.delete('inbound')
          newSet.add('outbound')
        } else {
          newSet.delete('outbound')
        }
        return newSet
      })
    } else {
      const typedFilterId = filterId as 'inbound' | 'outbound' | 'ftl' | 'ptl' | 'delivery-delayed'
      setSelectedFilters(prev => {
        const newSet = new Set(prev)
        const isCurrentlySelected = newSet.has(typedFilterId)

        if (isCurrentlySelected) {
          newSet.delete(typedFilterId)
          if (typedFilterId === 'outbound') {
            setSelectedOutboundOption(null)
          }
        } else {
          if (typedFilterId === 'inbound') {
            newSet.delete('outbound')
            setSelectedOutboundOption(null)
          } else if (typedFilterId === 'outbound') {
            newSet.delete('inbound')
          }
          newSet.add(typedFilterId)
        }
        return newSet
      })
    }
  }, [selectedOutboundOption])

  return {
    selectedFilters,
    selectedOutboundOption,
    quickFilterCounts,
    handleQuickFilterClick
  }
}
