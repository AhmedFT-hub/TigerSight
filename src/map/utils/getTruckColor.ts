import { TRUCK_COLORS } from '../constants/ftDsColors'

export interface Journey {
  hasActiveAlert: boolean
  isTracking: boolean
  isMoving: boolean
}

export function getTruckColor(journey: Journey): [number, number, number, number] {
  const { hasActiveAlert, isTracking, isMoving } = journey

  if (!isTracking) {
    return isMoving ? [...TRUCK_COLORS.UNTRACKED_MOVING] : [...TRUCK_COLORS.UNTRACKED_AT_STOP]
  }

  if (hasActiveAlert) {
    return isMoving ? [...TRUCK_COLORS.ALERT_MOVING] : [...TRUCK_COLORS.ALERT_AT_STOP]
  }

  return isMoving ? [...TRUCK_COLORS.NORMAL_MOVING] : [...TRUCK_COLORS.NORMAL_AT_STOP]
}
