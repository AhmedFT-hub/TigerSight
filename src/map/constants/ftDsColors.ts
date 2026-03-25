// FT Design System Map Color Tokens
// Source of truth for ALL map colors. Zero custom values.

export const TRUCK_COLORS = {
  NORMAL_MOVING: [0, 109, 211, 255] as const, // neutral-700
  NORMAL_AT_STOP: [179, 217, 255, 255] as const, // neutral-200
  ALERT_MOVING: [209, 26, 26, 255] as const, // danger-600
  ALERT_AT_STOP: [255, 204, 204, 255] as const, // danger-200
  UNTRACKED_MOVING: [245, 124, 0, 255] as const, // warning-600
  UNTRACKED_AT_STOP: [255, 204, 153, 255] as const, // warning-200
} as const

export const STOP_COLORS = {
  ORIGIN: [0, 153, 77, 255] as const, // positive-600
  PICKUP: [222, 255, 231, 255] as const, // positive-100
  DROP: [221, 106, 0, 255] as const, // warning-700
  DESTINATION: [255, 237, 188, 255] as const, // warning-100
  VEH_CHANGE: [24, 144, 255, 255] as const, // neutral-500
  COMPLETED: [197, 202, 211, 255] as const, // primary-100
} as const

export const ROUTE_COLORS = {
  FORWARD_PLANNED: [77, 166, 255, 255] as const, // neutral-400
  FORWARD_ACTUAL: [0, 109, 211, 255] as const, // neutral-700
  RETURN_PLANNED: [255, 148, 77, 255] as const, // warning-400
  RETURN_ACTUAL: [221, 106, 0, 255] as const, // warning-700
  NOT_STARTED: [225, 226, 228, 255] as const, // tertiary-300
  COMPLETED: [197, 202, 211, 102] as const, // primary-100 @ 40% opacity
} as const

export const ALERT_COLORS = {
  ICON: [209, 26, 26, 255] as const, // danger-600 — ALL alerts
  BADGE_BG: [255, 234, 250, 255] as const, // danger-100
  GEOFENCE: [255, 204, 204, 255] as const, // danger-200
} as const

export const PING_COLORS = {
  GPS: [0, 41, 102, 255] as const, // neutral-900
  SIM: [128, 0, 0, 255] as const, // danger-900
  DRIVER_PHONE: [0, 77, 38, 255] as const, // positive-900
  PORTABLE_TRACKER: [122, 47, 0, 255] as const, // warning-900
  FASTAG: [73, 85, 106, 255] as const, // primary-600
} as const

// HeatmapLayer / HexagonLayer colorRange arrays (all from FT DS tokens)
export const HEATMAP_RANGES = {
  VEHICLES: [
    [179, 217, 255], // neutral-200
    [77, 166, 255], // neutral-400
    [24, 144, 255], // neutral-500
    [0, 109, 211], // neutral-700
  ],
  // Exception heatmap: yellow (low) → red (high)
  EXCEPTIONS: [
    [255, 255, 0],   // yellow — low intensity
    [255, 200, 0],   // yellow-orange
    [255, 120, 0],   // orange
    [255, 60, 0],    // red-orange
    [209, 26, 26],   // danger-600 — red, high intensity
  ],
  ORIGIN_DETENTION: [
    [222, 255, 231], // positive-100 (origin = green)
    [0, 153, 77], // positive-600
    [255, 204, 204], // danger-200
    [209, 26, 26], // danger-600 (severity = red)
  ],
  DEST_DETENTION: [
    [255, 237, 188], // warning-100 (destination = orange)
    [245, 124, 0], // warning-600
    [255, 204, 204], // danger-200
    [209, 26, 26], // danger-600 (severity = red)
  ],
} as const

export const ZOOM_THRESHOLD = 7
