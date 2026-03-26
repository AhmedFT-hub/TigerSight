/**
 * MetricCard — Large count number + label card.
 * Used for "Active journeys" (live view) and "Delayed journeys" (exceptions).
 */
export default function MetricCard({ count, label }: {
  count: number | string
  label: string
}) {
  return (
    <div style={{
      background: 'var(--bg-secondary)',
      padding: 'var(--spacing-x3)',
      borderRadius: 'var(--radius-sm)',
      flexShrink: 0,
    }}>
      <div style={{
        fontSize: 'var(--font-size-4xl-rem)',
        fontWeight: 500,
        color: 'var(--primary)',
        lineHeight: 1.4,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {count}
      </div>
      <div style={{
        fontSize: 'var(--font-size-sm-rem)',
        fontWeight: 500,
        color: 'var(--tertiary)',
      }}>
        {label}
      </div>
    </div>
  )
}
