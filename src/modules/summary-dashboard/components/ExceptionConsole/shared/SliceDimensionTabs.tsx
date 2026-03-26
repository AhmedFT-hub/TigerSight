/**
 * SliceDimensionTabs — Horizontal scrollable tab bar for slice dimensions.
 * Used for Branches / Transporters / Routes / Consignees tabs in both live view and exceptions.
 */
export default function SliceDimensionTabs({ tabs, activeTab, onTabChange }: {
  tabs: readonly string[]
  activeTab: string
  onTabChange: (tab: string) => void
}) {
  return (
    <div style={{
      display: 'flex',
      gap: 'var(--spacing-x1)',
      flexWrap: 'nowrap',
      flexShrink: 0,
      overflowX: 'auto',
      overflowY: 'hidden',
      WebkitOverflowScrolling: 'touch',
      scrollbarWidth: 'thin' as any,
    }}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab
        return (
          <button
            key={tab}
            type="button"
            onClick={() => onTabChange(tab)}
            style={{
              padding: 'var(--spacing-x1) var(--spacing-x3)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--tertiary)',
              background: isActive ? 'var(--border-secondary)' : 'transparent',
              color: 'var(--primary)',
              fontSize: 'var(--font-size-sm-rem)',
              fontWeight: isActive ? 600 : 400,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {tab}
          </button>
        )
      })}
    </div>
  )
}
