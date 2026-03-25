// Use FT DS tokens only — rotate across families for distinct slice values
const SLICE_PALETTE = [
  [0, 109, 211, 255], // neutral-700
  [221, 106, 0, 255], // warning-700
  [0, 153, 77, 255], // positive-600
  [209, 26, 26, 255], // danger-600
  [24, 144, 255, 255], // neutral-500
  [245, 124, 0, 255], // warning-600
  [73, 85, 106, 255], // primary-600
  [77, 166, 255, 255], // neutral-400
] as const

const sliceColorMap = new Map<string, readonly number[]>()

export function getSliceColor(
  item: { [key: string]: unknown },
  sliceDimension: 'transporter' | 'consignee' | 'route'
): readonly number[] {
  const key = String(item[sliceDimension] ?? '')
  if (!sliceColorMap.has(key)) {
    sliceColorMap.set(key, SLICE_PALETTE[sliceColorMap.size % SLICE_PALETTE.length])
  }
  return sliceColorMap.get(key)!
}
