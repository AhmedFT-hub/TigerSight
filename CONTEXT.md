# TigerSight — Network Intelligence & Optimization Module
## Claude Code Project Context

---

## What is TigerSight?

TigerSight is Freight Tiger's logistics control tower and intelligence product. It gives enterprise logistics teams visibility, intelligence, and optimization recommendations across their supply chain network.

This module — **Network Intelligence & Optimization** — is a standalone section within TigerSight. It analyzes historical shipment flows between plants and consignees, identifies inefficiencies, and recommends optimal plant-to-consignee reallocations with quantified savings estimates.

The v1 build is a **pilot for Tata Motors**, who operate 3 plants serving 400+ dealers across India with ~10,000 shipments/month.

---

## What This Module Does

1. Displays the current logistics network on a Deck.gl geospatial map (plants, consignees, shipment flows)
2. Runs a scoring model to identify suboptimal plant → consignee allocations
3. Surfaces ranked recommendations with savings estimates (cost, distance, OTIF delta)
4. Allows the user to toggle recommendations on/off and see the map + impact metrics update in real time
5. Allows constraint inputs (mandatory plant, material type, max SLA) to filter out invalid recommendations
6. Exports recommendations as a report

---

## Tech Stack

- **Frontend**: React (functional components + hooks)
- **Map**: Deck.gl — this is non-negotiable, do not use Leaflet or Google Maps
- **Styling**: Tailwind CSS (core utility classes only)
- **Icons**: lucide-react
- **Data (v1)**: Mock data defined in this file. Real Freight Tiger API integration comes after UI is stable.
- **No backend needed in v1** — scoring model runs client-side

---

## Deck.gl Layers — Specification

### 1. Plants — `ScatterplotLayer`
- Large filled circles
- `getFillColor`: based on utilization — green (< 70%), orange (70–90%), red (> 90%)
- `getRadius`: proportional to monthly shipment volume
- `onClick`: opens Plant Intelligence side panel

### 2. Consignees — `ScatterplotLayer`
- Smaller filled circles
- `getFillColor`: based on OTIF — green (> 90%), orange (75–90%), red (< 75%)
- `getRadius`: proportional to monthly shipment volume
- `onClick`: opens Consignee Intelligence side panel

### 3. Current Shipment Flows — `ArcLayer`
- Draws arcs from plant to consignee
- `getWidth`: proportional to monthly shipment volume
- `getSourceColor`: `[180, 180, 180, 160]` (grey) — default state
- `getTargetColor`: `[180, 180, 180, 160]` (grey) — default state
- Color overrides when inefficiency mode is ON:
  - Red `[220, 50, 50, 200]` = inefficient lane (recommendation exists)
  - Green `[50, 200, 100, 200]` = efficient lane (no change recommended)

### 4. Recommended Flows — `ArcLayer`
- Only visible when a recommendation is toggled ON
- `getSourceColor`: `[0, 200, 100, 220]` bright green
- `getTargetColor`: `[0, 200, 100, 220]` bright green
- Slightly thicker than current flow arc
- Animated: use `getTilt` variation for visual separation from current arc

### 5. Plant Catchment Zones — `PolygonLayer`
- Colored polygon per plant showing which consignees it serves
- `getFillColor`: unique color per plant, low opacity `[r, g, b, 40]`
- `getLineColor`: same color, higher opacity `[r, g, b, 160]`
- Updates dynamically when recommendations are toggled

### 6. Shipment Density — `HexagonLayer`
- Toggle-able layer
- Shows shipment demand concentration across the map
- `colorRange`: light to dark blue gradient
- Default: OFF

---

## Scoring Model

For every possible plant → consignee pair, compute:

```
Score = (0.4 × NormalizedCost) + (0.3 × NormalizedDistance) + (0.2 × InverseOTIF) + (0.1 × NormalizedTransitTime)
```

- **Lower score = better option**
- Normalize each parameter to 0–1 scale across all plants for that consignee
- `InverseOTIF = 1 - (OTIF / 100)` so low OTIF = high penalty
- For each consignee, rank all feasible plants by score
- The plant with the lowest score = recommendation
- If the recommended plant is already the current plant = no recommendation

### Savings Calculation

```
CostDelta = CurrentCost - RecommendedCost  (per shipment)
MonthlyShipments = historical average from trip data
MonthlySavings = CostDelta × MonthlyShipments
AnnualSavings = MonthlySavings × 12
DistanceDelta = CurrentDistance - RecommendedDistance  (km)
OTIFDelta = RecommendedOTIF - CurrentOTIF  (percentage points)
```

### Confidence Score

```
High    → data coverage > 80% of last 6 months, all parameters available
Medium  → data coverage 50–80%, some parameters estimated
Low     → data coverage < 50%, treat as indicative only
```

---

## Constraints

Before scoring, filter out invalid plant → consignee pairs:

- `mandatoryPlant`: consignee must be served by a specific plant (exclude all others)
- `materialRestriction`: plant cannot supply certain material categories
- `maxSLAHours`: exclude plants where transit time exceeds the SLA
- `plantUnavailable`: plant marked as temporarily unavailable

---

## UI Structure

```
┌─────────────────────────────────────────────────────────────────┐
│  IMPACT BAR  │ Total Cost: ₹X Cr → ₹Y Cr │ Avg Distance │ OTIF │
├──────────┬──────────────────────────────────────┬───────────────┤
│  LEFT    │                                      │  RIGHT PANEL  │
│  PANEL   │     DECK.GL MAP (full screen)        │  Recommenda-  │
│          │                                      │  tions list   │
│  Layer   │                                      │  with Accept  │
│  toggles │                                      │  toggles      │
│          │                                      │               │
│  Optim-  │                                      │  Sorted by    │
│  ization │                                      │  monthly      │
│  mode    │                                      │  savings ↓    │
│          │                                      │               │
│  Const-  │                                      │               │
│  raints  │                                      │               │
└──────────┴──────────────────────────────────────┴───────────────┘
```

### Left Panel
- Layer toggles: Current Flows, Recommended Flows, Catchment Zones, Density Heatmap
- Optimization Mode toggle (ON = show red/green arc coloring)
- Constraint inputs (plant availability, SLA override)

### Right Panel
- Ranked list of recommendations sorted by monthly savings descending
- Each card shows: Consignee name, Current plant → Recommended plant, Distance delta, Cost delta, Monthly savings, Confidence badge
- Accept toggle per recommendation
- "Accept All" button at top

### Impact Bar (top)
- Current Network vs Optimized Network side-by-side
- Metrics: Total monthly cost, Avg distance per shipment, Network OTIF %, Shipments affected
- Updates live as recommendations are toggled

### Slide-in Panels (triggered by map click)
**Plant panel**: Name, location, monthly volume, consignees served, utilization %, reallocation opportunities list, total optimization potential
**Consignee panel**: Name, city, pincode, current plant stats (distance, transit, OTIF, cost), recommendation card with Accept button

---

## Design Principles

- Full-screen map is the primary UI — panels are overlaid, not separate pages
- Default map state: show only top 20 lanes by shipment volume (performance)
- Progressive disclosure: zoom in to reveal more lanes
- All recommendation toggles update the map within 500ms
- Color system: green = good/optimized, red = inefficient, grey = neutral/current
- Dark map basemap preferred (Carto Dark Matter or similar)
- Panels use white cards on dark background
- All monetary values formatted as ₹X.XL (lakhs) or ₹X.XCr (crores)
- All distances in kilometers (never miles)
- Pagination over infinite scroll in any list views

---

## Mock Data — Use This Until APIs Are Ready

```javascript
export const PLANTS = [
  { id: "P1", name: "Pune Plant", lat: 18.5204, lon: 73.8567, monthlyVolume: 2420, utilization: 81, state: "Maharashtra" },
  { id: "P2", name: "Chennai Plant", lat: 13.0827, lon: 80.2707, monthlyVolume: 1850, utilization: 67, state: "Tamil Nadu" },
  { id: "P3", name: "Delhi Plant", lat: 28.7041, lon: 77.1025, monthlyVolume: 3100, utilization: 89, state: "Delhi" },
];

export const CONSIGNEES = [
  { id: "C1", name: "Bangalore East Dealer", lat: 12.9716, lon: 77.5946, city: "Bangalore", pincode: "560001", currentPlant: "P1", monthlyShipments: 140, demandTons: 85 },
  { id: "C2", name: "Hubli Dealer", lat: 15.3647, lon: 75.1240, city: "Hubli", pincode: "580001", currentPlant: "P1", monthlyShipments: 60, demandTons: 40 },
  { id: "C3", name: "Mysore Dealer", lat: 12.2958, lon: 76.6394, city: "Mysore", pincode: "570001", currentPlant: "P1", monthlyShipments: 45, demandTons: 30 },
  { id: "C4", name: "Hyderabad North Dealer", lat: 17.3850, lon: 78.4867, city: "Hyderabad", pincode: "500001", currentPlant: "P1", monthlyShipments: 95, demandTons: 60 },
  { id: "C5", name: "Chennai Central Dealer", lat: 13.0500, lon: 80.2100, city: "Chennai", pincode: "600001", currentPlant: "P3", monthlyShipments: 80, demandTons: 50 },
  { id: "C6", name: "Coimbatore Dealer", lat: 11.0168, lon: 76.9558, city: "Coimbatore", pincode: "641001", currentPlant: "P1", monthlyShipments: 55, demandTons: 35 },
  { id: "C7", name: "Jaipur Dealer", lat: 26.9124, lon: 75.7873, city: "Jaipur", pincode: "302001", currentPlant: "P3", monthlyShipments: 110, demandTons: 70 },
  { id: "C8", name: "Lucknow Dealer", lat: 26.8467, lon: 80.9462, city: "Lucknow", pincode: "226001", currentPlant: "P3", monthlyShipments: 75, demandTons: 48 },
  { id: "C9", name: "Nagpur Dealer", lat: 21.1458, lon: 79.0882, city: "Nagpur", pincode: "440001", currentPlant: "P1", monthlyShipments: 88, demandTons: 55 },
  { id: "C10", name: "Pune Dealer", lat: 18.6298, lon: 73.7997, city: "Pune", pincode: "411001", currentPlant: "P1", monthlyShipments: 200, demandTons: 120 },
];

export const LANES = [
  { plantId: "P1", consigneeId: "C1", distanceKm: 920, avgTransitHrs: 28, otif: 84, costPerShipment: 42000 },
  { plantId: "P2", consigneeId: "C1", distanceKm: 340, avgTransitHrs: 12, otif: 94, costPerShipment: 18000 },
  { plantId: "P1", consigneeId: "C2", distanceKm: 680, avgTransitHrs: 20, otif: 86, costPerShipment: 32000 },
  { plantId: "P2", consigneeId: "C2", distanceKm: 480, avgTransitHrs: 16, otif: 91, costPerShipment: 24000 },
  { plantId: "P1", consigneeId: "C3", distanceKm: 860, avgTransitHrs: 26, otif: 82, costPerShipment: 38000 },
  { plantId: "P2", consigneeId: "C3", distanceKm: 140, avgTransitHrs: 6, otif: 96, costPerShipment: 9000 },
  { plantId: "P1", consigneeId: "C4", distanceKm: 560, avgTransitHrs: 18, otif: 88, costPerShipment: 28000 },
  { plantId: "P2", consigneeId: "C4", distanceKm: 630, avgTransitHrs: 20, otif: 85, costPerShipment: 30000 },
  { plantId: "P3", consigneeId: "C4", distanceKm: 1520, avgTransitHrs: 42, otif: 72, costPerShipment: 58000 },
  { plantId: "P3", consigneeId: "C5", distanceKm: 1820, avgTransitHrs: 48, otif: 68, costPerShipment: 65000 },
  { plantId: "P2", consigneeId: "C5", distanceKm: 20, avgTransitHrs: 2, otif: 98, costPerShipment: 4000 },
  { plantId: "P1", consigneeId: "C6", distanceKm: 1050, avgTransitHrs: 30, otif: 80, costPerShipment: 46000 },
  { plantId: "P2", consigneeId: "C6", distanceKm: 490, avgTransitHrs: 15, otif: 92, costPerShipment: 22000 },
  { plantId: "P3", consigneeId: "C7", distanceKm: 280, avgTransitHrs: 10, otif: 93, costPerShipment: 14000 },
  { plantId: "P1", consigneeId: "C7", distanceKm: 1180, avgTransitHrs: 34, otif: 76, costPerShipment: 52000 },
  { plantId: "P3", consigneeId: "C8", distanceKm: 480, avgTransitHrs: 14, otif: 91, costPerShipment: 22000 },
  { plantId: "P1", consigneeId: "C8", distanceKm: 1340, avgTransitHrs: 38, otif: 74, costPerShipment: 58000 },
  { plantId: "P1", consigneeId: "C9", distanceKm: 360, avgTransitHrs: 12, otif: 90, costPerShipment: 18000 },
  { plantId: "P2", consigneeId: "C9", distanceKm: 840, avgTransitHrs: 26, otif: 83, costPerShipment: 38000 },
  { plantId: "P1", consigneeId: "C10", distanceKm: 80, avgTransitHrs: 4, otif: 97, costPerShipment: 6000 },
];
```

---

## Build Order — Follow This Sequence

### Phase 1 — Map Foundation
1. React project setup with Deck.gl
2. Full-screen dark basemap centered on India
3. ScatterplotLayer for plants (large nodes)
4. ScatterplotLayer for consignees (small nodes)
5. ArcLayer for current shipment flows using mock data
6. Basic tooltips on hover

### Phase 2 — Scoring & Recommendations
7. Implement scoring model using mock LANES data
8. Generate ranked recommendations list
9. Right panel with recommendation cards
10. Impact bar (static first, then reactive)

### Phase 3 — Interactivity
11. Accept toggle per recommendation
12. Map updates when recommendation is toggled (arc color change)
13. Catchment zone polygons (PolygonLayer) that update on toggle
14. Impact bar updates live
15. Plant and consignee click → slide-in panels

### Phase 4 — Polish & Controls
16. Left panel with layer toggles
17. Optimization mode toggle (red/green arc coloring)
18. Constraint inputs form
19. Density heatmap layer (HexagonLayer)
20. Export button (CSV of recommendations)

---

## Formatting Conventions

- Monetary values: `₹42.0L` for lakhs, `₹1.2Cr` for crores
- Distances: always km, never miles
- OTIF: shown as percentage e.g. `94%`
- Savings delta: always show with arrow e.g. `₹42k → ₹18k` or `↓ ₹24k/shipment`
- Confidence badges: green = High, yellow = Medium, grey = Low

---

## What NOT to Build in v1

- Do not build a login / auth flow
- Do not use Leaflet, Google Maps, or Mapbox — Deck.gl only
- Do not implement an LP solver or OR-Tools — scoring model only
- Do not integrate real APIs until Phase 4 sign-off
- Do not build ML models — use historical averages from mock data
- Do not add infinite scroll — use pagination in any list with > 10 items
- Do not build multi-hop (plant → hub → dealer) optimization
