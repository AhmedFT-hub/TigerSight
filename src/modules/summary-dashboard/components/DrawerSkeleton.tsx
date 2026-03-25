import { Card, Skeleton, SkeletonText } from 'ft-design-system'

interface DrawerSkeletonProps {
  variant?: 'details' | 'timeline' | 'comments'
}

export default function DrawerSkeleton({ variant = 'details' }: DrawerSkeletonProps) {
  if (variant === 'details') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x5)', padding: 'var(--spacing-x5)' }}>
        <Card style={{ padding: 'var(--spacing-x5)' }}>
          <Skeleton>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--spacing-x4)' }}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)' }}>
                  <Skeleton variant="text" width={100} height={14} />
                  <Skeleton variant="text" width={150} height={18} />
                </div>
              ))}
            </div>
          </Skeleton>
        </Card>

        <Card style={{ padding: 'var(--spacing-x5)' }}>
          <Skeleton>
            <div style={{ display: 'flex', gap: 'var(--spacing-x2)', marginBottom: 'var(--spacing-x4)' }}>
              <Skeleton variant="rectangular" width={80} height={24} style={{ borderRadius: '100px' }} />
              <Skeleton variant="rectangular" width={80} height={24} style={{ borderRadius: '100px' }} />
            </div>
            <SkeletonText lines={3} />
          </Skeleton>
        </Card>

        <Card style={{ padding: 'var(--spacing-x5)' }}>
          <Skeleton>
            <Skeleton variant="text" width={100} height={18} />
            <SkeletonText lines={4} />
          </Skeleton>
        </Card>
      </div>
    )
  }

  if (variant === 'timeline') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x4)', padding: 'var(--spacing-x5)' }}>
        {Array.from({ length: 3 }).map((_, dateIndex) => (
          <div key={dateIndex}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 'var(--spacing-x3)',
              marginBottom: 'var(--spacing-x4)',
            }}>
              <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border-primary)' }} />
              <Skeleton variant="rectangular" width={80} height={24} style={{ borderRadius: '100px' }} />
              <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border-primary)' }} />
            </div>

            <div style={{ display: 'flex', gap: 'var(--spacing-x3)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
                <Skeleton variant="circular" width={12} height={12} />
                <Skeleton variant="rectangular" width={2} height={100} />
              </div>
              <Skeleton>
                <SkeletonText lines={4} />
              </Skeleton>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'comments') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x4)', padding: 'var(--spacing-x5)' }}>
        <Card style={{ padding: 'var(--spacing-x4)' }}>
          <Skeleton>
            <Skeleton variant="rectangular" width="100%" height={80} style={{ borderRadius: 'var(--radius-md)' }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--spacing-x3)' }}>
              <Skeleton variant="rectangular" width={80} height={32} style={{ borderRadius: 'var(--radius-md)' }} />
            </div>
          </Skeleton>
        </Card>

        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i} style={{ padding: 'var(--spacing-x4)' }}>
            <Skeleton>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 'var(--spacing-x3)' }}>
                <Skeleton variant="text" width={120} height={16} />
                <Skeleton variant="text" width={100} height={14} />
              </div>
              <Skeleton variant="rectangular" width="100%" height={60} style={{ borderRadius: 'var(--radius-sm)' }} />
            </Skeleton>
          </Card>
        ))}
      </div>
    )
  }

  return null
}
