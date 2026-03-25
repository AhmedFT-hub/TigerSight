/* ── Trip Data Parser — extracts structured fields for LLM prompt ── */

import type { JourneyTrackingDetails, JourneyAlert } from '../liveVehicleService'
import type { ParsedTripData, ParsedStop, ParsedAlert, ParsedPOD } from './types'

export function parseTripData(
  tracking: JourneyTrackingDetails,
  alerts: JourneyAlert[],
  podData?: { total_pods: number; pods_submitted: number; pending_submission: number } | null,
): ParsedTripData {
  const stops: ParsedStop[] = tracking.stops.map(s => ({
    type: s.journey_stop_type as 'origin' | 'via' | 'destination',
    name: s.branch_address_label || s.display_name || s.branch_name,
    isAchieved: s.is_achieved,
    eta: s.ETA,
    sta: s.sta,
    gateIn: s.gate_in,
    gateOut: s.gate_out,
  }))

  const parsedAlerts: ParsedAlert[] = alerts.map(a => ({
    alertName: a.alert_name,
    displayText: a.alert_display_text,
    status: a.alert_status,
    duration: a.alert_duration,
    location: a.alert_start_location,
  }))

  const pod: ParsedPOD | null = podData
    ? {
        totalPods: podData.total_pods,
        podsSubmitted: podData.pods_submitted,
        pendingSubmission: podData.pending_submission,
      }
    : null

  return {
    overview: {
      journeyId: tracking.journeyId,
      journeyStatus: tracking.journeyStatus,
    },
    vehicle: {
      vehicleNumber: tracking.vehicleNumber,
    },
    driver: {
      driverName: tracking.driverName,
      driverPhone: tracking.driverPhone,
    },
    location: {
      lastKnownLocation: tracking.lastKnownLocation,
    },
    distance: {
      totalDistance: tracking.totalDistance,
      distanceCovered: tracking.distanceCovered,
    },
    stops,
    progress: {
      totalDrops: tracking.totalDrops,
      dropsCompleted: tracking.dropsCompleted,
    },
    tracking: {
      trackingStrength: tracking.trackingStrength,
      source: tracking.pingSource,
    },
    alerts: parsedAlerts,
    pod,
  }
}
