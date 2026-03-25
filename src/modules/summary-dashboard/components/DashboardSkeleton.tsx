import { Card, Skeleton, SkeletonText } from 'ft-design-system'

export default function DashboardSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x6)', padding: 'var(--spacing-x6)' }}>
      {/* Quick KPI Row Skeleton */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: 'var(--spacing-x4)'
      }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} style={{
            display: 'flex',
            flexDirection: 'column',
            padding: 'var(--spacing-x4)',
            minHeight: '80px'
          }}>
            <Skeleton>
              <Skeleton variant="text" width="60%" height={12} />
              <Skeleton variant="text" width="40%" height={28} style={{ marginTop: 'var(--spacing-x2)' }} />
            </Skeleton>
          </Card>
        ))}
      </div>

      {/* Lifecycle Columns Skeleton */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
        gap: 'var(--spacing-x5)'
      }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} style={{ minHeight: '96px', overflow: 'hidden' }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: 'var(--spacing-x4)',
              backgroundColor: 'var(--bg-secondary)',
              borderBottom: '1px solid var(--border-primary)'
            }}>
              <Skeleton variant="text" width="50%" height={16} />
              <Skeleton variant="rectangular" width={40} height={24} style={{ borderRadius: '100px' }} />
            </div>
            <div style={{ padding: 'var(--spacing-x2)' }}>
              <Skeleton>
                <SkeletonText lines={3} />
              </Skeleton>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
