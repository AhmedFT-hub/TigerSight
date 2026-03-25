import { useState, useCallback } from 'react'
import { ZOOM_THRESHOLD } from '../constants/ftDsColors'

export function useZoomLayerSwitch(initialZoom?: number) {
  const [currentZoom, setCurrentZoom] = useState(initialZoom ?? 5)

  const onViewStateChange = useCallback(({ viewState }: { viewState: { zoom: number } }) => {
    setCurrentZoom(viewState.zoom)
  }, [])

  const isZoomed = currentZoom >= ZOOM_THRESHOLD

  return {
    currentZoom,
    onViewStateChange,
    showHeatmap: !isZoomed,
    showScatter: isZoomed,
    showHexFlat: !isZoomed,
    showHexExtruded: isZoomed,
  }
}
