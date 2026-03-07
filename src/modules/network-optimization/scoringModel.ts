import type { Plant, Consignee, Lane } from './mockData'
import type { Recommendation } from './types'

export interface Constraints {
  lockedConsignees?: Map<string, string> // consigneeId → plantId
  maxSlaHours?: number | null
}

export function generateRecommendations(
  plants: Plant[],
  consignees: Consignee[],
  lanes: Lane[],
  constraints?: Constraints,
): Recommendation[] {
  const recommendations: Recommendation[] = []
  const locked = constraints?.lockedConsignees
  const maxSla = constraints?.maxSlaHours

  for (const consignee of consignees) {
    // Skip locked consignees
    if (locked?.has(consignee.id)) continue

    const availableLanes = lanes.filter(l => l.consigneeId === consignee.id)
    if (availableLanes.length < 2) continue

    const currentLane = availableLanes.find(l => l.plantId === consignee.currentPlant)
    if (!currentLane) continue

    // Normalize each parameter to 0-1 across all lanes for this consignee
    const costs = availableLanes.map(l => l.costPerShipment)
    const distances = availableLanes.map(l => l.distanceKm)
    const transits = availableLanes.map(l => l.avgTransitHrs)
    const minCost = Math.min(...costs), maxCost = Math.max(...costs)
    const minDist = Math.min(...distances), maxDist = Math.max(...distances)
    const minTransit = Math.min(...transits), maxTransit = Math.max(...transits)

    const normalize = (val: number, min: number, max: number) =>
      max === min ? 0 : (val - min) / (max - min)

    // Score each lane — lower = better
    let bestLane = currentLane
    let bestScore = Infinity

    for (const lane of availableLanes) {
      // Skip lanes that exceed max SLA
      if (maxSla != null && lane.avgTransitHrs > maxSla) continue

      const normCost = normalize(lane.costPerShipment, minCost, maxCost)
      const normDist = normalize(lane.distanceKm, minDist, maxDist)
      const inverseOtif = 1 - lane.otif / 100
      const normTransit = normalize(lane.avgTransitHrs, minTransit, maxTransit)

      const score = 0.4 * normCost + 0.3 * normDist + 0.2 * inverseOtif + 0.1 * normTransit

      if (score < bestScore) {
        bestScore = score
        bestLane = lane
      }
    }

    // Only recommend if best plant differs from current
    if (bestLane.plantId === consignee.currentPlant) continue

    const currentPlant = plants.find(p => p.id === consignee.currentPlant)!
    const recommendedPlant = plants.find(p => p.id === bestLane.plantId)!

    const costDelta = currentLane.costPerShipment - bestLane.costPerShipment
    const distanceDelta = currentLane.distanceKm - bestLane.distanceKm
    const otifDelta = bestLane.otif - currentLane.otif
    const monthlySavings = costDelta * consignee.monthlyShipments
    const annualSavings = monthlySavings * 12

    const hasAllData = currentLane.costPerShipment > 0 && bestLane.costPerShipment > 0
      && currentLane.distanceKm > 0 && bestLane.distanceKm > 0
      && currentLane.otif > 0 && bestLane.otif > 0
    const confidence: 'High' | 'Medium' | 'Low' = hasAllData ? 'High' : 'Medium'

    recommendations.push({
      consigneeId: consignee.id,
      consigneeName: consignee.name,
      consigneeCity: consignee.city,
      currentPlantId: consignee.currentPlant,
      currentPlantName: currentPlant.name,
      recommendedPlantId: bestLane.plantId,
      recommendedPlantName: recommendedPlant.name,
      currentCost: currentLane.costPerShipment,
      recommendedCost: bestLane.costPerShipment,
      costDelta,
      currentDistanceKm: currentLane.distanceKm,
      recommendedDistanceKm: bestLane.distanceKm,
      distanceDelta,
      currentOtif: currentLane.otif,
      recommendedOtif: bestLane.otif,
      otifDelta,
      currentTransitHrs: currentLane.avgTransitHrs,
      recommendedTransitHrs: bestLane.avgTransitHrs,
      monthlySavings,
      annualSavings,
      monthlyShipments: consignee.monthlyShipments,
      confidence,
      isAccepted: false,
    })
  }

  // Sort by monthlySavings descending
  recommendations.sort((a, b) => b.monthlySavings - a.monthlySavings)
  return recommendations
}
