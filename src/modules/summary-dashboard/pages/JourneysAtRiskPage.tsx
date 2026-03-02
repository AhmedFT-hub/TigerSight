import { useState, useCallback } from 'react'
import { Typography, Row, Col, Card } from 'ft-design-system'
import type { GlobalFilters } from '../types/metrics'
import JourneyRiskDashboard from '../components/JourneyRiskDashboard'
import { usePermissions } from '../hooks/usePermissions'

const getDefaultDateRange = () => {
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 30)
  return { start, end }
}

export default function JourneysAtRiskPage() {
  const { availableTabs } = usePermissions()

  const [globalFilters, setGlobalFilters] = useState<GlobalFilters>({
    locationId: undefined,
    locationName: 'All Locations',
    transporterId: undefined,
    transporterName: 'All Transporters',
    consigneeId: undefined,
    consigneeName: 'All Consignees',
    dateRange: getDefaultDateRange(),
  })

  if (availableTabs.length === 0) {
    return (
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        minHeight: '100vh',
        backgroundColor: '#000000'
      }}>
        <Card style={{ textAlign: 'center', padding: '40px' }}>
          <Typography variant="title-secondary">Access Restricted</Typography>
          <Typography variant="body-primary-regular">You don't have permission to view this page.</Typography>
          <Typography variant="body-primary-regular">Please contact your administrator for access.</Typography>
        </Card>
      </div>
    )
  }

  return <JourneyRiskDashboard globalFilters={globalFilters} />
}
