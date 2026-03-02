# Deck.gl Setup Instructions

## Required Dependencies

To use the Journey Risk Dashboard, you need to install the following packages:

```bash
npm install @deck.gl/react @deck.gl/aggregation-layers @deck.gl/core @deck.gl/layers
npm install react-map-gl maplibre-gl
```

## MapLibre

MapLibre is used instead of Mapbox - it's open source and doesn't require an access token. The dashboard uses the default MapLibre demo style.

## Usage

The Journey Risk Dashboard is automatically integrated into the Journeys At-Risk page. Navigate to `/v10/journeys-at-risk` to see it.

## Features

- **HexagonLayer**: Clusters risky journeys geographically with elevation based on count
- **ScatterplotLayer**: Shows individual vehicle locations
- **Interactive Tooltips**: Hover over hexagons to see cluster details
- **Click to View**: Click a hexagon to see journeys in that cluster
- **Filters**: Filter by Transporter, Origin, and Destination
- **Bottom Table**: View all risky journeys in a sortable table

## API Endpoint

The dashboard expects an API endpoint at `/api/journey-risks` that returns:

```json
{
  "success": true,
  "data": [
    {
      "trip_id": "TRIP123",
      "transporter": "ABC Transport",
      "origin": "Mumbai",
      "destination": "Delhi",
      "current_location": {
        "lat": 19.0760,
        "lng": 72.8777
      },
      "eta_delta_minutes": 45,
      "primary_cause": "STOPPAGE",
      "current_state": "IN_TRANSIT"
    }
  ]
}
```
