import { useMemo } from 'react'
import { Chart as ChartJS, ArcElement, Tooltip as ChartTooltip } from 'chart.js'
import { Doughnut } from 'react-chartjs-2'
import { useChromeMode } from '../../shared/chromeMode'
import { getChromeInsetClass, getChromeInsetStyle } from '../../shared/chromeSurface'

ChartJS.register(ArcElement, ChartTooltip)

export interface DoughnutItem {
  key: string
  label: string
  count: number
  color: string
}

/**
 * DoughnutLegendChart — Bordered container with doughnut chart (left) + vertical clickable legend (right).
 * Used for both vehicle status (live view) and exception types (exceptions view).
 */
export default function DoughnutLegendChart({ items, selectedKey, onItemClick }: {
  items: DoughnutItem[]
  selectedKey?: string | null
  onItemClick?: (key: string | null) => void
}) {
  const { chromeMode } = useChromeMode()
  const doughnutData = useMemo(() => ({
    labels: items.map(i => i.label),
    datasets: [{
      data: items.map(i => i.count),
      backgroundColor: items.map(i => i.color),
      borderWidth: 0,
      hoverOffset: 4,
    }],
  }), [items])

  const doughnutOpts = useMemo(() => ({
    cutout: '65%',
    plugins: { tooltip: { enabled: true }, legend: { display: false } },
    responsive: true,
    maintainAspectRatio: false,
  }), [])

  return (
    <div
      className={getChromeInsetClass(chromeMode)}
      style={{
      ...getChromeInsetStyle(chromeMode),
      background: 'unset',
      borderRadius: 'var(--radius-md)',
      padding: 'var(--spacing-x3)',
      display: 'flex',
      flexWrap: 'wrap',
      gap: 'var(--spacing-x3)',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    }}
    >
      {/* Doughnut — responsive: shrinks in narrow panels, wraps before legend */}
      <div style={{
        width: 'min(160px, 100%)',
        aspectRatio: '1',
        flexShrink: 0,
        minWidth: 0,
      }}>
        <Doughnut data={doughnutData} options={doughnutOpts} />
      </div>

      {/* Vertical legend — takes full width when wrapped */}
      <div style={{ flex: '1 1 10rem', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)', minWidth: 0 }}>
        {items.map(item => {
          const isActive = selectedKey === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onItemClick?.(isActive ? null : item.key)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--spacing-x2)',
                padding: 'var(--spacing-x2) var(--spacing-x3)',
                borderRadius: 'var(--radius-sm)',
                border: `1px solid ${isActive ? item.color : 'var(--border-secondary)'}`,
                background: isActive ? 'color-mix(in srgb, var(--bg-secondary) 76%, transparent)' : 'transparent',
                cursor: onItemClick ? 'pointer' : 'default',
                textAlign: 'left',
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: item.color, flexShrink: 0 }} />
              <span style={{
                fontSize: 'var(--font-size-md-rem)',
                fontWeight: 600,
                color: 'var(--secondary)',
                fontVariantNumeric: 'tabular-nums',
              }}>
                {String(item.count).padStart(2, '0')}
              </span>
              <span style={{
                fontSize: 'var(--font-size-sm-rem)',
                fontWeight: 500,
                color: 'var(--tertiary)',
              }}>
                {item.label}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
