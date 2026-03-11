#!/usr/bin/env node
/**
 * Processes a Journeys CSV (with lat/lng columns) into a compact network master JSON
 * and uploads it to Vercel Blob keyed by orgId.
 *
 * CSV columns: journey_id, shipper_id, forward_total_distance_travelled,
 *              erp_distance, is_sta_breached, pickup_lat, pickup_lng,
 *              delivery_lat, delivery_lng
 *
 * Usage:
 *   node scripts/process-journeys-csv.mjs <csv-path> <org-id> [--dry-run]
 *
 * Requires BLOB_READ_WRITE_TOKEN env var (from Vercel Blob dashboard).
 */
import { createReadStream } from 'fs'
import { writeFile } from 'fs/promises'
import { createInterface } from 'readline'
import { put } from '@vercel/blob'

const [,, csvPath, orgId, ...flags] = process.argv
const dryRun = flags.includes('--dry-run')

if (!csvPath || !orgId) {
  console.error('Usage: node scripts/process-journeys-csv.mjs <csv-path> <org-id> [--dry-run]')
  process.exit(1)
}

if (!dryRun && !process.env.BLOB_READ_WRITE_TOKEN) {
  console.error('Error: BLOB_READ_WRITE_TOKEN env var required. Use --dry-run for local only.')
  process.exit(1)
}

console.log(`Processing CSV: ${csvPath}`)
console.log(`Org ID: ${orgId}`)
console.log(`Mode: ${dryRun ? 'DRY RUN' : 'UPLOAD to Vercel Blob'}`)
console.log()

// ── Reverse geocoding: nearest known city for a lat/lng ──

const CITIES = [
  // Major Indian cities + UltraTech plant locations
  ['Mumbai', 'Maharashtra', 19.076, 72.8777], ['Delhi', 'Delhi', 28.7041, 77.1025],
  ['Bangalore', 'Karnataka', 12.9716, 77.5946], ['Hyderabad', 'Telangana', 17.385, 78.4867],
  ['Ahmedabad', 'Gujarat', 23.0225, 72.5714], ['Chennai', 'Tamil Nadu', 13.0827, 80.2707],
  ['Kolkata', 'West Bengal', 22.5726, 88.3639], ['Pune', 'Maharashtra', 18.5204, 73.8567],
  ['Jaipur', 'Rajasthan', 26.9124, 75.7873], ['Lucknow', 'Uttar Pradesh', 26.8467, 80.9462],
  ['Nagpur', 'Maharashtra', 21.1458, 79.0882], ['Indore', 'Madhya Pradesh', 22.7196, 75.8577],
  ['Bhopal', 'Madhya Pradesh', 23.2599, 77.4126], ['Patna', 'Bihar', 25.6093, 85.1376],
  ['Vadodara', 'Gujarat', 22.3072, 73.1812], ['Ludhiana', 'Punjab', 30.9, 75.8573],
  ['Agra', 'Uttar Pradesh', 27.1767, 78.0081], ['Nashik', 'Maharashtra', 19.9975, 73.7898],
  ['Rajkot', 'Gujarat', 22.3039, 70.8022], ['Varanasi', 'Uttar Pradesh', 25.3176, 82.9739],
  ['Coimbatore', 'Tamil Nadu', 11.0168, 76.9558], ['Madurai', 'Tamil Nadu', 9.9252, 78.1198],
  ['Raipur', 'Chhattisgarh', 21.2514, 81.6296], ['Kota', 'Rajasthan', 25.2138, 75.8648],
  ['Chandigarh', 'Chandigarh', 30.7333, 76.7794], ['Guwahati', 'Assam', 26.1445, 91.7362],
  ['Jodhpur', 'Rajasthan', 26.2389, 73.0243], ['Udaipur', 'Rajasthan', 24.5854, 73.7125],
  ['Ajmer', 'Rajasthan', 26.4499, 74.6399], ['Bikaner', 'Rajasthan', 28.0229, 73.3119],
  ['Mysore', 'Karnataka', 12.2958, 76.6394], ['Mangalore', 'Karnataka', 12.9141, 74.856],
  ['Hubli', 'Karnataka', 15.3647, 75.124], ['Belgaum', 'Karnataka', 15.8497, 74.4977],
  ['Bellary', 'Karnataka', 15.1394, 76.9214], ['Gulbarga', 'Karnataka', 17.3297, 76.8343],
  ['Tumkur', 'Karnataka', 13.3379, 77.101], ['Shimoga', 'Karnataka', 13.9299, 75.5681],
  ['Davangere', 'Karnataka', 14.4644, 75.9218], ['Mandya', 'Karnataka', 12.5218, 76.8951],
  ['Hassan', 'Karnataka', 13.0033, 76.0961], ['Chitradurga', 'Karnataka', 14.2226, 76.3987],
  ['Raichur', 'Karnataka', 16.2076, 77.3463], ['Bidar', 'Karnataka', 17.9104, 77.5199],
  ['Dharwad', 'Karnataka', 15.4589, 75.0078], ['Udupi', 'Karnataka', 13.3409, 74.7421],
  ['Solapur', 'Maharashtra', 17.6599, 75.9064], ['Sangli', 'Maharashtra', 16.8524, 74.5815],
  ['Kolhapur', 'Maharashtra', 16.705, 74.2433], ['Satara', 'Maharashtra', 17.686, 74.0183],
  ['Jalgaon', 'Maharashtra', 21.0077, 75.5626], ['Nanded', 'Maharashtra', 19.1383, 77.321],
  ['Aurangabad', 'Maharashtra', 19.8762, 75.3433], ['Dhule', 'Maharashtra', 20.9042, 74.7749],
  ['Latur', 'Maharashtra', 18.3968, 76.5604], ['Osmanabad', 'Maharashtra', 18.186, 76.044],
  ['Beed', 'Maharashtra', 18.989, 75.7531],
  ['Vijayawada', 'Andhra Pradesh', 16.5062, 80.648], ['Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185],
  ['Guntur', 'Andhra Pradesh', 16.3067, 80.4365], ['Kurnool', 'Andhra Pradesh', 15.8281, 78.0373],
  ['Tirupati', 'Andhra Pradesh', 13.6288, 79.4192], ['Nellore', 'Andhra Pradesh', 14.4426, 79.9865],
  ['Kakinada', 'Andhra Pradesh', 16.9891, 82.2475],
  ['Bhubaneswar', 'Odisha', 20.2961, 85.8245], ['Rourkela', 'Odisha', 22.2604, 84.8536],
  ['Cuttack', 'Odisha', 20.4625, 85.8828], ['Sambalpur', 'Odisha', 21.4669, 83.9812],
  ['Ranchi', 'Jharkhand', 23.3441, 85.3096], ['Jamshedpur', 'Jharkhand', 22.8046, 86.2029],
  ['Dhanbad', 'Jharkhand', 23.7957, 86.4304], ['Bokaro', 'Jharkhand', 23.6693, 86.1511],
  ['Siliguri', 'West Bengal', 26.7271, 88.6393], ['Durgapur', 'West Bengal', 23.5204, 87.3119],
  ['Asansol', 'West Bengal', 23.6739, 86.9524], ['Kharagpur', 'West Bengal', 22.346, 87.232],
  ['Howrah', 'West Bengal', 22.5958, 88.2636], ['Bardhaman', 'West Bengal', 23.2324, 87.8615],
  ['Gwalior', 'Madhya Pradesh', 26.2183, 78.1828], ['Jabalpur', 'Madhya Pradesh', 23.1815, 79.9864],
  ['Ujjain', 'Madhya Pradesh', 23.1765, 75.7885], ['Satna', 'Madhya Pradesh', 24.5979, 80.8322],
  ['Rewa', 'Madhya Pradesh', 24.5373, 81.3042],
  ['Dehradun', 'Uttarakhand', 30.3165, 78.0322], ['Haridwar', 'Uttarakhand', 29.9457, 78.1642],
  ['Roorkee', 'Uttarakhand', 29.8543, 77.888],
  ['Amritsar', 'Punjab', 31.634, 74.8723], ['Patiala', 'Punjab', 30.3398, 76.3869],
  ['Jalandhar', 'Punjab', 31.326, 75.5762],
  ['Gorakhpur', 'Uttar Pradesh', 26.7606, 83.3732], ['Allahabad', 'Uttar Pradesh', 25.4358, 81.8463],
  ['Kanpur', 'Uttar Pradesh', 26.4499, 80.3319], ['Bareilly', 'Uttar Pradesh', 28.367, 79.4304],
  ['Meerut', 'Uttar Pradesh', 28.9845, 77.7064], ['Mathura', 'Uttar Pradesh', 27.4924, 77.6737],
  ['Aligarh', 'Uttar Pradesh', 27.8974, 78.088], ['Moradabad', 'Uttar Pradesh', 28.8389, 78.7738],
  ['Saharanpur', 'Uttar Pradesh', 29.964, 77.5461],
  ['Goa', 'Goa', 15.2993, 74.124], ['Panaji', 'Goa', 15.4909, 73.8278],
  ['Salem', 'Tamil Nadu', 11.6643, 78.146], ['Erode', 'Tamil Nadu', 11.341, 77.7172],
  ['Tiruchirappalli', 'Tamil Nadu', 10.7905, 78.7047], ['Tiruppur', 'Tamil Nadu', 11.1085, 77.3411],
  ['Vellore', 'Tamil Nadu', 12.9165, 79.1325],
  ['Kochi', 'Kerala', 9.9312, 76.2673], ['Thiruvananthapuram', 'Kerala', 8.5241, 76.9366],
  ['Kozhikode', 'Kerala', 11.2588, 75.7804], ['Thrissur', 'Kerala', 10.5276, 76.2144],
  // Additional smaller towns for UltraTech coverage
  ['Chittorgarh', 'Rajasthan', 24.8887, 74.6269], ['Bhilwara', 'Rajasthan', 25.3407, 74.6313],
  ['Pali', 'Rajasthan', 25.7711, 73.3234], ['Sikar', 'Rajasthan', 27.6094, 75.1399],
  ['Nagaur', 'Rajasthan', 27.202, 73.7256], ['Barmer', 'Rajasthan', 25.7521, 71.3967],
  ['Tonk', 'Rajasthan', 26.1665, 75.789], ['Alwar', 'Rajasthan', 27.5529, 76.6346],
  ['Bharatpur', 'Rajasthan', 27.217, 77.49], ['Sawai Madhopur', 'Rajasthan', 26.0233, 76.3444],
  ['Bundi', 'Rajasthan', 25.4305, 75.6499], ['Jhalawar', 'Rajasthan', 24.5964, 76.1652],
  ['Sirohi', 'Rajasthan', 24.8871, 72.8606], ['Banswara', 'Rajasthan', 23.5469, 74.4437],
  ['Dungarpur', 'Rajasthan', 23.8438, 73.7145], ['Pratapgarh', 'Rajasthan', 24.0318, 74.7814],
  ['Nimbahera', 'Rajasthan', 24.62, 74.68], ['Churu', 'Rajasthan', 28.2951, 74.9637],
  ['Jhunjhunu', 'Rajasthan', 28.1289, 75.3983],
  ['Bijapur', 'Karnataka', 16.8302, 75.71], ['Gadag', 'Karnataka', 15.4315, 75.6355],
  ['Koppal', 'Karnataka', 15.3518, 76.1545], ['Hospet', 'Karnataka', 15.2689, 76.3909],
  ['Yadgir', 'Karnataka', 16.77, 77.138], ['Chikodi', 'Karnataka', 16.4292, 74.5847],
  ['Nipani', 'Karnataka', 16.3982, 74.3839], ['Athni', 'Karnataka', 16.7267, 75.0666],
  ['Bagalkot', 'Karnataka', 16.1691, 75.6615], ['Haveri', 'Karnataka', 14.7951, 75.3991],
  ['Sindhanur', 'Karnataka', 15.7689, 76.7567], ['Gangavati', 'Karnataka', 15.4316, 76.5319],
  ['Ranibennur', 'Karnataka', 14.6242, 75.6306],
  ['Muzaffarpur', 'Bihar', 26.1209, 85.3647], ['Gaya', 'Bihar', 24.7955, 85.0002],
  ['Bhagalpur', 'Bihar', 25.2425, 86.9842], ['Darbhanga', 'Bihar', 26.1542, 85.8918],
  ['Purnia', 'Bihar', 25.7771, 87.4753], ['Begusarai', 'Bihar', 25.4182, 86.1272],
  ['Korba', 'Chhattisgarh', 22.3595, 82.7501], ['Bilaspur', 'Chhattisgarh', 22.0797, 82.1391],
  ['Durg', 'Chhattisgarh', 21.1904, 81.2849],
  ['Warangal', 'Telangana', 17.9784, 79.5941], ['Karimnagar', 'Telangana', 18.4386, 79.1288],
  ['Nizamabad', 'Telangana', 18.6725, 78.0941], ['Khammam', 'Telangana', 17.2473, 80.1514],
  ['Nalgonda', 'Telangana', 17.0575, 79.2671],
]

/** Haversine distance in km */
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Find nearest known city to a lat/lng */
function reverseGeocode(lat, lng) {
  let bestDist = Infinity, bestCity = null
  for (const [name, state, clat, clng] of CITIES) {
    const d = haversineKm(lat, lng, clat, clng)
    if (d < bestDist) { bestDist = d; bestCity = { name, state, dist: d } }
  }
  return bestCity
}

// ── Parse CSV ──

function parseCSVLine(line) {
  const fields = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { current += '"'; i++ }
      else if (ch === '"') inQuotes = false
      else current += ch
    } else {
      if (ch === '"') inQuotes = true
      else if (ch === ',') { fields.push(current); current = '' }
      else current += ch
    }
  }
  fields.push(current)
  return fields
}

// ── Main ──

/**
 * Group origins (pickup) at 1-decimal precision (~11km grid) for distinct plant locations.
 * Group destinations (delivery) at 2-decimal precision (~1km grid) for detailed consignee resolution.
 * Each unique pickup→delivery grid pair becomes a lane.
 */
const ORIGIN_PRECISION = 1 // 1 decimal ≈ 11km grid for plants
const DEST_PRECISION = 2   // 2 decimals ≈ 1km grid for consignees

const originsMap = new Map()
const destsMap = new Map()
const odPairs = new Map()
let headers = null, totalRows = 0, usableRows = 0, skippedNoCoords = 0

const rl = createInterface({
  input: createReadStream(csvPath, { encoding: 'utf-8' }),
  crlfDelay: Infinity,
})

for await (const line of rl) {
  if (!headers) { headers = parseCSVLine(line); continue }
  totalRows++
  if (totalRows % 50000 === 0) process.stdout.write(`\r  Processed ${totalRows.toLocaleString()} rows...`)

  const fields = parseCSVLine(line)
  const get = (col) => {
    const idx = headers.indexOf(col)
    if (idx < 0 || idx >= fields.length) return null
    const v = fields[idx].trim()
    return (!v || v === 'null' || v === 'NULL') ? null : v
  }

  const pickupLat = parseFloat(get('pickup_lat') || '')
  const pickupLng = parseFloat(get('pickup_lng') || '')
  const deliveryLat = parseFloat(get('delivery_lat') || '')
  const deliveryLng = parseFloat(get('delivery_lng') || '')

  if (isNaN(pickupLat) || isNaN(pickupLng) || isNaN(deliveryLat) || isNaN(deliveryLng)) {
    skippedNoCoords++
    continue
  }
  // Skip obviously invalid coords
  if (pickupLat < 6 || pickupLat > 38 || pickupLng < 68 || pickupLng > 98) { skippedNoCoords++; continue }
  if (deliveryLat < 6 || deliveryLat > 38 || deliveryLng < 68 || deliveryLng > 98) { skippedNoCoords++; continue }

  const fwdDist = parseFloat(get('forward_total_distance_travelled') || '0')
  const erpDist = parseFloat(get('erp_distance') || '0')
  const havDist = haversineKm(pickupLat, pickupLng, deliveryLat, deliveryLng)
  // Prefer erp_distance (99% available, median 1.31x haversine).
  // Use fwd_distance only if erp is missing AND fwd is within 3x haversine (sanity check).
  // Final fallback: haversine * 1.3 (road approximation).
  let distance = 0
  if (erpDist > 0) {
    distance = erpDist
  } else if (fwdDist > 0 && havDist > 0 && fwdDist / havDist < 3) {
    distance = fwdDist
  } else if (havDist > 0) {
    distance = Math.round(havDist * 1.3)
  }
  const isStaBreached = get('is_sta_breached')

  // Group origins and destinations by lat/lng grid
  const oKey = `${pickupLat.toFixed(ORIGIN_PRECISION)},${pickupLng.toFixed(ORIGIN_PRECISION)}`
  const dKey = `${deliveryLat.toFixed(DEST_PRECISION)},${deliveryLng.toFixed(DEST_PRECISION)}`

  usableRows++

  // Accumulate origin
  if (!originsMap.has(oKey)) {
    originsMap.set(oKey, { lat: pickupLat, lng: pickupLng, totalJourneys: 0, destKeys: new Set(), lats: [], lngs: [] })
  }
  const origin = originsMap.get(oKey)
  origin.totalJourneys++
  origin.destKeys.add(dKey)
  origin.lats.push(pickupLat)
  origin.lngs.push(pickupLng)

  // Accumulate destination
  if (!destsMap.has(dKey)) {
    destsMap.set(dKey, { lat: deliveryLat, lng: deliveryLng, totalJourneys: 0, originCounts: new Map(), lats: [], lngs: [] })
  }
  const dest = destsMap.get(dKey)
  dest.totalJourneys++
  dest.originCounts.set(oKey, (dest.originCounts.get(oKey) || 0) + 1)
  dest.lats.push(deliveryLat)
  dest.lngs.push(deliveryLng)

  // Accumulate OD pair
  const pairKey = `${oKey}|${dKey}`
  if (!odPairs.has(pairKey)) {
    odPairs.set(pairKey, { count: 0, onTimeCount: 0, distances: [], originKey: oKey, destKey: dKey })
  }
  const pair = odPairs.get(pairKey)
  pair.count++
  if (distance > 0) pair.distances.push(distance)
  // OTIF from is_sta_breached: false = on-time, true = breached, null = unknown (treat as on-time)
  if (isStaBreached !== 'true') pair.onTimeCount++
}

console.log(`\n  Total rows: ${totalRows.toLocaleString()}`)
console.log(`  Usable rows: ${usableRows.toLocaleString()}`)
console.log(`  Skipped (bad coords): ${skippedNoCoords.toLocaleString()}`)
console.log(`  Unique origins (grid): ${originsMap.size}`)
console.log(`  Unique destinations (grid): ${destsMap.size}`)
console.log(`  Unique OD pairs: ${odPairs.size}`)

// ── Build Plants (use centroid of grouped points) ──
const plantEntries = Array.from(originsMap.entries()).sort((a, b) => b[1].totalJourneys - a[1].totalJourneys)
const originToPlantId = new Map()

const plants = plantEntries.map(([key, o], i) => {
  originToPlantId.set(key, `P${i + 1}`)
  const avgLat = o.lats.reduce((a, b) => a + b, 0) / o.lats.length
  const avgLng = o.lngs.reduce((a, b) => a + b, 0) / o.lngs.length
  const geo = reverseGeocode(avgLat, avgLng)
  return {
    id: `P${i + 1}`,
    name: geo ? geo.name : `Plant ${i + 1}`,
    city: geo ? geo.name : '',
    state: geo ? geo.state : '',
    lat: Math.round(avgLat * 10000) / 10000,
    lon: Math.round(avgLng * 10000) / 10000,
    monthlyVolume: o.totalJourneys,
  }
})

console.log(`\n  Plants: ${plants.length} (top 5: ${plants.slice(0, 5).map(p => `${p.name}:${p.monthlyVolume}`).join(', ')})`)

// ── Build Consignees ──
const destEntries = Array.from(destsMap.entries()).sort((a, b) => b[1].totalJourneys - a[1].totalJourneys)
const destToConsigneeId = new Map()

const consignees = destEntries.map(([dKey, d], i) => {
  destToConsigneeId.set(dKey, `C${i + 1}`)
  let bestOriginKey = '', maxCount = 0
  for (const [ok, cnt] of d.originCounts) {
    if (cnt > maxCount) { maxCount = cnt; bestOriginKey = ok }
  }
  const plantId = originToPlantId.get(bestOriginKey) || 'P1'
  const avgLat = d.lats.reduce((a, b) => a + b, 0) / d.lats.length
  const avgLng = d.lngs.reduce((a, b) => a + b, 0) / d.lngs.length
  const geo = reverseGeocode(avgLat, avgLng)
  return {
    id: `C${i + 1}`,
    name: geo ? geo.name : `Dest ${i + 1}`,
    city: geo ? geo.name : '',
    state: geo ? geo.state : '',
    pincode: '',
    lat: Math.round(avgLat * 10000) / 10000,
    lon: Math.round(avgLng * 10000) / 10000,
    currentPlant: plantId,
    monthlyShipments: d.totalJourneys,
  }
})

console.log(`  Consignees: ${consignees.length}`)

// ── Build Lanes ──
const lanes = []
for (const pair of odPairs.values()) {
  const plantId = originToPlantId.get(pair.originKey)
  const consigneeId = destToConsigneeId.get(pair.destKey)
  if (!plantId || !consigneeId) continue
  const avgDist = pair.distances.length > 0
    ? Math.round(pair.distances.reduce((a, b) => a + b, 0) / pair.distances.length) : 0
  const otif = pair.count > 0 ? Math.round(pair.onTimeCount / pair.count * 100) : 80
  lanes.push({ plantId, consigneeId, volume: pair.count, distanceKm: avgDist, otif })
}

console.log(`  Lanes: ${lanes.length}`)

// OTIF stats
let totalOnTime = 0, totalJ = 0
for (const p of odPairs.values()) { totalOnTime += p.onTimeCount; totalJ += p.count }
console.log(`  Overall OTIF: ${totalJ > 0 ? Math.round(totalOnTime / totalJ * 100) : 0}% (${totalOnTime}/${totalJ})`)

// ── Output ──
const master = { orgId, generatedAt: new Date().toISOString(), sourceRows: totalRows, plants, consignees, lanes }
const json = JSON.stringify(master)
const sizeMB = (Buffer.byteLength(json) / 1024 / 1024).toFixed(2)
console.log(`\nJSON size: ${sizeMB} MB`)

const localPath = `network-master-${orgId}.json`
await writeFile(localPath, json)
console.log(`Saved locally: ${localPath}`)

if (!dryRun) {
  console.log(`Uploading to Vercel Blob...`)
  const blob = await put(`network-master/${orgId}.json`, json, {
    access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true,
  })
  console.log(`Uploaded! URL: ${blob.url}`)
} else {
  console.log('Dry run complete.')
}
