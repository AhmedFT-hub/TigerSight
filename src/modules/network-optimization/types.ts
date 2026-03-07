export interface Recommendation {
  consigneeId: string
  consigneeName: string
  consigneeCity: string
  currentPlantId: string
  currentPlantName: string
  recommendedPlantId: string
  recommendedPlantName: string
  currentCost: number
  recommendedCost: number
  costDelta: number
  currentDistanceKm: number
  recommendedDistanceKm: number
  distanceDelta: number
  currentOtif: number
  recommendedOtif: number
  otifDelta: number
  currentTransitHrs: number
  recommendedTransitHrs: number
  monthlySavings: number
  annualSavings: number
  monthlyShipments: number
  confidence: 'High' | 'Medium' | 'Low'
  isAccepted: boolean
}
