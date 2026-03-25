import { Button, Empty, Spacer } from 'ft-design-system'
import type { EmptyImage } from 'ft-design-system'

export type EmptyStateVariant = 'no-data' | 'no-results' | 'api-unavailable'

interface EmptyStateProps {
  variant: EmptyStateVariant
  title?: string
  description?: string
  actionLabel?: string
  onAction?: () => void
}

const variantConfig: Record<EmptyStateVariant, { image: EmptyImage; defaultTitle: string; defaultDescription: string }> = {
  'no-data': {
    image: 'no-data',
    defaultTitle: 'No orders found',
    defaultDescription: 'There are no orders available at this time.',
  },
  'no-results': {
    image: 'simple',
    defaultTitle: 'No matching orders',
    defaultDescription: 'Try adjusting your filters to see more results.',
  },
  'api-unavailable': {
    image: 'error',
    defaultTitle: 'Data unavailable',
    defaultDescription: 'Unable to load orders data. The API endpoint may not be available.',
  },
}

export default function EmptyState({
  variant,
  title: _title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const config = variantConfig[variant]

  return (
    <Empty
      description={description || config.defaultDescription}
      image={config.image}
    >
      {onAction && actionLabel && (
        <>
          <Spacer size="x6" />
          <Button variant="primary" size="md" onClick={onAction}>
            {actionLabel}
          </Button>
        </>
      )}
    </Empty>
  )
}
