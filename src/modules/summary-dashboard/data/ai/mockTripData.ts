/* ── Mock Trip Data for local testing ── */

import type { JourneyTrackingDetails, JourneyAlert } from '../liveVehicleService'

export const MOCK_TRACKING: JourneyTrackingDetails = {
  journeyId: 'JRN-abc12345-6789-0123-4567-890abcdef012',
  journeyStatus: 'IN_TRANSIT',
  vehicleNumber: 'MH04-GJ-1234',
  driverName: 'Rajesh Kumar',
  driverPhone: '+919876543210',
  transporterName: 'BlueDart Logistics',
  lastKnownLocation: 'Pune-Bangalore Highway, near Kolhapur',
  totalDistance: 842,
  distanceCovered: 367,
  delayMinutes: 47,
  eta: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
  sta: new Date(Date.now() + 7 * 3600 * 1000).toISOString(),
  pingSource: 'SIM',
  trackingStrength: 72,
  dropsCompleted: 1,
  totalDrops: 3,
  stops: [
    {
      journey_stop_type: 'origin',
      journey_stop_action: ['loading'],
      display_name: 'Mumbai Warehouse',
      branch_name: 'Mumbai Hub',
      branch_address_label: 'Mumbai, Maharashtra',
      branch_address: 'Plot 42, MIDC, Andheri East, Mumbai',
      company_name: 'Tata Consumer Products',
      phone_number: '+912228001234',
      point: { lat: 19.1136, lon: 72.8697 },
      ETA: null,
      sta: null,
      gate_in: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
      gate_out: new Date(Date.now() - 10 * 3600 * 1000).toISOString(),
      is_achieved: true,
      is_active_stop: false,
    },
    {
      journey_stop_type: 'via',
      journey_stop_action: ['unloading'],
      display_name: 'Kolhapur Depot',
      branch_name: 'Kolhapur',
      branch_address_label: 'Kolhapur, Maharashtra',
      branch_address: 'Station Road, Kolhapur',
      phone_number: null,
      point: { lat: 16.7050, lon: 74.2433 },
      ETA: new Date(Date.now() + 1 * 3600 * 1000).toISOString(),
      sta: new Date(Date.now() + 0.5 * 3600 * 1000).toISOString(),
      gate_in: null,
      gate_out: null,
      is_achieved: false,
      is_active_stop: true,
    },
    {
      journey_stop_type: 'via',
      journey_stop_action: ['unloading'],
      display_name: 'Hubli Warehouse',
      branch_name: 'Hubli',
      branch_address_label: 'Hubli, Karnataka',
      branch_address: 'Industrial Area, Hubli',
      phone_number: null,
      point: { lat: 15.3647, lon: 75.1240 },
      ETA: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
      sta: new Date(Date.now() + 3.5 * 3600 * 1000).toISOString(),
      gate_in: null,
      gate_out: null,
      is_achieved: false,
      is_active_stop: false,
    },
    {
      journey_stop_type: 'destination',
      journey_stop_action: ['unloading'],
      display_name: 'Bangalore Distribution Center',
      branch_name: 'Bangalore DC',
      branch_address_label: 'Bangalore, Karnataka',
      branch_address: 'Peenya Industrial Area, Bangalore',
      company_name: 'Tata Consumer Products',
      phone_number: '+918028001234',
      point: { lat: 12.9716, lon: 77.5946 },
      ETA: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
      sta: new Date(Date.now() + 7 * 3600 * 1000).toISOString(),
      gate_in: null,
      gate_out: null,
      is_achieved: false,
      is_active_stop: false,
    },
  ],
  plannedRoute: [
    { lat: 19.1136, lon: 72.8697, stopType: 'origin', name: 'Mumbai', isAchieved: true },
    { lat: 16.7050, lon: 74.2433, stopType: 'via', name: 'Kolhapur', isAchieved: false },
    { lat: 15.3647, lon: 75.1240, stopType: 'via', name: 'Hubli', isAchieved: false },
    { lat: 12.9716, lon: 77.5946, stopType: 'destination', name: 'Bangalore', isAchieved: false },
  ],
}

export const MOCK_ALERTS: JourneyAlert[] = [
  {
    alert_id: 'ALR-001',
    alert_name: 'long_stoppage',
    alert_status: 'IN_PROGRESS',
    alert_start_location: 'Near Satara, Maharashtra',
    alert_start_position: { lon: 74.0183, lat: 17.6805 },
    alert_current_location: 'Near Satara, Maharashtra',
    alert_duration: 95,
    alert_display_text: 'Vehicle halted for 1h 35m near Satara. Driver not responding to calls.',
    alert_start_time: new Date(Date.now() - 95 * 60 * 1000).toISOString(),
    alert_visualization_type: 'stoppage',
  },
  {
    alert_id: 'ALR-002',
    alert_name: 'transit_delay',
    alert_status: 'IN_PROGRESS',
    alert_start_location: 'Pune-Bangalore Highway',
    alert_start_position: { lon: 73.8567, lat: 18.5204 },
    alert_current_location: null,
    alert_duration: 47,
    alert_display_text: 'Running 47 minutes behind schedule.',
    alert_start_time: new Date(Date.now() - 47 * 60 * 1000).toISOString(),
    alert_visualization_type: 'delay',
  },
]

export const MOCK_POD = {
  total_pods: 3,
  pods_submitted: 1,
  pending_submission: 2,
}

/** Example prompt output (for documentation) */
export const EXAMPLE_PROMPT = `Analyze this trip and provide an operational summary:

TRIP OVERVIEW
Journey ID: JRN-abc12345-6789-0123-4567-890abcdef012
Status: IN_TRANSIT

VEHICLE
Number: MH04-GJ-1234

DRIVER
Name: Rajesh Kumar

ORIGIN
Mumbai, Maharashtra | Departed: 10 hours ago

DESTINATION
Bangalore, Karnataka | ETA: 8 hours from now | STA: 7 hours from now

VIA STOPS (2)
  1. Kolhapur, Maharashtra [Pending]
  2. Hubli, Karnataka [Pending]

PROGRESS
Distance: 367 km / 842 km (44%)
Drops: 1 / 3 completed
Last Location: Pune-Bangalore Highway, near Kolhapur

TRACKING
Strength: 72%
Source: SIM

ACTIVE ALERTS (2)
  - long_stoppage (1h 35m) at Near Satara, Maharashtra: Vehicle halted for 1h 35m near Satara. Driver not responding to calls.
  - transit_delay (47 min) at Pune-Bangalore Highway: Running 47 minutes behind schedule.

POD STATUS
Total: 3 | Submitted: 1 | Pending: 2`

/** Example API response (for documentation) */
export const EXAMPLE_RESPONSE = {
  summary: {
    tripSummary:
      'MH04-GJ-1234 is in transit from Mumbai to Bangalore (842 km), currently 44% complete with 367 km covered. The vehicle is delayed by 47 minutes with an active long stoppage near Satara lasting 1h 35m.',
    currentStatus:
      'Vehicle is halted near Satara, Maharashtra. Driver is not responding to calls. 2 of 3 drops are pending.',
    keyIssues: [
      'Long stoppage of 1h 35m near Satara — driver unresponsive',
      'Transit delay of 47 minutes against schedule',
      '2 of 3 PODs pending submission',
    ],
    nextMovement:
      'Once the stoppage is resolved, the vehicle should proceed to Kolhapur for the next drop.',
    riskLevel: 'HIGH',
  },
  generatedAt: '2026-03-05T14:30:00.000Z',
  cached: false,
}
