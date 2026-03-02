# Journey Risks API Curl Command

## Endpoint
`GET /api/journey-snapshot/v1/journeys/count`

## Curl Command

```bash
curl --location 'https://api.freighttiger.com/api/journey-snapshot/v1/journeys/count?page=1&size=100&entity_type=CNR&journey_status=IN_TRANSIT&start_time_utc=2026-01-04+18:30:00&end_time_utc=2026-02-04+18:29:59&journey_direction=outbound&journey_stop_type=source&sort[sort_by]=created_at&sort[sort_by_order]=DESC&milestones[]=PLANNED&milestones[]=BEFORE_ORIGIN&milestones[]=AT_ORIGIN&milestones[]=IN_TRANSIT&milestones[]=AT_DESTINATION&milestones[]=IN_RETURN&milestones[]=AFTER_DESTINATION&milestones[]=CLOSED&active_alerts[]=detention_origin&active_alerts[]=long_stoppage&active_alerts[]=route_deviation&active_alerts[]=eway_bill&alert_names[]=detention_origin&alert_names[]=long_stoppage&alert_names[]=route_deviation&alert_names[]=eway_bill&active_analytics[]=delay_in_minutes&active_analytics[]=expected_arrival' \
--header 'Accept: application/json' \
--header 'Authorization: Bearer YOUR_ACCESS_TOKEN_HERE' \
--header 'X-FT-ORGID: YOUR_ORG_ID_HERE' \
--header 'X-FT-USERID: YOUR_USER_ID_HERE'
```

## Query Parameters

- `page=1` - Page number
- `size=100` - Number of results (increased from 20 to get more journeys)
- `entity_type=CNR` - Entity type (Consignor)
- `journey_status=IN_TRANSIT` - Filter for journeys in transit
- `start_time_utc=YYYY-MM-DD+HH:MM:SS` - Start date (format: `2026-01-04+18:30:00`)
- `end_time_utc=YYYY-MM-DD+HH:MM:SS` - End date (format: `2026-02-04+18:29:59`)
- `journey_direction=outbound` - Journey direction
- `journey_stop_type=source` - Stop type
- `sort[sort_by]=created_at` - Sort field
- `sort[sort_by_order]=DESC` - Sort order
- `milestones[]=PLANNED` - Include planned milestones
- `milestones[]=BEFORE_ORIGIN` - Include before origin milestones
- `milestones[]=AT_ORIGIN` - Include at origin milestones
- `milestones[]=IN_TRANSIT` - Include in transit milestones
- `milestones[]=AT_DESTINATION` - Include at destination milestones
- `milestones[]=IN_RETURN` - Include return journey milestones
- `milestones[]=AFTER_DESTINATION` - Include after destination milestones
- `milestones[]=CLOSED` - Include closed milestones
- `active_alerts[]=detention_origin` - Filter for detention at origin alerts
- `active_alerts[]=long_stoppage` - Filter for long stoppage alerts
- `active_alerts[]=route_deviation` - Filter for route deviation alerts
- `active_alerts[]=eway_bill` - Filter for eway bill alerts
- `alert_names[]=detention_origin` - Alert names (for search endpoint compatibility)
- `alert_names[]=long_stoppage` - Alert names
- `alert_names[]=route_deviation` - Alert names
- `alert_names[]=eway_bill` - Alert names
- `active_analytics[]=delay_in_minutes` - Include delay analytics
- `active_analytics[]=expected_arrival` - Include expected arrival analytics

## Optional Filters

- `consignor_fteid=LOCATION_ID` - Filter by location/consignor (if `globalFilters.locationId` is set)
- `transporter_fteid=TRANSPORTER_ID` - Filter by transporter (if `globalFilters.transporterId` is set)
- `consignee_fteid=CONSIGNEE_ID` - Filter by consignee (if `globalFilters.consigneeId` is set)

## Headers

- `Accept: application/json` - Required
- `Authorization: Bearer <token>` - Required (access token from TokenManager)
- `X-FT-ORGID: <org_id>` - Required (organization ID from user context)
- `X-FT-USERID: <user_id>` - Required (user ID from user context)

## Response Structure

The API returns aggregated count data by milestone with alerts and analytics:

```json
{
  "success": true,
  "data": {
    "milestone": {
      "IN_TRANSIT": {
        "count": 10,
        "alerts": {
          "long_stoppage": { "count": 5 },
          "route_deviation": { "count": 2 },
          "eway_bill": { "count": 1 }
        },
        "analytics": {
          "delay_in_minutes": {
            "count": 8,
            "time_bucket": {
              "0-6h": 3,
              "6-12h": 2,
              "12h": 3
            }
          }
        }
      }
    }
  }
}
```

## Note

This endpoint returns **aggregated count data**, not individual journeys with locations. The code transforms this count data into individual risk entries with randomly generated locations within India as a fallback. For actual journey locations, you would need to use the `/search` endpoint instead, but that endpoint may not return data in the expected format.
