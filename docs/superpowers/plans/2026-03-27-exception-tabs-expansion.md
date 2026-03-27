# Exception Tabs Expansion — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add "Delayed", "Going to be delayed", and "Detained" pill tabs to the Exceptions left panel, each filtering vehicles by distinct operational rules.

**Architecture:** Extend the existing `ExceptionDelayMode` type with a `'detained'` variant. The detained filter uses `journeyStatus === 'AT_DESTINATION'` combined with detention-category alerts. All three tabs reuse the same panel layout (count + delay buckets + doughnut + dimension bars). The filter pipeline in `ExceptionCommandConsole` and `delayMode.ts` is extended to handle the new mode.

**Tech Stack:** React 18, TypeScript, ft-design-system, Chart.js (existing stack)

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `src/modules/summary-dashboard/components/ExceptionConsole/delayMode.ts` | Modify | Add `'detained'` to `ExceptionDelayMode`, add filter function, update labels |
| `src/modules/summary-dashboard/components/ExceptionConsole/ExceptionSummaryPanel.tsx` | Modify | Render 3 pill tabs instead of 2, pass detained-filtered data |
| `src/modules/summary-dashboard/components/ExceptionConsole/ExceptionCommandConsole.tsx` | Modify | Wire detained mode into vehicle filtering pipeline |
| `src/modules/summary-dashboard/components/ExceptionConsole/ExceptionNetworkMap.tsx` | Modify | Handle detained mode in map vehicle filtering |

---

### Task 1: Extend `ExceptionDelayMode` type and filter logic

**Files:**
- Modify: `src/modules/summary-dashboard/components/ExceptionConsole/delayMode.ts`

- [ ] **Step 1: Add `'detained'` to the `ExceptionDelayMode` union type**

```typescript
export type ExceptionDelayMode = 'delayed' | 'going_to_be_delayed' | 'detained'
```

- [ ] **Step 2: Add the detained label to `EXCEPTION_DELAY_MODE_LABELS`**

```typescript
export const EXCEPTION_DELAY_MODE_LABELS: Record<ExceptionDelayMode, string> = {
  delayed: 'Delayed',
  going_to_be_delayed: 'Going to be delayed',
  detained: 'Detained',
}
```

- [ ] **Step 3: Add `isDetainedJourney` filter function**

Add this after the `isGoingToBeDelayedJourney` function:

```typescript
export function isDetainedJourney(vehicle: LiveVehicleLocation): boolean {
  const atDestination = (vehicle.journeyStatus || '').toUpperCase() === 'AT_DESTINATION'
  const hasDetentionAlert = hasAlert(vehicle, 'sta_breach') || vehicleMatchesExceptionCategory(vehicle, 'detention')
  return atDestination && hasDetentionAlert
}
```

- [ ] **Step 4: Update `vehicleMatchesDelayMode` to handle detained**

Replace the existing function:

```typescript
export function vehicleMatchesDelayMode(vehicle: LiveVehicleLocation, mode: ExceptionDelayMode): boolean {
  if (mode === 'detained') return isDetainedJourney(vehicle)
  if (mode === 'delayed') return isDelayedJourney(vehicle) && !isDetainedJourney(vehicle)
  return isGoingToBeDelayedJourney(vehicle)
}
```

Key logic: `delayed` now **excludes** detained vehicles (they've reached destination — different operational context).

- [ ] **Step 5: Commit**

```bash
git add src/modules/summary-dashboard/components/ExceptionConsole/delayMode.ts
git commit -m "feat: add detained mode to ExceptionDelayMode type and filter logic"
```

---

### Task 2: Update ExceptionSummaryPanel to render 3 pill tabs

**Files:**
- Modify: `src/modules/summary-dashboard/components/ExceptionConsole/ExceptionSummaryPanel.tsx`

- [ ] **Step 1: Update the pill tab rendering from 2 modes to 3**

Find the section at ~line 964 that maps over `['delayed', 'going_to_be_delayed']` and change it to include `'detained'`:

```typescript
          <div style={{ display: 'flex', gap: 'var(--spacing-x2)', flexShrink: 0, flexWrap: 'wrap' }}>
            {(['delayed', 'going_to_be_delayed', 'detained'] as const).map((mode) => {
              const isActive = activeDelayMode === mode
              return (
                <button
                  key={mode}
                  className={isActive ? getChromeInsetClass(chromeMode) : undefined}
                  type="button"
                  onClick={() => onDelayModeChange(mode)}
                  style={{
                    padding: 'var(--spacing-x2) var(--spacing-x4)',
                    borderRadius: '999px',
                    border: `1px solid ${isActive ? FIGMA.borderPrimary : FIGMA.borderSecondary}`,
                    ...(isActive ? getChromeInsetStyle(chromeMode) : { background: 'transparent' }),
                    color: FIGMA.primary,
                    fontSize: 'var(--font-size-sm-rem)',
                    fontWeight: isActive ? 600 : 500,
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                >
                  {EXCEPTION_DELAY_MODE_LABELS[mode]}
                </button>
              )
            })}
          </div>
```

The only changes from the existing code:
1. Array goes from `['delayed', 'going_to_be_delayed']` to `['delayed', 'going_to_be_delayed', 'detained']`
2. Added `flexWrap: 'wrap'` to the container so pills wrap on narrow panels

- [ ] **Step 2: Commit**

```bash
git add src/modules/summary-dashboard/components/ExceptionConsole/ExceptionSummaryPanel.tsx
git commit -m "feat: render detained pill tab in exceptions panel"
```

---

### Task 3: Wire detained mode into ExceptionCommandConsole data pipeline

**Files:**
- Modify: `src/modules/summary-dashboard/components/ExceptionConsole/ExceptionCommandConsole.tsx`

The existing data pipeline already works generically through `filterVehiclesForDelayMode(vehicles, activeDelayMode)`. Since Task 1 extended `vehicleMatchesDelayMode` to handle `'detained'`, the filtering automatically works. However, we need to verify the category summary build also handles detained properly.

- [ ] **Step 1: Verify category summary handles detained mode**

In `ExceptionCommandConsole.tsx`, find the `useEffect` that builds category summary (~line 740-750):

```typescript
  useEffect(() => {
    const sourceVehicles = activeStatusTab === 'Last Mile' ? lastMileVehicles : liveVehicles
    const modeVehicles = filterVehiclesForDelayMode(sourceVehicles, activeDelayMode)
    setCategorySummary(buildCategorySummaryForVehicles(modeVehicles, activeDelayMode))
    ...
  }, [activeStatusTab, lastMileVehicles, liveVehicles, activeDelayMode, delayBucketConfig])
```

This already passes `activeDelayMode` to `filterVehiclesForDelayMode` — which now handles `'detained'` from Task 1. No change needed here.

- [ ] **Step 2: Verify map filtering uses the same mode**

In `ExceptionCommandConsole.tsx`, find `exceptionModeVehicles` memo (~line 770):

```typescript
  const exceptionModeVehicles = useMemo(() => {
    return filterVehiclesForDelayMode(statusFilteredVehicles, activeDelayMode)
  }, [statusFilteredVehicles, activeDelayMode])
```

This also automatically picks up the detained filter. No change needed.

- [ ] **Step 3: Ensure `handleDelayModeChange` clears category filter on mode switch**

Find `handleDelayModeChange` (~line 840) and verify it resets filters:

```typescript
  const handleDelayModeChange = useCallback((mode: ExceptionDelayMode) => {
    setActiveDelayMode(mode)
    setActiveCategoryFilter(null)
    setActiveDelayBucket(null)
  }, [])
```

If `setActiveCategoryFilter(null)` and `setActiveDelayBucket(null)` are not already there, add them. This ensures switching to "Detained" clears any leftover category/bucket filter from the previous mode.

- [ ] **Step 4: Commit**

```bash
git add src/modules/summary-dashboard/components/ExceptionConsole/ExceptionCommandConsole.tsx
git commit -m "feat: wire detained mode into exception console data pipeline"
```

---

### Task 4: Handle detained mode in map rendering

**Files:**
- Modify: `src/modules/summary-dashboard/components/ExceptionConsole/ExceptionNetworkMap.tsx`

- [ ] **Step 1: Verify map layer filtering uses `vehicleMatchesDelayMode`**

Search for where vehicles are filtered for the map layers. The map receives filtered vehicles from `ExceptionCommandConsole` via props — it doesn't re-filter by delay mode internally. The `exceptionModeVehicles` memo (verified in Task 3) is what feeds the map.

Check the map component's props to confirm:

```typescript
// In ExceptionCommandConsole's render, the map receives:
<ExceptionNetworkMap
  vehicles={exceptionModeVehicles}  // already filtered by delay mode
  ...
/>
```

If vehicles are passed pre-filtered, no map changes are needed. If the map does its own delay-mode filtering, update it to use the extended `vehicleMatchesDelayMode`.

- [ ] **Step 2: Verify heatmap/cluster coloring for detained vehicles**

Detained vehicles are at destination, so they cluster differently than in-transit delayed vehicles. The existing heatmap uses vehicle coordinates which will naturally reflect destination locations for detained vehicles. No color change is needed — the same exception severity colors apply.

- [ ] **Step 3: Commit (if any changes were needed)**

```bash
git add src/modules/summary-dashboard/components/ExceptionConsole/ExceptionNetworkMap.tsx
git commit -m "feat: verify map rendering handles detained mode correctly"
```

---

### Task 5: End-to-end verification

- [ ] **Step 1: Run TypeScript check**

```bash
cd /Users/user/Documents/TigerSight && npx tsc --noEmit 2>&1 | grep -E "delayMode|ExceptionSummary|ExceptionCommand|ExceptionNetwork" | head -20
```

Expected: No new errors (only pre-existing ones unrelated to our changes).

- [ ] **Step 2: Manual verification checklist**

1. Navigate to `/v10/agentic/control-tower/summarydashboard/execute/liveview`
2. Open the Exceptions dropdown (click "Exceptions" or "Live view" in left panel)
3. Verify three pill tabs appear: **Delayed** | **Going to be delayed** | **Detained**
4. Click **Delayed** — shows count of STA-breached journeys (excluding destination-detained)
5. Click **Going to be delayed** — shows count of transit_delay journeys not yet breached
6. Click **Detained** — shows count of AT_DESTINATION journeys with detention alerts
7. Verify doughnut chart updates per tab
8. Verify delay bucket counts update per tab
9. Verify dimension bars (Branches/Transporters/Routes) update per tab
10. Verify map markers filter to match selected tab

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "feat: add Delayed/Going to be delayed/Detained exception tabs"
```

---

## Data Availability Notes

| Tab | Filter Rule | Data Source | Status |
|---|---|---|---|
| Delayed | `slaStatus === 'DELAYED'` OR `sta_breach` alert, AND NOT at destination | live-lite API `sla` + `alerts[]` | Fully available |
| Going to be delayed | `transit_delay` alert AND NOT delayed | live-lite API `alerts[]` | Fully available |
| Detained | `journeyStatus === 'AT_DESTINATION'` AND (`sta_breach` alert OR detention category) | live-lite API `status` + `alerts[]` | Fully available |

All three tabs work with data already returned by the live-lite API. No backend changes required.
