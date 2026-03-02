# deck.gl Map Visualization — Implementation Spec

## Context
You are implementing map visualizations for Freight Tiger's logistics platform using **deck.gl**. The platform has two map modules — **Sight** (All Vehicles view) and **Control Tower** (Exception monitoring). Both use a dark basemap (Mapbox dark style) and must follow the FT Design System color tokens strictly.

There are two user types: **Branch User** (sees only their branch data) and **Company User** (sees all branches, with an extra Branch slice dimension).

---

## Constraint #0 — FT Design System Tokens Only
Every color used on the map MUST map to an existing FT DS token. No custom hex values. Here are the only 20 tokens you may use:

```javascript
const FT_DS = {
  // Truck states
  'neutral-700':  [0, 109, 211],    // #006dd3 — normal moving
  'neutral-200':  [179, 217, 255],   // #b3d9ff — normal at stop
  'danger-600':   [209, 26, 26],     // #d11a1a — alert moving / ALL alert icons
  'danger-200':   [255, 204, 204],   // #ffcccc — alert at stop / geofence ring
  'warning-600':  [245, 124, 0],     // #f57c00 — tracking interrupted moving / untracked
  'warning-200':  [255, 204, 153],   // #ffcc99 — tracking interrupted at stop

  // Stops
  'positive-600': [0, 153, 77],      // #00994d — origin/loading pin
  'positive-100': [222, 255, 231],   // #deffe7 — pickup fill
  'warning-700':  [221, 106, 0],     // #dd6a00 — drop pin / return actual route
  'warning-100':  [255, 237, 188],   // #ffedbc — destination fill
  'neutral-500':  [24, 144, 255],    // #1890ff — vehicle change / active filter border
  'primary-100':  [197, 202, 211],   // #c5cad3 — completed stop / completed route

  // Routes
  'neutral-400':  [77, 166, 255],    // #4da6ff — forward planned (dashed)
  'tertiary-300': [225, 226, 228],   // #e1e2e4 — not started (dotted)

  // Alerts
  'danger-100':   [255, 234, 250],   // #ffeafa — alert badge bg

  // Pings (900 shades — darkest per family)
  'neutral-900':  [0, 41, 102],      // #002966 — GPS ping
  'danger-900':   [128, 0, 0],       // #800000 — SIM ping
  'positive-900': [0, 77, 38],       // #004d26 — Driver Phone ping
  'warning-900':  [122, 47, 0],      // #7a2f00 — Portable Tracker ping
  'primary-600':  [73, 85, 106],     // #49556a — FASTag ping

  // UI
  'tertiary-0':   [255, 255, 255],   // #ffffff — filter bg
  'primary-700':  [67, 79, 100],     // #434f64 — non-alert filter text
};
```

---

## Constraint #1-#11 — Design Rules

1. **FT Design System only** — every color must map to an FT DS token above.
2. **One color per alert** — all alerts use `danger-600`. Icon shape differentiates type, not color.
3. **All Vehicle View = trucks only** — no stops, routes, pings, geofences. Only active/open journey vehicles at current GPS location.
4. **Single Journey View = everything** — stops, routes, alerts on route/stops, pings, vehicle.
5. **Stage = icon shape, not color** — truck marker uses stage-specific icons (clock, arrow, factory, truck, unloading, return arrow, checkmark). Color is for performance state.
6. **Performance state drives truck color** — only 3 states in all-vehicle view:
   - Normal (no active alert) = `neutral-700` / `neutral-200`
   - Has alert (any red alert) = `danger-600` / `danger-200`
   - Tracking interrupted / Untracked = `warning-600` / `warning-200`
7. **Green reserved for completed actions only** — never for "on time" trucks.
8. **Saturation encodes movement** — 600/700 shade = moving or active. 100/200 shade = at stop or completed.
9. **No red on routes** — routes encode direction (blue = forward, orange = return) and status (dashed = planned, solid = actual). Delay shown on truck and alert markers only.
10. **Ping colors use 900 shades** — darkest available per family. Only in single journey breadcrumb.
11. **Alert overlay, not replacement** — alerts appear as sub-icons/badges overlaid on stops or routes. They don't replace the stop/route color.

---

## Implementation Tasks

### TASK 1: Color Constants Module

Create `src/map/constants/ftDsColors.ts`:

```typescript
// FT Design System Map Color Tokens
// Source of truth for ALL map colors. Zero custom values.

export const TRUCK_COLORS = {
  NORMAL_MOVING:      [0, 109, 211, 255] as const,   // neutral-700
  NORMAL_AT_STOP:     [179, 217, 255, 255] as const,  // neutral-200
  ALERT_MOVING:       [209, 26, 26, 255] as const,    // danger-600
  ALERT_AT_STOP:      [255, 204, 204, 255] as const,  // danger-200
  UNTRACKED_MOVING:   [245, 124, 0, 255] as const,    // warning-600
  UNTRACKED_AT_STOP:  [255, 204, 153, 255] as const,  // warning-200
} as const;

export const STOP_COLORS = {
  ORIGIN:       [0, 153, 77, 255] as const,     // positive-600
  PICKUP:       [222, 255, 231, 255] as const,   // positive-100
  DROP:         [221, 106, 0, 255] as const,     // warning-700
  DESTINATION:  [255, 237, 188, 255] as const,   // warning-100
  VEH_CHANGE:   [24, 144, 255, 255] as const,    // neutral-500
  COMPLETED:    [197, 202, 211, 255] as const,   // primary-100
} as const;

export const ROUTE_COLORS = {
  FORWARD_PLANNED:  [77, 166, 255, 255] as const,   // neutral-400
  FORWARD_ACTUAL:   [0, 109, 211, 255] as const,    // neutral-700
  RETURN_PLANNED:   [255, 148, 77, 255] as const,   // warning-400
  RETURN_ACTUAL:    [221, 106, 0, 255] as const,    // warning-700
  NOT_STARTED:      [225, 226, 228, 255] as const,  // tertiary-300
  COMPLETED:        [197, 202, 211, 102] as const,  // primary-100 @ 40% opacity
} as const;

export const ALERT_COLORS = {
  ICON:         [209, 26, 26, 255] as const,     // danger-600 — ALL alerts
  BADGE_BG:     [255, 234, 250, 255] as const,   // danger-100
  GEOFENCE:     [255, 204, 204, 255] as const,   // danger-200
} as const;

export const PING_COLORS = {
  GPS:               [0, 41, 102, 255] as const,    // neutral-900
  SIM:               [128, 0, 0, 255] as const,     // danger-900
  DRIVER_PHONE:      [0, 77, 38, 255] as const,     // positive-900
  PORTABLE_TRACKER:  [122, 47, 0, 255] as const,    // warning-900
  FASTAG:            [73, 85, 106, 255] as const,   // primary-600
} as const;

// HeatmapLayer / HexagonLayer colorRange arrays (all from FT DS tokens)
export const HEATMAP_RANGES = {
  VEHICLES: [
    [179, 217, 255],  // neutral-200
    [77, 166, 255],   // neutral-400
    [24, 144, 255],   // neutral-500
    [0, 109, 211],    // neutral-700
  ],
  EXCEPTIONS: [
    [255, 234, 250],  // danger-100
    [255, 204, 204],  // danger-200
    [255, 102, 102],  // danger-400 (interpolated within danger family)
    [209, 26, 26],    // danger-600
  ],
  ORIGIN_DETENTION: [
    [222, 255, 231],  // positive-100 (origin = green)
    [0, 153, 77],     // positive-600
    [255, 204, 204],  // danger-200
    [209, 26, 26],    // danger-600 (severity = red)
  ],
  DEST_DETENTION: [
    [255, 237, 188],  // warning-100 (destination = orange)
    [245, 124, 0],    // warning-600
    [255, 204, 204],  // danger-200
    [209, 26, 26],    // danger-600 (severity = red)
  ],
} as const;

export const ZOOM_THRESHOLD = 7;
```

---

### TASK 2: Truck Color Resolver

Create `src/map/utils/getTruckColor.ts`:

```typescript
import { TRUCK_COLORS } from '../constants/ftDsColors';

interface Journey {
  hasActiveAlert: boolean;
  isTracking: boolean;
  isMoving: boolean;
  // ... other fields
}

export function getTruckColor(journey: Journey): [number, number, number, number] {
  const { hasActiveAlert, isTracking, isMoving } = journey;

  if (!isTracking) {
    // Constraint #6: Untracked/interrupted = warning family
    return isMoving ? [...TRUCK_COLORS.UNTRACKED_MOVING] : [...TRUCK_COLORS.UNTRACKED_AT_STOP];
  }

  if (hasActiveAlert) {
    // Constraint #6: Alert = danger family
    return isMoving ? [...TRUCK_COLORS.ALERT_MOVING] : [...TRUCK_COLORS.ALERT_AT_STOP];
  }

  // Constraint #6 + #7: Normal = neutral (blue), NOT green
  // Constraint #8: 700 = moving (saturated), 200 = at stop (desaturated)
  return isMoving ? [...TRUCK_COLORS.NORMAL_MOVING] : [...TRUCK_COLORS.NORMAL_AT_STOP];
}
```

---

### TASK 3: All Vehicles View — Layer Factory

Create `src/map/layers/allVehiclesLayers.ts`:

This view shows ONLY truck markers (Constraint #3). No stops, routes, pings.

**No Zoom (zoom < 7) — Default (no slice):**
```typescript
import { ScatterplotLayer } from '@deck.gl/layers';
import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import { HEATMAP_RANGES, ZOOM_THRESHOLD } from '../constants/ftDsColors';
import { getTruckColor } from '../utils/getTruckColor';

// ScatterplotLayer for individual truck positions
new ScatterplotLayer({
  id: 'all-vehicles-scatter',
  data: journeys,
  getPosition: d => [d.currentLng, d.currentLat],
  getFillColor: d => getTruckColor(d),
  getRadius: 6,
  radiusMinPixels: 2,
  radiusMaxPixels: 12,
  radiusScale: 1000,
  pickable: true,
  visible: true,
});
```

**No Zoom — With Transporters/Consignee/Routes slice:**
```typescript
// Add HeatmapLayer underneath ScatterplotLayer
new HeatmapLayer({
  id: 'all-vehicles-heat',
  data: journeys,
  getPosition: d => [d.currentLng, d.currentLat],
  getWeight: 1,
  radiusPixels: 40,
  intensity: 2,
  threshold: 0.1,
  colorRange: HEATMAP_RANGES.VEHICLES,  // neutral-200 to neutral-700
  visible: currentZoom < ZOOM_THRESHOLD,
});

// ScatterplotLayer colored by slice dimension
new ScatterplotLayer({
  id: 'all-vehicles-scatter-sliced',
  data: journeys,
  getPosition: d => [d.currentLng, d.currentLat],
  getFillColor: d => getSliceColor(d, activeSlice), // assign FT DS family colors per slice value
  getRadius: 6,
  radiusMinPixels: 3,
  pickable: true,
});
```

**Zoom (zoom >= 7):**
```typescript
// ScatterplotLayer + IconLayer for stage icons
new ScatterplotLayer({
  id: 'all-vehicles-scatter-zoom',
  data: journeys,
  getPosition: d => [d.currentLng, d.currentLat],
  getFillColor: d => getTruckColor(d),
  getRadius: 8,
  radiusMinPixels: 4,
  radiusMaxPixels: 16,
  radiusScale: 100,
  pickable: true,
});

// Constraint #5: Stage communicated by icon shape
new IconLayer({
  id: 'all-vehicles-icons',
  data: journeys,
  getPosition: d => [d.currentLng, d.currentLat],
  getIcon: d => getStageIcon(d.stage), // clock, arrow, factory, truck, unloading, return, checkmark
  getSize: 24,
  getColor: d => getTruckColor(d),     // icon inherits truck state color
  iconAtlas: '/assets/stage-icons-atlas.png',
  iconMapping: STAGE_ICON_MAPPING,
  pickable: true,
});
```

**Company User — Branch slice:**
```typescript
import { HexagonLayer } from '@deck.gl/aggregation-layers';

new HexagonLayer({
  id: 'branch-hexagons',
  data: journeys,
  getPosition: d => [d.branchLng, d.branchLat],
  radius: 20000,
  extruded: true,
  elevationScale: 100,
  colorRange: HEATMAP_RANGES.VEHICLES,  // neutral-200 to neutral-700
  pickable: true,
});
```

---

### TASK 4: Exception Views — Layer Factory

Create `src/map/layers/exceptionLayers.ts`:

For **Delayed, Long Stoppage, Route Deviation, Diversion** — same pattern, different weights and icons.

**No Zoom — Default:**
```typescript
new HeatmapLayer({
  id: `${alertType}-heatmap`,
  data: alertJourneys,
  getPosition: d => [d.alertLng, d.alertLat],
  getWeight: d => d.alertDurationMinutes,  // weight by severity
  radiusPixels: 45,
  intensity: 2,
  threshold: 0.05,
  colorRange: HEATMAP_RANGES.EXCEPTIONS, // danger-100 to danger-600
  visible: currentZoom < ZOOM_THRESHOLD,
});
```

**No Zoom — With slice:**
```typescript
// Same HeatmapLayer but filter data by slice value
new HeatmapLayer({
  id: `${alertType}-heatmap-filtered`,
  data: alertJourneys.filter(d => d[sliceDimension] === selectedSlice),
  getPosition: d => [d.alertLng, d.alertLat],
  getWeight: d => d.alertDurationMinutes,
  colorRange: HEATMAP_RANGES.EXCEPTIONS,
  visible: currentZoom < ZOOM_THRESHOLD,
});
```

**Zoom — Default:**
```typescript
// Constraint #8: danger-600 moving, danger-200 at stop
new ScatterplotLayer({
  id: `${alertType}-scatter`,
  data: alertJourneys,
  getPosition: d => [d.alertLng, d.alertLat],
  getFillColor: d => d.isMoving
    ? ALERT_COLORS.ICON       // danger-600
    : [255, 204, 204, 255],   // danger-200
  getRadius: 8,
  radiusMinPixels: 4,
  pickable: true,
  visible: currentZoom >= ZOOM_THRESHOLD,
});

// Constraint #2: Icon shape differentiates alert type
new IconLayer({
  id: `${alertType}-icons`,
  data: alertJourneys,
  getPosition: d => [d.alertLng, d.alertLat],
  getIcon: d => ALERT_ICON_MAP[d.alertType], // cone, zigzag, building, truck+clock, signal, document
  getColor: ALERT_COLORS.ICON,               // danger-600 for ALL
  getSize: 20,
  iconAtlas: '/assets/alert-icons-atlas.png',
  iconMapping: ALERT_ICON_MAPPING,
  visible: currentZoom >= ZOOM_THRESHOLD,
});
```

**Zoom — With slice:**
```typescript
// Color by slice dimension, with alert badge overlay
new ScatterplotLayer({
  id: `${alertType}-scatter-sliced`,
  data: alertJourneys,
  getPosition: d => [d.alertLng, d.alertLat],
  getFillColor: d => getSliceColor(d, activeSlice),
  getRadius: 8,
  radiusMinPixels: 4,
  pickable: true,
});

// Constraint #11: Alert overlay — badge on top of slice-colored marker
new IconLayer({
  id: `${alertType}-badge-overlay`,
  data: alertJourneys,
  getPosition: d => [d.alertLng, d.alertLat],
  getIcon: d => ALERT_ICON_MAP[d.alertType],
  getColor: ALERT_COLORS.ICON,  // always danger-600
  getSize: 14,                   // smaller than main marker
  getPixelOffset: [10, -10],     // offset to top-right corner
});
```

**Company User — Branch column:**
```typescript
import { ColumnLayer } from '@deck.gl/layers';

new ColumnLayer({
  id: `${alertType}-branch-columns`,
  data: branchAggregation,
  getPosition: d => [d.branchLng, d.branchLat],
  getElevation: d => d.alertCount,
  getFillColor: d => getColorFromRange(d.alertCount, maxCount, HEATMAP_RANGES.EXCEPTIONS),
  diskResolution: 12,
  radius: 15000,
  extruded: true,
  elevationScale: 500,
  pickable: true,
});
```

---

### TASK 5: Detention Views — Layer Factory

Create `src/map/layers/detentionLayers.ts`:

**No Zoom — Flat hexagons:**
```typescript
new HexagonLayer({
  id: `${detentionType}-hex-flat`,
  data: detentionEvents,
  getPosition: d => [d.locationLng, d.locationLat],
  getColorWeight: d => d.detentionHours,
  colorRange: detentionType === 'origin'
    ? HEATMAP_RANGES.ORIGIN_DETENTION   // positive-100 to danger-600
    : HEATMAP_RANGES.DEST_DETENTION,    // warning-100 to danger-600
  radius: 50000,
  extruded: false,
  pickable: true,
  visible: currentZoom < ZOOM_THRESHOLD,
});
```

**Zoom — 3D hexagon towers:**
```typescript
new HexagonLayer({
  id: `${detentionType}-hex-3d`,
  data: detentionEvents,
  getPosition: d => [d.locationLng, d.locationLat],
  getColorWeight: d => d.detentionHours,
  getElevationWeight: d => d.detentionHours,
  colorRange: detentionType === 'origin'
    ? HEATMAP_RANGES.ORIGIN_DETENTION
    : HEATMAP_RANGES.DEST_DETENTION,
  radius: 5000,
  extruded: true,
  elevationScale: 200,
  pickable: true,
  visible: currentZoom >= ZOOM_THRESHOLD,
});

// Constraint #2 + #11: Building icon overlay
new IconLayer({
  id: `${detentionType}-building-icons`,
  data: detentionEvents,
  getPosition: d => [d.locationLng, d.locationLat],
  getIcon: 'building',
  getColor: ALERT_COLORS.ICON,  // danger-600
  getSize: 18,
  visible: currentZoom >= ZOOM_THRESHOLD,
});
```

---

### TASK 6: Single Journey View — Layer Stack

Create `src/map/layers/singleJourneyLayers.ts`:

This is the "everything" view (Constraint #4). Layer order bottom to top:

```typescript
// 1. Route path (bottom)
new PathLayer({
  id: 'journey-route',
  data: routeSegments,
  getPath: d => d.coordinates,
  getColor: d => {
    // Constraint #9: No red on routes. Direction + status only.
    if (d.status === 'completed') return ROUTE_COLORS.COMPLETED;      // primary-100 @ 40%
    if (d.status === 'not_started') return ROUTE_COLORS.NOT_STARTED;  // tertiary-300
    if (d.direction === 'forward' && d.type === 'planned') return ROUTE_COLORS.FORWARD_PLANNED;   // neutral-400
    if (d.direction === 'forward' && d.type === 'actual') return ROUTE_COLORS.FORWARD_ACTUAL;     // neutral-700
    if (d.direction === 'return' && d.type === 'planned') return ROUTE_COLORS.RETURN_PLANNED;     // warning-400
    if (d.direction === 'return' && d.type === 'actual') return ROUTE_COLORS.RETURN_ACTUAL;       // warning-700
  },
  getWidth: 4,
  widthMinPixels: 2,
  getDashArray: d => {
    if (d.type === 'planned') return [8, 4];
    if (d.status === 'not_started') return [2, 2];
    return [0, 0]; // solid
  },
  dashJustified: true,
  extensions: [new PathStyleExtension({ dash: true })],
});

// 2. Ping breadcrumb trail
new ScatterplotLayer({
  id: 'journey-pings',
  data: pings,
  getPosition: d => [d.lng, d.lat],
  getFillColor: d => PING_COLORS[d.source], // GPS, SIM, DRIVER_PHONE, PORTABLE_TRACKER, FASTAG
  getRadius: 3,
  radiusMinPixels: 2,
  radiusMaxPixels: 6,
  opacity: 0.8,
});

// 3. Stop markers
new IconLayer({
  id: 'journey-stops',
  data: stops,
  getPosition: d => [d.lng, d.lat],
  getIcon: d => getStopIcon(d.type),  // OR, P1, D1, TS, etc.
  getColor: d => {
    // Constraint #7: Green for origin (completed action), NOT for on-time
    if (d.type === 'origin') return STOP_COLORS.ORIGIN;           // positive-600
    if (d.type === 'pickup') return STOP_COLORS.PICKUP;           // positive-100
    if (d.type === 'drop') return STOP_COLORS.DROP;               // warning-700
    if (d.type === 'destination') return STOP_COLORS.DESTINATION;  // warning-100
    if (d.type === 'vehicle_change') return STOP_COLORS.VEH_CHANGE; // neutral-500
    if (d.departed) return STOP_COLORS.COMPLETED;                   // primary-100
  },
  getSize: 28,
  pickable: true,
});

// 4. Alert overlays on stops/routes (Constraint #11: overlay, not replacement)
new IconLayer({
  id: 'journey-alert-badges',
  data: alerts,
  getPosition: d => [d.lng, d.lat],
  getIcon: d => ALERT_ICON_MAP[d.alertType],
  getColor: ALERT_COLORS.ICON,           // danger-600 for ALL
  getSize: 14,
  getPixelOffset: [12, -12],             // top-right badge position
  iconAtlas: '/assets/alert-icons-atlas.png',
  iconMapping: ALERT_ICON_MAPPING,
});

// 5. Alert geofence rings (for detention, long stoppage)
new ScatterplotLayer({
  id: 'journey-alert-geofences',
  data: alerts.filter(a => a.hasGeofence),
  getPosition: d => [d.lng, d.lat],
  getFillColor: [0, 0, 0, 0],            // transparent fill
  getLineColor: ALERT_COLORS.GEOFENCE,    // danger-200
  stroked: true,
  lineWidthMinPixels: 1,
  getRadius: d => d.geofenceRadius,
});

// 6. Current vehicle position (top)
new ScatterplotLayer({
  id: 'journey-vehicle',
  data: [currentVehicle],
  getPosition: d => [d.currentLng, d.currentLat],
  getFillColor: getTruckColor(currentVehicle),
  getRadius: 12,
  radiusMinPixels: 8,
});

new IconLayer({
  id: 'journey-vehicle-icon',
  data: [currentVehicle],
  getPosition: d => [d.currentLng, d.currentLat],
  getIcon: d => getStageIcon(d.stage),
  getColor: getTruckColor(d),
  getSize: 32,
});
```

---

### TASK 7: Zoom Transition Handler

Create `src/map/hooks/useZoomLayerSwitch.ts`:

```typescript
import { ZOOM_THRESHOLD } from '../constants/ftDsColors';

export function useZoomLayerSwitch() {
  const [currentZoom, setCurrentZoom] = useState(5);

  const onViewStateChange = useCallback(({ viewState }) => {
    setCurrentZoom(viewState.zoom);
  }, []);

  const isZoomed = currentZoom >= ZOOM_THRESHOLD;

  // Return visibility flags for layer pairs
  return {
    currentZoom,
    onViewStateChange,
    showHeatmap: !isZoomed,      // HeatmapLayer visible at national
    showScatter: isZoomed,       // ScatterplotLayer visible at regional
    showHexFlat: !isZoomed,      // HexagonLayer flat at national
    showHexExtruded: isZoomed,   // HexagonLayer 3D at regional
  };
}
```

---

### TASK 8: Slice Color Assigner

Create `src/map/utils/getSliceColor.ts`:

When slicing by Transporter/Consignee/Route, assign colors from FT DS families cyclically:

```typescript
// Use FT DS tokens only — rotate across families for distinct slice values
const SLICE_PALETTE = [
  [0, 109, 211, 255],     // neutral-700
  [221, 106, 0, 255],     // warning-700
  [0, 153, 77, 255],      // positive-600
  [209, 26, 26, 255],     // danger-600
  [24, 144, 255, 255],    // neutral-500
  [245, 124, 0, 255],     // warning-600
  [73, 85, 106, 255],     // primary-600
  [77, 166, 255, 255],    // neutral-400
] as const;

const sliceColorMap = new Map<string, readonly number[]>();

export function getSliceColor(
  item: { [key: string]: any },
  sliceDimension: 'transporter' | 'consignee' | 'route'
): readonly number[] {
  const key = item[sliceDimension];
  if (!sliceColorMap.has(key)) {
    sliceColorMap.set(key, SLICE_PALETTE[sliceColorMap.size % SLICE_PALETTE.length]);
  }
  return sliceColorMap.get(key)!;
}
```

---

### TASK 9: Icon Atlas Setup

Create icon atlas with these icons, each in a consistent grid for `iconMapping`:

**Stage icons** (Constraint #5 — shape communicates stage):
- `planned` → Clock icon
- `en_route_to_loading` → Arrow icon
- `at_loading` → Factory icon
- `in_transit` → Truck icon
- `at_unloading` → Unloading icon
- `return` → Return arrow icon
- `completed` → Checkmark icon

**Alert icons** (Constraint #2 — ALL rendered in danger-600):
- `long_stoppage` → Cone
- `route_deviation` → Zigzag (outline)
- `diversion` → Zigzag (filled)
- `detention_pickup` → Building
- `detention_drop` → Building
- `transit_delay` → Truck + clock
- `tracking_interrupted` → Signal bars
- `untracked` → Crossed signal
- `eway_bill_expired` → Document

---

## File Structure

```
src/map/
├── constants/
│   └── ftDsColors.ts          # TASK 1: All FT DS color tokens
├── utils/
│   ├── getTruckColor.ts        # TASK 2: Truck state → color resolver
│   └── getSliceColor.ts        # TASK 8: Slice dimension → color assigner
├── layers/
│   ├── allVehiclesLayers.ts    # TASK 3: Sight module layers
│   ├── exceptionLayers.ts      # TASK 4: Control Tower exception layers
│   ├── detentionLayers.ts      # TASK 5: Detention hex/column layers
│   └── singleJourneyLayers.ts  # TASK 6: Single journey full stack
├── hooks/
│   └── useZoomLayerSwitch.ts   # TASK 7: Zoom transition handler
└── assets/
    ├── stage-icons-atlas.png   # TASK 9: Stage icon sprite sheet
    └── alert-icons-atlas.png   # TASK 9: Alert icon sprite sheet
```

---

## Validation Checklist

Before shipping, verify:

- [ ] Every color on the map traces to an FT DS token in `ftDsColors.ts`
- [ ] No custom hex values anywhere in layer definitions
- [ ] All alert icons render in danger-600 regardless of alert type
- [ ] Truck color reflects performance state, not stage
- [ ] Green (#00994d) appears ONLY on origin/loading stops and pickup fills — never on trucks
- [ ] Routes have NO red — only blue (forward) and orange (return)
- [ ] Saturation difference visible between moving (600/700) and at-stop (100/200) markers
- [ ] Pings use 900 shades only and appear only in single journey view
- [ ] Alert badges overlay stop pins — they don't replace the stop color
- [ ] HeatmapLayer swaps to ScatterplotLayer at zoom threshold 7
- [ ] HexagonLayer switches from flat to extruded at zoom threshold 7
- [ ] Company User Branch column renders at branch coordinates with correct colorRange
