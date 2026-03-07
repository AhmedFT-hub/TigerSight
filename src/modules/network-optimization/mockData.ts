export interface Plant {
  id: string
  name: string
  lat: number
  lon: number
  monthlyVolume: number
  utilization: number
  state: string
}

export interface Consignee {
  id: string
  name: string
  lat: number
  lon: number
  city: string
  pincode: string
  currentPlant: string
  monthlyShipments: number
  demandTons: number
}

export interface Lane {
  plantId: string
  consigneeId: string
  distanceKm: number
  avgTransitHrs: number
  otif: number
  costPerShipment: number
}

export const PLANTS: Plant[] = [
  { id: "P1", name: "Pune Plant", lat: 18.5204, lon: 73.8567, monthlyVolume: 2420, utilization: 81, state: "Maharashtra" },
  { id: "P2", name: "Chennai Plant", lat: 13.0827, lon: 80.2707, monthlyVolume: 1850, utilization: 67, state: "Tamil Nadu" },
  { id: "P3", name: "Delhi Plant", lat: 28.7041, lon: 77.1025, monthlyVolume: 3100, utilization: 89, state: "Delhi" },
]

export const CONSIGNEES: Consignee[] = [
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
]

export const LANES: Lane[] = [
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
]
