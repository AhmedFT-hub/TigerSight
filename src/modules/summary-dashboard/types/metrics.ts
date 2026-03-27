export type TabId = 'orders' | 'journeys' | 'journeys-at-risk' | 'shipments' | 'ptl' | 'invoices' | 'war-room' | 'summary' | 'cockpit' | 'exceptions' | 'network' | 'agents' | 'agents-voice' | 'agents-voice-create' | 'agents-voice-playground' | 'agents-network-optimizer' | 'agents-sentry' | 'agents-diversion-detection'

export type StatusType = 'neutral' | 'warning' | 'critical' | 'positive'

export interface MetricTarget {
  path: string
  defaultFilters: Record<string, string | string[] | boolean>
}

export interface MetricDefinition {
  metricId: string
  tab: TabId
  title: string
  source: string
  requestParams: Record<string, unknown>
  target: MetricTarget
  statusType?: StatusType
  group?: string
  order?: number
}

export interface MetricData {
  metricId: string
  label: string
  count: number
  statusType: StatusType
  target: MetricTarget
  isLoading?: boolean
  error?: string | null
  groupKey?: string
  groupLabel?: string
  groupOrder?: number
}

export interface LifecycleStage {
  id: string
  title: string
  metrics: MetricData[]
  exceptions?: MetricData[]
  status?: MetricData[]
  error?: string
}

export interface TabData {
  id: TabId
  label: string
  quickKPIs: MetricData[]
  lifecycleStages: LifecycleStage[]
}

export interface GlobalFilters {
  locationId?: string
  locationName?: string
  transporterId?: string
  transporterName?: string
  consigneeId?: string
  consigneeName?: string
  dateRange: {
    start: Date
    end: Date
  }
  entityType?: string
  priority?: Array<'high' | 'standard' | 'low'>
  /** Shipments tab: filter by trip type (FTL or PTL) */
  shipmentTripType?: 'ftl' | 'ptl'
}
