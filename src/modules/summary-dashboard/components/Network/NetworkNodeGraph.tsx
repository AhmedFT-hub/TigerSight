import { useState, useCallback, useEffect, useRef, useMemo } from 'react'

export interface NodeGraphConsignee {
  id: string
  name: string
  journeyCount: number
  delayedCount: number
}

interface NetworkNodeGraphProps {
  facilityName: string
  facilityId: string
  inboundNodes?: NodeGraphConsignee[]
  outboundNodes?: NodeGraphConsignee[]
  consignees?: NodeGraphConsignee[]
  direction?: 'outbound' | 'inbound'
  onNodeClick?: (consigneeId: string) => void
  selectedConsigneeId?: string | null
}

/* ── SVG icon paths for orbital nodes ── */
const NODE_ICONS: Record<string, string> = {
  warehouse: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6',
  store: 'M3 9l9-4 9 4v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9zM9 22V12h6v10',
  truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7V8zM5.5 18.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18.5 18.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  box: 'M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12',
  user: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 3a4 4 0 100 8 4 4 0 000-8z',
  map: 'M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z M8 2v16 M16 6v16',
}

// Cycle icons for variety
const ICON_KEYS = ['warehouse', 'store', 'box', 'user', 'truck', 'map']

const T = {
  bg: 'var(--bg-primary)',
  bgElevated: 'color-mix(in srgb, var(--bg-secondary) 82%, var(--bg-primary))',
  bgOverlay: 'color-mix(in srgb, var(--bg-primary) 88%, transparent)',
  bgOverlayStrong: 'color-mix(in srgb, var(--bg-primary) 94%, transparent)',
  border: 'var(--border-primary)',
  borderSoft: 'color-mix(in srgb, var(--border-primary) 60%, transparent)',
  borderSubtle: 'color-mix(in srgb, var(--border-primary) 32%, transparent)',
  text: 'var(--primary)',
  textSecondary: 'var(--secondary)',
  textTertiary: 'var(--tertiary)',
  accent: 'var(--primary)',
  accentSoft: 'color-mix(in srgb, var(--primary) 16%, transparent)',
  accentGlow: 'color-mix(in srgb, var(--primary) 28%, transparent)',
  success: 'var(--color-positive)',
  successSoft: 'color-mix(in srgb, var(--color-positive) 16%, transparent)',
  critical: 'var(--critical)',
  criticalSoft: 'color-mix(in srgb, var(--critical) 16%, transparent)',
} as const

function calculateNodePosition(
  index: number,
  total: number,
  ringRadius: number,
  rotationAngle: number,
  centerX: number,
  centerY: number
) {
  // Start from top (-90 degrees)
  const angle = ((index / total) * 360 + rotationAngle - 90) % 360
  const radian = (angle * Math.PI) / 180
  const x = centerX + ringRadius * Math.cos(radian)
  const y = centerY + ringRadius * Math.sin(radian)
  return { x, y, angle, radian }
}

export default function NetworkNodeGraph({
  facilityName,
  facilityId: _facilityId,
  inboundNodes = [],
  outboundNodes = [],
  consignees,
  direction = 'outbound',
  onNodeClick,
  selectedConsigneeId,
}: NetworkNodeGraphProps) {
  const [rotationAngle, setRotationAngle] = useState(0)
  const [autoRotate, setAutoRotate] = useState(true)
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null)
  const [cardVisible, setCardVisible] = useState(false) // drives CSS transition
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const rotationRef = useRef<number | null>(null)
  const cardTimeoutRef = useRef<number | null>(null)

  // Always single ring — show nodes for the active direction only
  const nodes = useMemo((): NodeGraphConsignee[] => {
    // If consignees prop is supplied (single-direction mode), use it
    if (consignees && consignees.length > 0) return consignees
    // Otherwise pick from inbound/outbound based on direction
    return direction === 'inbound' ? inboundNodes : outboundNodes
  }, [consignees, direction, inboundNodes, outboundNodes])

  const maxJourneyCount = useMemo(
    () => Math.max(1, ...nodes.map((n) => n.journeyCount)),
    [nodes]
  )

  // Sync external selection
  useEffect(() => {
    if (selectedConsigneeId) {
      setExpandedNodeId(selectedConsigneeId)
      setAutoRotate(false)
    }
  }, [selectedConsigneeId])

  // Auto-rotation
  useEffect(() => {
    if (autoRotate) {
      rotationRef.current = window.setInterval(() => {
        setRotationAngle((prev) => (prev + 0.15) % 360)
      }, 50)
    }
    return () => {
      if (rotationRef.current !== null) {
        clearInterval(rotationRef.current)
        rotationRef.current = null
      }
    }
  }, [autoRotate])

  const closeCard = useCallback(() => {
    setCardVisible(false)
    if (cardTimeoutRef.current) clearTimeout(cardTimeoutRef.current)
    cardTimeoutRef.current = window.setTimeout(() => {
      setExpandedNodeId(null)
      setAutoRotate(true)
    }, 300) // wait for exit transition
    onNodeClick?.('')
  }, [onNodeClick])

  const openCard = useCallback(
    (id: string) => {
      if (cardTimeoutRef.current) clearTimeout(cardTimeoutRef.current)
      setExpandedNodeId(id)
      setAutoRotate(false)
      onNodeClick?.(id)
      // Trigger enter transition on next frame
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setCardVisible(true))
      })
    },
    [onNodeClick]
  )

  const handleNodeClick = useCallback(
    (id: string) => {
      if (expandedNodeId === id) {
        closeCard()
      } else if (expandedNodeId) {
        // Switch to a different node — instant swap, no close animation
        setExpandedNodeId(id)
        setCardVisible(true)
        onNodeClick?.(id)
      } else {
        openCard(id)
      }
    },
    [expandedNodeId, onNodeClick, closeCard, openCard]
  )

  const handleBackgroundClick = useCallback(() => {
    if (expandedNodeId) closeCard()
  }, [expandedNodeId, closeCard])

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (cardTimeoutRef.current) clearTimeout(cardTimeoutRef.current)
    }
  }, [])

  const handleZoomIn = useCallback(() => setZoom((z) => Math.min(1.8, z + 0.15)), [])
  const handleZoomOut = useCallback(() => setZoom((z) => Math.max(0.4, z - 0.15)), [])
  const handleFit = useCallback(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }, [])

  // Layout constants
  const CONTAINER = 700
  const CENTER = CONTAINER / 2
  const RING_RADIUS = 260
  const NODE_SIZE = 56 // diameter of orbital node circles
  const CENTER_SIZE = 70 // diameter of center gradient orb
  const CENTER_RING_SIZE = 90 // outer ring around center orb

  // Expanded node data
  const expandedNode = useMemo(
    () => (expandedNodeId ? nodes.find((n) => n.id === expandedNodeId) || null : null),
    [expandedNodeId, nodes]
  )

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        background: T.bg,
      }}
    >
      {/* Main orbital area — no header bar, cleaner look */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        onClick={handleBackgroundClick}
      >
        {/* Radial gradient backdrop */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(ellipse at center, color-mix(in srgb, var(--primary) 10%, transparent) 0%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />

        <div
          style={{
            position: 'relative',
            width: CONTAINER,
            height: CONTAINER,
            transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
            transformOrigin: 'center center',
            transition: 'transform 0.3s ease',
          }}
        >
          {/* Orbital ring — thin solid line */}
          <div
            style={{
              position: 'absolute',
              left: CENTER - RING_RADIUS,
              top: CENTER - RING_RADIUS,
              width: RING_RADIUS * 2,
              height: RING_RADIUS * 2,
              borderRadius: '50%',
              border: `1px solid ${T.borderSubtle}`,
              pointerEvents: 'none',
              zIndex: 5,
            }}
          />

          {/* Connection lines — SVG overlay */}
          <svg
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: CONTAINER,
              height: CONTAINER,
              pointerEvents: 'none',
              zIndex: 8,
            }}
            viewBox={`0 0 ${CONTAINER} ${CONTAINER}`}
          >
            {nodes.map((node, i) => {
              const pos = calculateNodePosition(i, nodes.length, RING_RADIUS, rotationAngle, CENTER, CENTER)
              const isSelected = expandedNodeId === node.id
              const hasExpanded = expandedNodeId !== null
              const isAtRisk = node.delayedCount > 0

              // Straight line from center to node
              const opacity = hasExpanded && !isSelected ? 0.04 : isSelected ? 0.35 : 0.1
              const stroke = isSelected
                ? T.accentGlow
                : isAtRisk
                ? T.criticalSoft
                : T.borderSubtle

              return (
                <line
                  key={`line-${node.id}`}
                  x1={CENTER}
                  y1={CENTER}
                  x2={pos.x}
                  y2={pos.y}
                  stroke={stroke}
                  strokeWidth={isSelected ? 1.5 : 0.5}
                  opacity={opacity}
                />
              )
            })}
          </svg>

          {/* ── Center node — fades when card is open ── */}
          <div
            style={{
              opacity: expandedNodeId ? 0 : 1,
              transition: 'opacity 0.3s ease',
              pointerEvents: expandedNodeId ? 'none' : 'auto',
            }}
          >
            {/* Outer ring around center */}
            <div
              style={{
                position: 'absolute',
                left: CENTER - CENTER_RING_SIZE / 2,
                top: CENTER - CENTER_RING_SIZE / 2,
                width: CENTER_RING_SIZE,
                height: CENTER_RING_SIZE,
                borderRadius: '50%',
                border: `1px solid ${T.borderSoft}`,
                pointerEvents: 'none',
                zIndex: 199,
              }}
            />
            {/* Gradient orb */}
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                left: CENTER - CENTER_SIZE / 2,
                top: CENTER - CENTER_SIZE / 2,
                width: CENTER_SIZE,
                height: CENTER_SIZE,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 35% 35%, color-mix(in srgb, white 42%, var(--primary)) 0%, color-mix(in srgb, white 18%, var(--primary)) 28%, var(--primary) 58%, color-mix(in srgb, var(--primary) 72%, var(--bg-primary)) 100%)',
                boxShadow: '0 0 36px color-mix(in srgb, var(--primary) 24%, transparent), 0 0 90px color-mix(in srgb, var(--primary) 10%, transparent)',
                zIndex: 200,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {/* Inner highlight dot */}
              <div
                style={{
                  width: CENTER_SIZE * 0.38,
                  height: CENTER_SIZE * 0.38,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle at 40% 40%, color-mix(in srgb, white 82%, var(--primary)) 0%, color-mix(in srgb, white 36%, var(--primary)) 60%, transparent 100%)',
                }}
              />
            </div>

            {/* Facility label below center */}
            <div
              style={{
                position: 'absolute',
                left: CENTER - 80,
                top: CENTER + CENTER_RING_SIZE / 2 + 8,
                width: 160,
                textAlign: 'center',
                pointerEvents: 'none',
                zIndex: 200,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: T.text, letterSpacing: '0.02em' }}>
                {facilityName.length > 20 ? facilityName.slice(0, 20) + '…' : facilityName}
              </div>
            </div>
          </div>

          {/* ── Orbital nodes ── */}
          {nodes.map((node, i) => {
            const pos = calculateNodePosition(i, nodes.length, RING_RADIUS, rotationAngle, CENTER, CENTER)
            const isSelected = expandedNodeId === node.id
            const hasExpanded = expandedNodeId !== null
            const isAtRisk = node.delayedCount > 0
            const iconKey = ICON_KEYS[i % ICON_KEYS.length]
            const iconPath = NODE_ICONS[iconKey]

            const nodeOpacity = hasExpanded && !isSelected ? 0.3 : 1
            const borderColor = isSelected
              ? T.accentGlow
              : isAtRisk
              ? T.criticalSoft
              : T.borderSoft
            const bgColor = isSelected ? T.accentSoft : T.bgOverlay
            const iconColor = isSelected
              ? T.text
              : isAtRisk
              ? T.critical
              : T.textSecondary

            return (
              <div key={node.id} style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, zIndex: isSelected ? 300 : 100 }}>
                {/* Node circle */}
                <div
                  onClick={(e) => {
                    e.stopPropagation()
                    handleNodeClick(node.id)
                  }}
                  style={{
                    position: 'absolute',
                    left: pos.x - NODE_SIZE / 2,
                    top: pos.y - NODE_SIZE / 2,
                    width: NODE_SIZE,
                    height: NODE_SIZE,
                    borderRadius: '50%',
                    background: bgColor,
                    border: `1.5px solid ${borderColor}`,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: nodeOpacity,
                    transition: 'opacity 0.4s ease, border-color 0.3s ease, background 0.3s ease',
                    backdropFilter: 'blur(8px)',
                    WebkitBackdropFilter: 'blur(8px)',
                    boxShadow: isSelected
                      ? '0 0 30px color-mix(in srgb, var(--primary) 20%, transparent)'
                      : isAtRisk
                      ? '0 0 20px color-mix(in srgb, var(--critical) 16%, transparent)'
                      : 'none',
                  }}
                >
                  {/* Icon */}
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={iconColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d={iconPath} />
                  </svg>

                  {/* At-risk indicator dot */}
                  {isAtRisk && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 2,
                        right: 2,
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: T.critical,
                        border: `1.5px solid ${T.bg}`,
                      }}
                    />
                  )}
                </div>

                {/* Name label below node */}
                <div
                  style={{
                    position: 'absolute',
                    left: pos.x - 60,
                    top: pos.y + NODE_SIZE / 2 + 8,
                    width: 120,
                    textAlign: 'center',
                    pointerEvents: 'none',
                    opacity: nodeOpacity,
                    transition: 'opacity 0.4s ease',
                  }}
                >
                  <div style={{
                    fontSize: 11,
                    fontWeight: 500,
                    color: isSelected ? T.text : T.textSecondary,
                    letterSpacing: '0.01em',
                    lineHeight: 1.3,
                  }}>
                    {node.name.length > 16 ? node.name.slice(0, 16) + '…' : node.name}
                  </div>
                  {/* Journey count subtitle */}
                  {isSelected && (
                    <div style={{ fontSize: 9, color: T.textTertiary, marginTop: 2 }}>
                      {node.journeyCount} journeys
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {/* ── Connecting line from selected node to center card ── */}
          {expandedNode && (() => {
            const idx = nodes.findIndex((n) => n.id === expandedNode.id)
            const pos = calculateNodePosition(idx, nodes.length, RING_RADIUS, rotationAngle, CENTER, CENTER)
            return (
              <svg
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: CONTAINER,
                  height: CONTAINER,
                  pointerEvents: 'none',
                  zIndex: 250,
                  opacity: cardVisible ? 1 : 0,
                  transition: 'opacity 0.3s ease',
                }}
                viewBox={`0 0 ${CONTAINER} ${CONTAINER}`}
              >
                <line
                  x1={pos.x}
                  y1={pos.y}
                  x2={CENTER}
                  y2={CENTER}
                  stroke={T.accentGlow}
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
              </svg>
            )
          })()}

          {/* ── Expanded detail card — always centered ── */}
          {expandedNode && (() => {
            const isAtRisk = expandedNode.delayedCount > 0
            const healthyCount = expandedNode.journeyCount - expandedNode.delayedCount
            const healthPct = expandedNode.journeyCount > 0 ? Math.round((healthyCount / expandedNode.journeyCount) * 100) : 100
            const energyPct = Math.round((expandedNode.journeyCount / maxJourneyCount) * 100)
            const cardW = 280
            const cardH = 310 // estimated

            // Find neighboring nodes
            const idx = nodes.findIndex((n) => n.id === expandedNode.id)
            const prevIdx = (idx - 1 + nodes.length) % nodes.length
            const nextIdx = (idx + 1) % nodes.length
            const neighbors = [nodes[prevIdx], nodes[nextIdx]].filter((n) => n.id !== expandedNode.id)

            return (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  left: CENTER - cardW / 2,
                  top: CENTER - cardH / 2,
                  width: cardW,
                  background: T.bgOverlayStrong,
                  border: `1px solid ${T.borderSoft}`,
                  borderRadius: 16,
                  padding: '24px 24px 20px',
                  zIndex: 500,
                  backdropFilter: 'blur(24px)',
                  WebkitBackdropFilter: 'blur(24px)',
                  boxShadow: 'var(--shadow-2xl)',
                  // Smooth transition
                  opacity: cardVisible ? 1 : 0,
                  transform: cardVisible ? 'scale(1) translateY(0)' : 'scale(0.92) translateY(8px)',
                  transition: 'opacity 0.3s cubic-bezier(0.16,1,0.3,1), transform 0.3s cubic-bezier(0.16,1,0.3,1)',
                  pointerEvents: cardVisible ? 'auto' : 'none',
                }}
              >
                {/* Status badge row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '4px 12px',
                      borderRadius: 20,
                      border: `1px solid ${isAtRisk ? T.criticalSoft : T.borderSoft}`,
                      fontSize: 10,
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase' as const,
                      color: isAtRisk ? T.critical : T.textSecondary,
                    }}
                  >
                    {isAtRisk ? 'AT RISK' : 'HEALTHY'}
                  </div>
                  <span style={{ fontSize: 10, color: T.textTertiary, fontWeight: 500 }}>
                    {expandedNode.journeyCount} active
                  </span>
                </div>

                {/* Name */}
                <div style={{ fontSize: 18, fontWeight: 700, color: T.text, marginBottom: 6, letterSpacing: '-0.01em' }}>
                  {expandedNode.name}
                </div>

                {/* Description */}
                <div style={{ fontSize: 12, color: T.textSecondary, lineHeight: 1.5, marginBottom: 20 }}>
                  {direction === 'inbound' ? 'Inbound origin' : 'Outbound consignee'} with {expandedNode.journeyCount} journeys, {expandedNode.delayedCount} delayed.
                </div>

                {/* Divider */}
                <div style={{ height: 1, background: T.borderSubtle, marginBottom: 16 }} />

                {/* Energy Level bar */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
                    <span style={{ fontSize: 11, color: T.textSecondary, fontWeight: 500 }}>
                      Energy Level
                    </span>
                    <span style={{ fontSize: 11, color: T.text, fontWeight: 600 }}>
                      {energyPct}%
                    </span>
                  </div>
                  <div style={{ width: '100%', height: 5, borderRadius: 3, background: T.borderSubtle, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: cardVisible ? `${energyPct}%` : '0%',
                        height: '100%',
                        borderRadius: 3,
                        background: 'linear-gradient(90deg, var(--primary), color-mix(in srgb, var(--primary) 65%, white))',
                        transition: 'width 0.7s cubic-bezier(0.16,1,0.3,1) 0.15s',
                      }}
                    />
                  </div>
                </div>

                {/* Health bar */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
                    <span style={{ fontSize: 11, color: T.textSecondary, fontWeight: 500 }}>
                      On-Time
                    </span>
                    <span style={{ fontSize: 11, color: isAtRisk ? T.critical : T.success, fontWeight: 600 }}>
                      {healthPct}%
                    </span>
                  </div>
                  <div style={{ width: '100%', height: 5, borderRadius: 3, background: T.borderSubtle, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: cardVisible ? `${healthPct}%` : '0%',
                        height: '100%',
                        borderRadius: 3,
                        background: isAtRisk
                          ? 'linear-gradient(90deg, var(--critical), color-mix(in srgb, var(--critical) 65%, white))'
                          : 'linear-gradient(90deg, var(--color-positive), color-mix(in srgb, var(--color-positive) 65%, white))',
                        transition: 'width 0.7s cubic-bezier(0.16,1,0.3,1) 0.2s',
                      }}
                    />
                  </div>
                </div>

                {/* Connected nodes */}
                {neighbors.length > 0 && (
                  <>
                    <div style={{ height: 1, background: T.borderSubtle, marginBottom: 12 }} />
                    <div style={{ fontSize: 10, color: T.textTertiary, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' as const, marginBottom: 8 }}>
                      Connected Nodes
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {neighbors.map((n) => (
                        <div
                          key={n.id}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleNodeClick(n.id)
                          }}
                          style={{
                            padding: '5px 14px',
                            borderRadius: 8,
                            border: `1px solid ${T.borderSubtle}`,
                            fontSize: 11,
                            color: T.textSecondary,
                            cursor: 'pointer',
                            transition: 'border-color 0.2s, color 0.2s',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                          onMouseEnter={(e) => {
                            ;(e.currentTarget as HTMLElement).style.borderColor = T.accentGlow
                            ;(e.currentTarget as HTMLElement).style.color = T.text
                          }}
                          onMouseLeave={(e) => {
                            ;(e.currentTarget as HTMLElement).style.borderColor = T.borderSubtle
                            ;(e.currentTarget as HTMLElement).style.color = T.textSecondary
                          }}
                        >
                          {n.name.length > 12 ? n.name.slice(0, 12) + '…' : n.name}
                          <span style={{ fontSize: 10, opacity: 0.4 }}>&rarr;</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )
          })()}
        </div>

        {/* Zoom controls */}
        <div
          style={{
            position: 'absolute',
            bottom: 16,
            right: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            background: T.bgOverlayStrong,
            border: `1px solid ${T.borderSubtle}`,
            borderRadius: 10,
            padding: 4,
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            zIndex: 600,
          }}
        >
          {[
            { label: '+', action: handleZoomIn, ariaLabel: 'Zoom in' },
            { label: '−', action: handleZoomOut, ariaLabel: 'Zoom out' },
          ].map((btn) => (
            <button
              key={btn.ariaLabel}
              type="button"
              onClick={btn.action}
              aria-label={btn.ariaLabel}
              style={{
                width: 32,
                height: 32,
                border: 'none',
                background: 'transparent',
                color: T.textSecondary,
                borderRadius: 6,
                cursor: 'pointer',
                fontSize: 18,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'background 0.15s',
              }}
              onMouseEnter={(e) => { (e.target as HTMLElement).style.background = T.accentSoft }}
              onMouseLeave={(e) => { (e.target as HTMLElement).style.background = 'transparent' }}
            >
              {btn.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleFit}
            aria-label="Fit view"
            style={{
              width: 32,
              height: 32,
              border: 'none',
              background: 'transparent',
              color: T.textSecondary,
              borderRadius: 6,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 0.15s',
            }}
            onMouseEnter={(e) => { (e.target as HTMLElement).style.background = T.accentSoft }}
            onMouseLeave={(e) => { (e.target as HTMLElement).style.background = 'transparent' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
            </svg>
          </button>
        </div>

        {/* Auto-rotate toggle */}
        <div
          style={{
            position: 'absolute',
            bottom: 16,
            left: 16,
            fontSize: 10,
            color: T.textSecondary,
            background: T.bgOverlayStrong,
            border: `1px solid ${T.borderSubtle}`,
            borderRadius: 8,
            padding: '5px 12px',
            cursor: 'pointer',
            zIndex: 600,
            userSelect: 'none',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            transition: 'background 0.15s',
          }}
          onClick={(e) => {
            e.stopPropagation()
            setAutoRotate((prev) => !prev)
          }}
        >
          <span
            style={{
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: autoRotate ? T.success : T.textTertiary,
            }}
          />
          {autoRotate ? 'Orbiting' : 'Paused'}
        </div>

        {/* Direction + count info */}
        <div
          style={{
            position: 'absolute',
            top: 16,
            left: 16,
            zIndex: 600,
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontSize: 11, color: T.textTertiary, fontWeight: 500, marginBottom: 2 }}>
            {direction === 'inbound' ? 'Inbound Origins' : 'Outbound Consignees'}
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, color: T.text, letterSpacing: '-0.02em' }}>
            {nodes.length}
          </div>
        </div>
      </div>
    </div>
  )
}
