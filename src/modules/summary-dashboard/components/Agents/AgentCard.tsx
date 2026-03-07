import { useRef, useState, useCallback } from 'react'
import type { Agent } from '../../data/agentsService'

interface AgentCardProps {
  agent: Agent
  onClick: () => void
}

export default function AgentCard({ agent, onClick }: AgentCardProps) {
  const cardRef = useRef<HTMLButtonElement>(null)
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })
  const [isHovered, setIsHovered] = useState(false)

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (!cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
  }, [])

  const glowColor = agent.accentColor
  const glowRgb = hexToRgb(glowColor)

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={agent.enabled ? onClick : undefined}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        width: 320,
        position: 'relative',
        padding: 0,
        cursor: agent.enabled ? 'pointer' : 'default',
        textAlign: 'left',
        border: 'none',
        borderRadius: 16,
        background: 'transparent',
        opacity: agent.enabled ? 1 : 0.45,
        fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
        transition: 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s',
        transform: isHovered && agent.enabled ? 'translateY(-4px)' : 'translateY(0)',
      }}
    >
      {/* Animated glow border — conic gradient that rotates on hover */}
      <div style={{
        position: 'absolute',
        inset: -1,
        borderRadius: 17,
        background: isHovered && agent.enabled
          ? `conic-gradient(from ${(mousePos.x + mousePos.y) * 0.5}deg at ${mousePos.x}px ${mousePos.y}px, ${glowColor}90, transparent 40%, ${glowColor}50, transparent 70%, ${glowColor}90)`
          : `linear-gradient(135deg, rgba(255,255,255,0.08), rgba(255,255,255,0.03))`,
        transition: 'opacity 0.4s',
        opacity: isHovered ? 1 : 0.6,
        pointerEvents: 'none',
      }} />

      {/* Card body */}
      <div style={{
        position: 'relative',
        borderRadius: 16,
        background: 'rgba(12, 12, 14, 0.85)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        overflow: 'hidden',
      }}>
        {/* Mouse-tracking spotlight */}
        {isHovered && agent.enabled && (
          <div style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(400px circle at ${mousePos.x}px ${mousePos.y}px, rgba(${glowRgb}, 0.06), transparent 60%)`,
            zIndex: 1,
            transition: 'opacity 0.3s',
          }} />
        )}

        {/* Top gradient accent line */}
        <div style={{
          height: 2,
          background: agent.enabled
            ? `linear-gradient(90deg, transparent, ${glowColor}, transparent)`
            : 'linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent)',
          opacity: isHovered ? 1 : 0.5,
          transition: 'opacity 0.4s',
        }} />

        <div style={{ padding: '24px 22px 20px', position: 'relative', zIndex: 2 }}>
          {/* Icon with glow bg */}
          <div style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: agent.enabled
              ? `linear-gradient(135deg, rgba(${glowRgb}, 0.15), rgba(${glowRgb}, 0.05))`
              : 'rgba(255,255,255,0.04)',
            border: `1px solid ${agent.enabled ? `rgba(${glowRgb}, 0.2)` : 'rgba(255,255,255,0.06)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 22,
            marginBottom: 16,
            transition: 'all 0.3s',
            boxShadow: isHovered && agent.enabled ? `0 0 20px rgba(${glowRgb}, 0.15)` : 'none',
          }}>
            {agent.icon}
          </div>

          {/* Title + Badge */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 16,
            fontWeight: 600,
            color: '#FFFFFF',
            marginBottom: 8,
            letterSpacing: '-0.01em',
          }}>
            {agent.name}
            {agent.statusBadge && (
              <span style={{
                fontSize: 10,
                fontWeight: 600,
                color: glowColor,
                background: `rgba(${glowRgb}, 0.12)`,
                border: `1px solid rgba(${glowRgb}, 0.25)`,
                borderRadius: 6,
                padding: '2px 7px',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}>
                {agent.statusBadge}
              </span>
            )}
          </div>

          {/* Description */}
          <div style={{
            fontSize: 13,
            color: 'rgba(255,255,255,0.45)',
            lineHeight: 1.55,
            marginBottom: 18,
          }}>
            {agent.description}
          </div>

          {/* Capability tags */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {agent.capabilities.map((cap) => (
              <span
                key={cap}
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  color: agent.enabled ? glowColor : 'rgba(255,255,255,0.25)',
                  background: agent.enabled ? `rgba(${glowRgb}, 0.08)` : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${agent.enabled ? `rgba(${glowRgb}, 0.18)` : 'rgba(255,255,255,0.06)'}`,
                  borderRadius: 20,
                  padding: '4px 10px',
                  letterSpacing: '0.01em',
                  transition: 'all 0.3s',
                }}
              >
                {cap}
              </span>
            ))}
          </div>

          {/* Bottom row: status + arrow */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 20,
            paddingTop: 14,
            borderTop: '1px solid rgba(255,255,255,0.05)',
          }}>
            {agent.enabled ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: '#22C55E',
                  boxShadow: '0 0 6px rgba(34,197,94,0.4)',
                }} />
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', fontWeight: 500 }}>Active</span>
              </div>
            ) : (
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', fontStyle: 'italic' }}>Coming soon</span>
            )}
            {agent.enabled && (
              <span style={{
                fontSize: 12,
                color: isHovered ? glowColor : 'rgba(255,255,255,0.2)',
                transition: 'all 0.3s',
                transform: isHovered ? 'translateX(2px)' : 'translateX(0)',
                display: 'inline-block',
              }}>
                Explore →
              </span>
            )}
          </div>
        </div>
      </div>
    </button>
  )
}

function hexToRgb(hex: string): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.substring(0, 2), 16)
  const g = parseInt(h.substring(2, 4), 16)
  const b = parseInt(h.substring(4, 6), 16)
  return `${r},${g},${b}`
}
