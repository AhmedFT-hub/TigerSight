import { useRef, useState, useCallback } from 'react'
import type { AssistantDisplayItem } from '../../data/agentsService'
import { C, FONT_D, FONT_B, GLASS } from './agentTheme'

interface AssistantCardProps {
  item: AssistantDisplayItem
  onDetails: () => void
  onTestCall: () => void
}

export default function AssistantCard({ item, onDetails, onTestCall }: AssistantCardProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })
  const [isHovered, setIsHovered] = useState(false)

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
  }, [])

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    } catch {
      return '—'
    }
  }

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        position: 'relative',
        borderRadius: 14,
        background: 'transparent',
        transition: 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
        transform: isHovered ? 'translateY(-2px)' : 'translateY(0)',
      }}
    >
      {/* Animated border glow */}
      <div style={{
        position: 'absolute',
        inset: -1,
        borderRadius: 15,
        background: isHovered
          ? `conic-gradient(from ${(mousePos.x + mousePos.y) * 0.4}deg at ${mousePos.x}px ${mousePos.y}px, ${C.accent}80, transparent 35%, ${C.accent}40, transparent 65%, ${C.accent}80)`
          : `linear-gradient(135deg, ${C.border}, ${C.border}4D)`,
        transition: 'opacity 0.35s',
        opacity: isHovered ? 1 : 0.7,
        pointerEvents: 'none',
      }} />

      {/* Card inner */}
      <div style={{
        position: 'relative',
        borderRadius: 14,
        ...GLASS,
        overflow: 'hidden',
      }}>
        {/* Spotlight */}
        {isHovered && (
          <div style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(300px circle at ${mousePos.x}px ${mousePos.y}px, ${C.border}4D, transparent 60%)`,
            zIndex: 1,
          }} />
        )}

        {/* Top accent */}
        <div style={{
          height: 1.5,
          background: `linear-gradient(90deg, transparent, ${C.accent}80, transparent)`,
          opacity: isHovered ? 0.8 : 0.25,
          transition: 'opacity 0.3s',
        }} />

        <div style={{ padding: '18px 18px 14px', position: 'relative', zIndex: 2 }}>
          {/* Header: Icon + Name + Meta */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: `linear-gradient(135deg, ${C.border}, ${C.border}4D)`,
              border: `1px solid ${C.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 19,
              flexShrink: 0,
              transition: 'box-shadow 0.3s',
              boxShadow: isHovered ? `0 0 14px ${C.border}99` : 'none',
              overflow: 'hidden',
            }}>
              {item.voiceAvatar ? (
                <img
                  src={item.voiceAvatar}
                  alt=""
                  style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover' }}
                />
              ) : (
                item.icon
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontSize: 14,
                fontWeight: 600,
                fontFamily: FONT_D,
                color: C.text,
                marginBottom: 2,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>
                {item.name}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: C.muted }}>
                <span>{formatDate(item.createdAt)}</span>
                {item.callCount > 0 && (
                  <>
                    <span style={{ opacity: 0.3 }}>·</span>
                    <span>{item.callCount} calls</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Tags row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {item.tags.map((tag) => (
              <span
                key={tag}
                style={{
                  fontSize: 10,
                  fontWeight: 500,
                  color: C.accent,
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  borderRadius: 20,
                  padding: '3px 9px',
                  textTransform: 'capitalize',
                }}
              >
                {tag}
              </span>
            ))}
          </div>

          {/* Custom variables */}
          {item.customVariables.length > 0 && (
            <div style={{
              fontSize: 11,
              color: `${C.text}40`,
              marginBottom: 12,
              lineHeight: 1.5,
            }}>
              Variables: {item.customVariables.map((v) => (
                <code
                  key={v}
                  style={{
                    fontSize: 10,
                    background: C.surface,
                    border: `1px solid ${C.border}99`,
                    borderRadius: 3,
                    padding: '1px 5px',
                    marginLeft: 4,
                    color: `${C.text}80`,
                  }}
                >
                  {`{${v}}`}
                </code>
              ))}
            </div>
          )}

          {/* Actions */}
          <div style={{
            display: 'flex',
            gap: 8,
            paddingTop: 12,
            borderTop: `1px solid ${C.border}80`,
          }}>
            <button
              type="button"
              onClick={onDetails}
              style={{
                flex: 1,
                padding: '7px 0',
                fontSize: 12,
                fontWeight: 600,
                color: `${C.text}B3`,
                background: C.surface,
                border: `1px solid ${C.border}`,
                borderRadius: 8,
                cursor: 'pointer',
                fontFamily: FONT_B,
                transition: 'all 0.2s',
                letterSpacing: '0.01em',
              }}
            >
              Details
            </button>
            <button
              type="button"
              onClick={onTestCall}
              style={{
                flex: 1,
                padding: '7px 0',
                fontSize: 12,
                fontWeight: 600,
                color: C.text,
                background: `${C.accent}1F`,
                border: `1px solid ${C.accent}40`,
                borderRadius: 8,
                cursor: 'pointer',
                fontFamily: FONT_B,
                transition: 'all 0.2s',
                letterSpacing: '0.01em',
              }}
            >
              Test Call
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
