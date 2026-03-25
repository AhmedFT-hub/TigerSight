/* ── AI Trip Intelligence Types ── */

export interface TripIntelligence {
  overview: string
  findings: string
  diagnosis: string
  risk: string
  nextMovement: string
  recommendation: string
}

export interface TripIntelligenceResponse {
  intelligence: TripIntelligence
  generatedAt: string
  cached: boolean
}

/* ── Legacy types kept for backward compatibility ── */

export interface ParsedTripData {
  overview: {
    journeyId: string
    journeyStatus: string
  }
  vehicle: {
    vehicleNumber: string
  }
  driver: {
    driverName: string | null
    driverPhone: string | null
  }
  location: {
    lastKnownLocation: string | null
  }
  distance: {
    totalDistance: number
    distanceCovered: number
  }
  stops: ParsedStop[]
  progress: {
    totalDrops: number
    dropsCompleted: number
  }
  tracking: {
    trackingStrength: number | null
    source: string | null
  }
  alerts: ParsedAlert[]
  pod: ParsedPOD | null
}

export interface ParsedStop {
  type: 'origin' | 'via' | 'destination'
  name: string | null
  isAchieved: boolean
  eta: string | null
  sta: string | null
  gateIn: string | null
  gateOut: string | null
}

export interface ParsedAlert {
  alertName: string
  displayText: string | null
  status: string
  duration: number
  location: string | null
}

export interface ParsedPOD {
  totalPods: number
  podsSubmitted: number
  pendingSubmission: number
}

export interface TripAISummary {
  tripSummary: string
  currentStatus: string
  keyIssues: string[]
  nextMovement: string
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH'
}

export interface TripSummaryResponse {
  summary: TripAISummary
  generatedAt: string
  cached: boolean
}
