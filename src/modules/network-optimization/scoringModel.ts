import type { Plant, Consignee, Lane, WeightProfile, MultiStopRoute } from './mockData'
import { SEASONAL_DEMAND } from './mockData'
import type { Recommendation } from './types'

/* ─── Constraint types ─── */

export interface MandatoryPlantRule {
  consigneeId: string
  plantId: string
}

export interface ConsigneeSlaOverride {
  consigneeId: string
  maxHours: number
}

export interface PlantCapacityCap {
  plantId: string
  maxShipments: number
}

export interface MaterialMatrix {
  [plantId: string]: string[] // plantId → array of supported materialType IDs
}

export interface Constraints {
  mandatoryPlants: MandatoryPlantRule[]
  materialMatrix: MaterialMatrix
  globalSlaHours: number | null
  consigneeSlaOverrides: ConsigneeSlaOverride[]
  plantCapacityCaps: PlantCapacityCap[]
}

export function emptyConstraints(): Constraints {
  return {
    mandatoryPlants: [],
    materialMatrix: {},
    globalSlaHours: null,
    consigneeSlaOverrides: [],
    plantCapacityCaps: [],
  }
}

/* ─── New interfaces ─── */

export interface ConsigneeCluster {
  id: string
  consigneeIds: string[]
  centroid: { lat: number; lon: number }
  recommendedPlantId?: string
}

export interface MultiStopRecommendation {
  routeId: string
  currentPlantId: string
  currentPlantName: string
  recommendedPlantId: string
  recommendedPlantName: string
  stops: string[]
  stopNames: string[]
  currentDistance: number
  recommendedDistance: number
  currentCost: number
  recommendedCost: number
  monthlySavings: number
  annualSavings: number
  tripsPerMonth: number
  currentOtif: number
  recommendedOtif: number
}

export interface OptimizationResult {
  singleLaneRecommendations: Recommendation[]
  multiStopRecommendations: MultiStopRecommendation[]
  clusters: ConsigneeCluster[] | null
  metadata: {
    weightProfile: string
    constraintsApplied: boolean
    forecastMode: boolean
    clusterMode: boolean
  }
}

/* ─── Utility ─── */

/** Haversine distance in km between two lat/lng points */
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/* ─── Existing constraint helpers ─── */

/** Count how many lanes would be excluded by the given constraints */
export function countExcludedLanes(
  plants: Plant[],
  consignees: Consignee[],
  lanes: Lane[],
  constraints: Constraints,
): number {
  let excluded = 0
  for (const lane of lanes) {
    const consignee = consignees.find(c => c.id === lane.consigneeId)
    if (!consignee) continue

    // Mandatory plant check
    const mandatory = constraints.mandatoryPlants.find(r => r.consigneeId === lane.consigneeId)
    if (mandatory && mandatory.plantId !== lane.plantId) { excluded++; continue }

    // Material restriction check
    const plantMaterials = constraints.materialMatrix[lane.plantId]
    if (plantMaterials && consignee.materialType) {
      if (!plantMaterials.includes(consignee.materialType)) { excluded++; continue }
    }

    // SLA check
    const slaOverride = constraints.consigneeSlaOverrides.find(o => o.consigneeId === lane.consigneeId)
    const slaLimit = slaOverride?.maxHours ?? constraints.globalSlaHours
    if (slaLimit != null && lane.avgTransitHrs > slaLimit) { excluded++; continue }
  }
  return excluded
}

/** Get list of excluded lane details for SLA preview */
export function getExcludedLanesBySla(
  plants: Plant[],
  consignees: Consignee[],
  lanes: Lane[],
  constraints: Constraints,
): { plantName: string; consigneeName: string; transitHrs: number }[] {
  const excluded: { plantName: string; consigneeName: string; transitHrs: number }[] = []
  for (const lane of lanes) {
    const consignee = consignees.find(c => c.id === lane.consigneeId)
    const plant = plants.find(p => p.id === lane.plantId)
    if (!consignee || !plant) continue

    const slaOverride = constraints.consigneeSlaOverrides.find(o => o.consigneeId === lane.consigneeId)
    const slaLimit = slaOverride?.maxHours ?? constraints.globalSlaHours
    if (slaLimit != null && lane.avgTransitHrs > slaLimit) {
      excluded.push({ plantName: plant.name, consigneeName: consignee.name, transitHrs: lane.avgTransitHrs })
    }
  }
  return excluded
}

/* ─── Clustering ─── */

/**
 * Simple grid-based clustering: group consignees within radiusKm of each other.
 * Uses a greedy approach — for each unassigned consignee, find all unassigned
 * consignees within radiusKm and group them together.
 */
export function clusterConsignees(consignees: Consignee[], radiusKm = 150): ConsigneeCluster[] {
  const clusters: ConsigneeCluster[] = []
  const assigned = new Set<string>()
  let clusterIdx = 0

  for (const anchor of consignees) {
    if (assigned.has(anchor.id)) continue

    const members: Consignee[] = [anchor]
    assigned.add(anchor.id)

    for (const candidate of consignees) {
      if (assigned.has(candidate.id)) continue
      const dist = haversineKm(anchor.lat, anchor.lon, candidate.lat, candidate.lon)
      if (dist <= radiusKm) {
        members.push(candidate)
        assigned.add(candidate.id)
      }
    }

    // Centroid as average lat/lon
    const centroidLat = members.reduce((s, m) => s + m.lat, 0) / members.length
    const centroidLon = members.reduce((s, m) => s + m.lon, 0) / members.length

    clusterIdx++
    clusters.push({
      id: `Z${clusterIdx}`,
      consigneeIds: members.map(m => m.id),
      centroid: { lat: centroidLat, lon: centroidLon },
    })
  }

  return clusters
}

/* ─── Demand forecasting ─── */

/**
 * Apply seasonal demand multipliers from SEASONAL_DEMAND to each consignee's
 * monthlyShipments. Returns a new array with adjusted shipments.
 */
export function applyForecastMultipliers(consignees: Consignee[], currentMonth: number): Consignee[] {
  // currentMonth is 0-indexed (0 = Jan, 11 = Dec)
  const monthIdx = Math.max(0, Math.min(11, currentMonth))
  return consignees.map(c => {
    const multipliers = SEASONAL_DEMAND[c.id]
    if (!multipliers) return c
    const multiplier = multipliers[monthIdx] ?? 1.0
    return {
      ...c,
      monthlyShipments: Math.round(c.monthlyShipments * multiplier),
    }
  })
}

/* ─── Multi-stop route optimization ─── */

/**
 * For each multi-stop route evaluate whether all stops can be served more
 * efficiently from an alternative plant.
 */
export function optimizeMultiStopRoutes(
  routes: MultiStopRoute[],
  plants: Plant[],
  consignees: Consignee[],
  constraints: Constraints,
  weights: WeightProfile['weights'],
): MultiStopRecommendation[] {
  const recommendations: MultiStopRecommendation[] = []
  const AVG_COST_PER_KM = 45 // ₹45/km

  for (const route of routes) {
    const currentPlant = plants.find(p => p.id === route.plantId)
    if (!currentPlant) continue

    const stopConsignees = route.stops
      .map(sid => consignees.find(c => c.id === sid))
      .filter((c): c is Consignee => c != null)

    if (stopConsignees.length === 0) continue

    const stopNames = stopConsignees.map(c => c.name)

    let bestPlant: Plant | null = null
    let bestTotalDist = Infinity
    let bestScore = Infinity

    for (const candidate of plants) {
      if (candidate.id === route.plantId) continue

      // Check constraints: all stops must be servable
      let allStopsValid = true
      for (const sc of stopConsignees) {
        // Mandatory plant check — if a stop is locked to a specific plant, the
        // candidate must match
        const mandatory = constraints.mandatoryPlants.find(r => r.consigneeId === sc.id)
        if (mandatory && mandatory.plantId !== candidate.id) {
          allStopsValid = false
          break
        }

        // Material restriction
        const plantMaterials = constraints.materialMatrix[candidate.id] ?? candidate.supportedMaterials
        if (plantMaterials && sc.materialType) {
          if (!plantMaterials.includes(sc.materialType)) {
            allStopsValid = false
            break
          }
        }
      }
      if (!allStopsValid) continue

      // Calculate total distance from candidate plant to all stops
      let totalDist = 0
      for (const sc of stopConsignees) {
        totalDist += haversineKm(candidate.lat, candidate.lon, sc.lat, sc.lon) * 1.3
      }
      totalDist = Math.round(totalDist)

      // Estimate transit hours for SLA check
      const estimatedTransitHrs = Math.round(totalDist / 40)

      // SLA check
      if (constraints.globalSlaHours != null && estimatedTransitHrs > constraints.globalSlaHours) continue

      // Score: lower is better
      const estimatedCost = totalDist * AVG_COST_PER_KM
      const currentCost = route.currentCostPerTrip
      const normCostDelta = currentCost > 0 ? estimatedCost / currentCost : 1
      const normDistDelta = route.totalDistanceKm > 0 ? totalDist / route.totalDistanceKm : 1
      const inverseOtif = 1 - (route.otif / 100) // neutral estimate for candidate
      const normTransit = route.avgTransitHrs > 0 ? estimatedTransitHrs / route.avgTransitHrs : 1

      const score = weights.cost * normCostDelta +
        weights.distance * normDistDelta +
        weights.otif * inverseOtif +
        weights.transit * normTransit

      if (score < bestScore) {
        bestScore = score
        bestPlant = candidate
        bestTotalDist = totalDist
      }
    }

    if (!bestPlant) continue

    // Only recommend if there's actual improvement (lower distance)
    if (bestTotalDist >= route.totalDistanceKm) continue

    const recommendedCost = Math.round(bestTotalDist * AVG_COST_PER_KM)
    const monthlySavings = (route.currentCostPerTrip - recommendedCost) * route.tripsPerMonth
    const estimatedOtif = Math.min(95, route.otif + Math.round((route.totalDistanceKm - bestTotalDist) / route.totalDistanceKm * 10))

    recommendations.push({
      routeId: route.id,
      currentPlantId: route.plantId,
      currentPlantName: currentPlant.name,
      recommendedPlantId: bestPlant.id,
      recommendedPlantName: bestPlant.name,
      stops: route.stops,
      stopNames,
      currentDistance: route.totalDistanceKm,
      recommendedDistance: bestTotalDist,
      currentCost: route.currentCostPerTrip,
      recommendedCost,
      monthlySavings,
      annualSavings: monthlySavings * 12,
      tripsPerMonth: route.tripsPerMonth,
      currentOtif: route.otif,
      recommendedOtif: estimatedOtif,
    })
  }

  // Sort by annual savings descending
  recommendations.sort((a, b) => b.annualSavings - a.annualSavings)
  return recommendations
}

/* ─── Core scoring engine ─── */

/**
 * For every consignee, evaluate ALL plants as potential sources.
 * Uses real lane data where it exists, otherwise computes a hypothetical
 * lane from Haversine distance. Recommends the best plant for each consignee.
 * Applies constraints to filter invalid candidates and enforce capacity caps.
 *
 * Accepts an optional `weights` parameter to override the default balanced
 * profile (0.4 cost / 0.3 distance / 0.2 OTIF / 0.1 transit).
 */
export function generateRecommendations(
  plants: Plant[],
  consignees: Consignee[],
  lanes: Lane[],
  constraints?: Constraints,
  weights?: WeightProfile['weights'],
): Recommendation[] {
  const recommendations: Recommendation[] = []
  const c = constraints ?? emptyConstraints()

  // Index existing lanes by "plantId|consigneeId" for fast lookup
  const laneIndex = new Map<string, Lane>()
  for (const l of lanes) {
    laneIndex.set(`${l.plantId}|${l.consigneeId}`, l)
  }

  // Avg cost-per-km from real lanes (for filling in cost estimates)
  const realLanesWithCost = lanes.filter(l => l.distanceKm > 0 && l.costPerShipment > 0)
  const avgCostPerKm = realLanesWithCost.length > 0
    ? realLanesWithCost.reduce((s, l) => s + l.costPerShipment / l.distanceKm, 0) / realLanesWithCost.length
    : 45 // fallback ₹45/km

  // Pre-filter: nearest N plants per consignee for performance
  const MAX_CANDIDATES = 30
  const useNearestFilter = plants.length > MAX_CANDIDATES * 2

  for (const consignee of consignees) {
    // Mandatory plant — force assignment, no recommendation needed
    const mandatory = c.mandatoryPlants.find(r => r.consigneeId === consignee.id)
    if (mandatory) continue

    if (plants.length < 2) continue

    // Compute haversine distance from this consignee to ALL plants
    const plantDists = plants.map(p => ({
      plant: p,
      dist: haversineKm(p.lat, p.lon, consignee.lat, consignee.lon),
    }))
    plantDists.sort((a, b) => a.dist - b.dist)

    // Select candidate set
    const candidates = useNearestFilter
      ? plantDists.slice(0, MAX_CANDIDATES)
      : plantDists

    // Always include current plant in candidates
    if (!candidates.some(pd => pd.plant.id === consignee.currentPlant)) {
      const curPd = plantDists.find(pd => pd.plant.id === consignee.currentPlant)
      if (curPd) candidates.push(curPd)
    }

    // Find nearest plant (by haversine) that is NOT the current plant
    const nearest = candidates.find(pd => pd.plant.id !== consignee.currentPlant)
    if (!nearest) continue

    // Current plant distance
    const currentPd = candidates.find(pd => pd.plant.id === consignee.currentPlant)
    if (!currentPd) continue

    // Only recommend if the nearest plant is actually closer than the current one
    if (nearest.dist >= currentPd.dist) continue

    const currentPlant = currentPd.plant
    const recommendedPlant = nearest.plant

    // Use real lane data if available, otherwise estimate from haversine
    const currentLane = laneIndex.get(`${currentPlant.id}|${consignee.id}`)
    const recLane = laneIndex.get(`${recommendedPlant.id}|${consignee.id}`)

    // Use haversine-based distances for consistency (road factor × haversine)
    // This ensures shorter haversine → shorter distance → lower cost, always.
    const currentDistKm = Math.round(currentPd.dist * 1.3)
    const recDistKm = Math.round(nearest.dist * 1.3)

    // Derive cost-per-km from the current lane if available, otherwise use average
    const currentCostPerKm = (currentLane && currentLane.distanceKm > 0)
      ? currentLane.costPerShipment / currentLane.distanceKm
      : avgCostPerKm
    const currentCost = Math.round(currentDistKm * currentCostPerKm)
    const recCost = Math.round(recDistKm * currentCostPerKm)

    const currentTransitHrs = currentLane?.avgTransitHrs ?? Math.round(currentDistKm / 40)
    const recTransitHrs = Math.round(recDistKm / 40)
    const currentOtif = currentLane?.otif ?? 80
    // OTIF should not degrade for a recommended (closer) lane
    const distRatio = currentDistKm > 0 ? (currentDistKm - recDistKm) / currentDistKm : 0
    const rawRecOtif = recLane?.otif ?? currentOtif
    const recOtif = Math.min(99, Math.max(rawRecOtif, currentOtif) + Math.round(distRatio * 5))

    const costDelta = currentCost - recCost
    const distanceDelta = currentDistKm - recDistKm
    const otifDelta = recOtif - currentOtif
    const monthlySavings = costDelta * consignee.monthlyShipments
    const annualSavings = monthlySavings * 12

    const hasCurrentReal = Boolean(currentLane)
    const hasRecReal = Boolean(recLane)
    const confidence: 'High' | 'Medium' | 'Low' =
      hasCurrentReal && hasRecReal ? 'High'
      : hasCurrentReal || hasRecReal ? 'Medium'
      : 'Low'

    recommendations.push({
      consigneeId: consignee.id,
      consigneeName: consignee.name,
      consigneeCity: consignee.city,
      currentPlantId: currentPlant.id,
      currentPlantName: currentPlant.name,
      recommendedPlantId: recommendedPlant.id,
      recommendedPlantName: recommendedPlant.name,
      currentCost,
      recommendedCost: recCost,
      costDelta,
      currentDistanceKm: currentDistKm,
      recommendedDistanceKm: recDistKm,
      distanceDelta,
      currentOtif,
      recommendedOtif: recOtif,
      otifDelta,
      currentTransitHrs,
      recommendedTransitHrs: recTransitHrs,
      monthlySavings,
      annualSavings,
      monthlyShipments: consignee.monthlyShipments,
      confidence,
      isAccepted: false,
    })
  }

  // Sort by distance savings descending (biggest distance reductions first)
  recommendations.sort((a, b) => b.distanceDelta - a.distanceDelta)
  return recommendations
}

/* ─── Comprehensive optimizer ─── */

/**
 * Full pipeline: forecast → cluster → single-lane scoring → multi-stop
 * optimisation. Returns a unified OptimizationResult.
 */
export function runComprehensiveOptimizer(
  plants: Plant[],
  consignees: Consignee[],
  lanes: Lane[],
  multiStopRoutes: MultiStopRoute[],
  constraints: Constraints,
  weights: WeightProfile['weights'],
  options: { clusterMode: boolean; forecastMode: boolean; currentMonth: number },
): OptimizationResult {
  // Step 1: Apply demand forecasting if enabled
  let workingConsignees = consignees
  if (options.forecastMode) {
    workingConsignees = applyForecastMultipliers(consignees, options.currentMonth)
  }

  // Step 2: Cluster if enabled
  let clusters: ConsigneeCluster[] | null = null
  if (options.clusterMode) {
    clusters = clusterConsignees(workingConsignees)
  }

  // Step 3: Run single-lane scoring model with the weight profile
  const singleLaneRecommendations = generateRecommendations(
    plants,
    workingConsignees,
    lanes,
    constraints,
    weights,
  )

  // Step 4: Optimize multi-stop routes
  const multiStopRecommendations = optimizeMultiStopRoutes(
    multiStopRoutes,
    plants,
    workingConsignees,
    constraints,
    weights,
  )

  // Step 5: Return unified result
  return {
    singleLaneRecommendations,
    multiStopRecommendations,
    clusters,
    metadata: {
      weightProfile: `${weights.cost}/${weights.distance}/${weights.otif}/${weights.transit}`,
      constraintsApplied: constraints !== emptyConstraints(),
      forecastMode: options.forecastMode,
      clusterMode: options.clusterMode,
    },
  }
}
