## Learned User Preferences

## Learned Workspace Facts

- Summary-dashboard `AppHeader` wraps the FT design-system header as `FTAppHeader`; use `glass={false}` when the bar should be solid `--bg-secondary`. Leaving glass enabled follows global theme-glass (translucent oklab-style backdrop).
- Exception console map view: with the right rail open, columns are 25% / 50% / 25% (`GRID_THREE_COL`); sidebar-only + map uses 25% + `1fr` remainder (`GRID_TWO_COL` in `ExceptionCommandConsole.tsx`).
- Journey-status colors for the exception map (deck.gl layers) and Live View vehicle-status doughnut plus stacked bars (branches, transporters, routes, consignees) live in `transitStatusColors.ts` (`TRANSIT_STATUS_COLORS`, `transitStatusChartRgb`); change that module to keep map and charts aligned.
- Exception map basemap: Carto `light_all` in light theme, `dark_all` when dark or night; dark and night share the same tiles. A former `html.dark` blue multiply overlay on the map made the basemap diverge from near-black UI—avoid reintroducing it. Vehicle dots can still render red when a `transit_delay` alert overrides the status color.
