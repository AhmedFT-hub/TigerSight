import { useState, useMemo, useCallback } from 'react'
import type { Plant, Consignee, Lane } from './mockData'
import { MATERIAL_TYPES } from './mockData'
import type { Constraints, MandatoryPlantRule, ConsigneeSlaOverride, PlantCapacityCap } from './scoringModel'
import { emptyConstraints, countExcludedLanes, getExcludedLanesBySla } from './scoringModel'

const C = {
  bg: '#020408', surface: '#0A0F1A', surface2: '#0F1624', border: '#1A2535',
  accent: '#FE8E11', accentDim: 'rgba(254,142,17,0.12)',
  success: '#00FF88', successDim: 'rgba(0,255,136,0.08)',
  danger: '#FF3366', dangerDim: 'rgba(255,51,102,0.12)',
  warning: '#FFB800', text: '#F0F4FF', muted: '#4A5568',
}
const FONT_D = "'Syne', 'Inter', sans-serif"
const FONT_M = "'JetBrains Mono', 'Geist Mono', 'SF Mono', monospace"
const FONT_B = "'Inter', -apple-system, sans-serif"

interface ConstraintsModalProps {
  isOpen: boolean
  plants: Plant[]
  consignees: Consignee[]
  lanes: Lane[]
  initialConstraints: Constraints
  onApply: (constraints: Constraints) => void
  onClose: () => void
}

export default function ConstraintsModal({ isOpen, plants, consignees, lanes, initialConstraints, onApply, onClose }: ConstraintsModalProps) {
  const [mandatoryPlants, setMandatoryPlants] = useState<MandatoryPlantRule[]>(initialConstraints.mandatoryPlants)
  const [materialMatrix, setMaterialMatrix] = useState<Record<string, string[]>>(() => {
    // Initialize from constraints or from plant defaults
    const m: Record<string, string[]> = {}
    for (const p of plants) {
      m[p.id] = initialConstraints.materialMatrix[p.id] ?? p.supportedMaterials ?? MATERIAL_TYPES.map(mt => mt.id)
    }
    return m
  })
  const [globalSlaHours, setGlobalSlaHours] = useState<number | null>(initialConstraints.globalSlaHours)
  const [consigneeSlaOverrides, setConsigneeSlaOverrides] = useState<ConsigneeSlaOverride[]>(initialConstraints.consigneeSlaOverrides)
  const [plantCapacityCaps, setPlantCapacityCaps] = useState<PlantCapacityCap[]>(initialConstraints.plantCapacityCaps)

  // Temp state for new rule dropdowns
  const [newMandatoryConsignee, setNewMandatoryConsignee] = useState('')
  const [newMandatoryPlant, setNewMandatoryPlant] = useState('')
  const [newSlaConsignee, setNewSlaConsignee] = useState('')
  const [newSlaHours, setNewSlaHours] = useState('')
  const [slaExcludedExpanded, setSlaExcludedExpanded] = useState(false)

  const currentConstraints = useMemo((): Constraints => ({
    mandatoryPlants,
    materialMatrix,
    globalSlaHours,
    consigneeSlaOverrides,
    plantCapacityCaps,
  }), [mandatoryPlants, materialMatrix, globalSlaHours, consigneeSlaOverrides, plantCapacityCaps])

  const excludedCount = useMemo(() => countExcludedLanes(plants, consignees, lanes, currentConstraints), [plants, consignees, lanes, currentConstraints])
  const excludedBySla = useMemo(() => getExcludedLanesBySla(plants, consignees, lanes, currentConstraints), [plants, consignees, lanes, currentConstraints])

  const materialRestrictionCount = useMemo(() => {
    let count = 0
    for (const p of plants) {
      const defaults = p.supportedMaterials ?? MATERIAL_TYPES.map(mt => mt.id)
      const current = materialMatrix[p.id] ?? defaults
      count += defaults.length - current.length
    }
    return count
  }, [plants, materialMatrix])

  const activeCapCount = useMemo(() => plantCapacityCaps.filter(c => c.maxShipments > 0).length, [plantCapacityCaps])

  const handleReset = useCallback(() => {
    const empty = emptyConstraints()
    setMandatoryPlants(empty.mandatoryPlants)
    setGlobalSlaHours(empty.globalSlaHours)
    setConsigneeSlaOverrides(empty.consigneeSlaOverrides)
    setPlantCapacityCaps(empty.plantCapacityCaps)
    // Reset material matrix to plant defaults
    const m: Record<string, string[]> = {}
    for (const p of plants) {
      m[p.id] = p.supportedMaterials ?? MATERIAL_TYPES.map(mt => mt.id)
    }
    setMaterialMatrix(m)
  }, [plants])

  const handleApply = useCallback(() => {
    onApply(currentConstraints)
  }, [currentConstraints, onApply])

  const addMandatoryRule = useCallback(() => {
    if (!newMandatoryConsignee || !newMandatoryPlant) return
    if (mandatoryPlants.some(r => r.consigneeId === newMandatoryConsignee)) return
    setMandatoryPlants(prev => [...prev, { consigneeId: newMandatoryConsignee, plantId: newMandatoryPlant }])
    setNewMandatoryConsignee('')
    setNewMandatoryPlant('')
  }, [newMandatoryConsignee, newMandatoryPlant, mandatoryPlants])

  const addSlaOverride = useCallback(() => {
    if (!newSlaConsignee || !newSlaHours) return
    if (consigneeSlaOverrides.some(o => o.consigneeId === newSlaConsignee)) return
    setConsigneeSlaOverrides(prev => [...prev, { consigneeId: newSlaConsignee, maxHours: parseInt(newSlaHours) }])
    setNewSlaConsignee('')
    setNewSlaHours('')
  }, [newSlaConsignee, newSlaHours, consigneeSlaOverrides])

  const toggleMaterial = useCallback((plantId: string, materialId: string) => {
    setMaterialMatrix(prev => {
      const current = prev[plantId] ?? MATERIAL_TYPES.map(mt => mt.id)
      const next = current.includes(materialId)
        ? current.filter(id => id !== materialId)
        : [...current, materialId]
      return { ...prev, [plantId]: next }
    })
  }, [])

  const updateCapacity = useCallback((plantId: string, value: string) => {
    const num = value === '' ? 0 : parseInt(value)
    setPlantCapacityCaps(prev => {
      const existing = prev.find(c => c.plantId === plantId)
      if (existing) {
        return prev.map(c => c.plantId === plantId ? { ...c, maxShipments: isNaN(num) ? 0 : num } : c)
      }
      return [...prev, { plantId, maxShipments: isNaN(num) ? 0 : num }]
    })
  }, [])

  if (!isOpen) return null

  const getConsigneeName = (id: string) => consignees.find(c => c.id === id)?.name ?? id
  const getPlantName = (id: string) => plants.find(p => p.id === id)?.name ?? id

  const selectStyle: React.CSSProperties = {
    flex: 1, padding: '8px 10px', borderRadius: 6, border: `1px solid ${C.border}`,
    background: C.surface2, color: C.text, fontSize: 12, fontFamily: FONT_B,
    outline: 'none', appearance: 'none', cursor: 'pointer',
  }

  const inputStyle: React.CSSProperties = {
    width: 80, padding: '8px 10px', borderRadius: 6, border: `1px solid ${C.border}`,
    background: C.surface2, color: C.text, fontSize: 12, fontFamily: FONT_M,
    outline: 'none', textAlign: 'center',
  }

  const sectionStyle: React.CSSProperties = {
    background: C.surface, borderRadius: 12, border: `1px solid ${C.border}`,
    padding: '18px 18px', display: 'flex', flexDirection: 'column', gap: 14,
    minWidth: 0, overflow: 'hidden',
  }

  const pillBtnStyle: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    padding: '4px 12px', borderRadius: 20, fontSize: 11, fontFamily: FONT_M,
    background: C.accentDim, color: C.accent, border: `1px solid ${C.accent}30`,
    cursor: 'default',
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'color-mix(in srgb, var(--bg-primary) 92%, transparent)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
      display: 'flex', flexDirection: 'column', animation: 'constraints-fade-in 0.3s ease-out',
      overflow: 'hidden',
    }}>
      <style>{`
        @keyframes constraints-fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .constraints-scroll::-webkit-scrollbar { width: 4px; }
        .constraints-scroll::-webkit-scrollbar-track { background: transparent; }
        .constraints-scroll::-webkit-scrollbar-thumb { background: ${C.border}; border-radius: 4px; }
      `}</style>

      {/* Header */}
      <div style={{
        padding: '20px 24px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
        borderBottom: `1px solid ${C.border}`, flexShrink: 0, gap: 12, flexWrap: 'wrap',
      }}>
        <div>
          <h2 style={{ fontFamily: FONT_D, fontSize: 18, fontWeight: 700, color: C.text, letterSpacing: '0.14em', margin: 0 }}>
            OPTIMIZATION CONSTRAINTS
          </h2>
          <p style={{ fontFamily: FONT_B, fontSize: 13, color: C.muted, margin: '6px 0 0' }}>
            Define rules the optimizer must respect before running
          </p>
        </div>
        <button type="button" onClick={onClose} style={{
          width: 32, height: 32, borderRadius: 8, border: `1px solid ${C.border}`,
          background: 'transparent', color: C.muted, fontSize: 16, cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>✕</button>
      </div>

      {/* Content — 2x2 grid */}
      <div className="constraints-scroll" style={{
        flex: 1, overflow: 'auto', padding: '20px 24px',
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 20,
        alignContent: 'start',
      }}>

        {/* ═══ Section 1: Mandatory Plant Assignments ═══ */}
        <div style={sectionStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2" strokeLinecap="round">
              <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span style={{ fontFamily: FONT_D, fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: '0.12em' }}>
              MANDATORY PLANT RULES
            </span>
          </div>
          <p style={{ fontFamily: FONT_B, fontSize: 11, color: C.muted, margin: 0, lineHeight: 1.5 }}>
            Force specific consignees to always be served by a particular plant regardless of optimization
          </p>

          {/* Active rules as pills */}
          {mandatoryPlants.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {mandatoryPlants.map(rule => (
                <span key={rule.consigneeId} style={pillBtnStyle}>
                  {getConsigneeName(rule.consigneeId)} → {getPlantName(rule.plantId)}
                  <button type="button" onClick={() => setMandatoryPlants(prev => prev.filter(r => r.consigneeId !== rule.consigneeId))}
                    style={{ background: 'none', border: 'none', color: C.accent, cursor: 'pointer', fontSize: 12, padding: 0, marginLeft: 2 }}>×</button>
                </span>
              ))}
            </div>
          )}

          {/* Rule list */}
          {mandatoryPlants.map(rule => (
            <div key={rule.consigneeId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: `1px solid ${C.border}20` }}>
              <span style={{ flex: 1, fontSize: 12, color: C.text, fontFamily: FONT_B }}>{getConsigneeName(rule.consigneeId)}</span>
              <span style={{ fontSize: 10, color: C.muted }}>→ must be served by →</span>
              <span style={{ flex: 1, fontSize: 12, color: C.text, fontFamily: FONT_B }}>{getPlantName(rule.plantId)}</span>
              <button type="button" onClick={() => setMandatoryPlants(prev => prev.filter(r => r.consigneeId !== rule.consigneeId))}
                style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 4, color: C.muted, cursor: 'pointer', fontSize: 12, padding: '2px 6px' }}>×</button>
            </div>
          ))}

          {/* Add rule */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select value={newMandatoryConsignee} onChange={e => setNewMandatoryConsignee(e.target.value)} style={{ ...selectStyle, minWidth: 0 }}>
              <option value="">Consignee...</option>
              {consignees.filter(cn => !mandatoryPlants.some(r => r.consigneeId === cn.id)).map(cn => (
                <option key={cn.id} value={cn.id}>{cn.name}</option>
              ))}
            </select>
            <span style={{ fontSize: 10, color: C.muted }}>→</span>
            <select value={newMandatoryPlant} onChange={e => setNewMandatoryPlant(e.target.value)} style={{ ...selectStyle, minWidth: 0 }}>
              <option value="">Plant...</option>
              {plants.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <button type="button" onClick={addMandatoryRule} disabled={!newMandatoryConsignee || !newMandatoryPlant}
              style={{
                padding: '8px 14px', borderRadius: 6, border: `1px solid ${C.accent}40`,
                background: newMandatoryConsignee && newMandatoryPlant ? C.accentDim : 'transparent',
                color: newMandatoryConsignee && newMandatoryPlant ? C.accent : C.muted,
                fontSize: 11, fontFamily: FONT_D, fontWeight: 600, cursor: newMandatoryConsignee && newMandatoryPlant ? 'pointer' : 'default',
                whiteSpace: 'nowrap', flexShrink: 0,
              }}>+ Add</button>
          </div>
        </div>

        {/* ═══ Section 2: Material Restrictions ═══ */}
        <div style={sectionStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.warning} strokeWidth="2" strokeLinecap="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span style={{ fontFamily: FONT_D, fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: '0.12em' }}>
              MATERIAL RESTRICTIONS
            </span>
          </div>
          <p style={{ fontFamily: FONT_B, fontSize: 11, color: C.muted, margin: 0, lineHeight: 1.5 }}>
            Restrict which plants can supply which product categories
          </p>

          {/* Matrix table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, fontFamily: FONT_B }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '8px 6px', color: C.muted, fontWeight: 600, borderBottom: `1px solid ${C.border}` }}>Plant</th>
                  {MATERIAL_TYPES.map(mt => (
                    <th key={mt.id} style={{
                      textAlign: 'center', padding: '8px 4px', fontWeight: 600, borderBottom: `1px solid ${C.border}`,
                      color: mt.hazardous ? C.warning : C.muted, fontSize: 10,
                    }}>
                      {mt.name}
                      {mt.hazardous && <span style={{ display: 'block', fontSize: 8, color: C.warning }}>⚠ Hazardous</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {plants.map(plant => {
                  const supported = materialMatrix[plant.id] ?? plant.supportedMaterials ?? []
                  return (
                    <tr key={plant.id}>
                      <td style={{ padding: '8px 6px', color: C.text, borderBottom: `1px solid ${C.border}20` }}>{plant.name}</td>
                      {MATERIAL_TYPES.map(mt => {
                        const checked = supported.includes(mt.id)
                        return (
                          <td key={mt.id} style={{ textAlign: 'center', padding: '8px 4px', borderBottom: `1px solid ${C.border}20` }}>
                            <button type="button" onClick={() => toggleMaterial(plant.id, mt.id)} style={{
                              width: 20, height: 20, borderRadius: 4,
                              border: `1px solid ${checked ? (mt.hazardous ? C.warning : C.accent) : C.border}`,
                              background: checked ? (mt.hazardous ? `${C.warning}20` : C.accentDim) : 'transparent',
                              color: checked ? (mt.hazardous ? C.warning : C.accent) : C.muted,
                              cursor: 'pointer', fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            }}>
                              {checked ? '✓' : ''}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* ═══ Section 3: Delivery SLA Limits ═══ */}
        <div style={sectionStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
            </svg>
            <span style={{ fontFamily: FONT_D, fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: '0.12em' }}>
              DELIVERY SLA LIMITS
            </span>
          </div>
          <p style={{ fontFamily: FONT_B, fontSize: 11, color: C.muted, margin: 0, lineHeight: 1.5 }}>
            Exclude any plant-consignee lane where transit time exceeds the SLA
          </p>

          {/* Global SLA */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: C.text, fontFamily: FONT_B }}>Max transit time</span>
            <input
              type="number"
              value={globalSlaHours ?? ''}
              onChange={e => setGlobalSlaHours(e.target.value === '' ? null : parseInt(e.target.value))}
              placeholder="∞"
              style={inputStyle}
            />
            <span style={{ fontSize: 12, color: C.muted }}>hours</span>
          </div>

          {/* Live preview */}
          {globalSlaHours != null && (
            <div style={{
              padding: '10px 14px', borderRadius: 8, background: C.surface2, border: `1px solid ${C.border}`,
              fontSize: 12, fontFamily: FONT_B,
            }}>
              <span style={{ color: C.text }}>At </span>
              <span style={{ color: C.accent, fontFamily: FONT_M, fontWeight: 700 }}>{globalSlaHours}h</span>
              <span style={{ color: C.text }}> SLA, </span>
              <span style={{ color: excludedBySla.length > 0 ? C.danger : C.success, fontFamily: FONT_M, fontWeight: 700 }}>{excludedBySla.length}</span>
              <span style={{ color: C.text }}> plant-consignee pairs will be excluded</span>

              {excludedBySla.length > 0 && (
                <>
                  <button type="button" onClick={() => setSlaExcludedExpanded(!slaExcludedExpanded)} style={{
                    display: 'block', marginTop: 8, background: 'none', border: 'none', color: C.accent,
                    fontSize: 11, cursor: 'pointer', fontFamily: FONT_M, padding: 0,
                  }}>{slaExcludedExpanded ? '▾ Hide details' : '▸ Show excluded pairs'}</button>
                  {slaExcludedExpanded && (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {excludedBySla.map((ex, i) => (
                        <div key={i} style={{ fontSize: 11, color: C.muted, fontFamily: FONT_M }}>
                          {ex.plantName} → {ex.consigneeName} <span style={{ color: C.danger }}>({ex.transitHrs}hrs) ✗</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Per-consignee overrides */}
          <div style={{ borderTop: `1px solid ${C.border}30`, paddingTop: 12 }}>
            <span style={{ fontSize: 10, fontFamily: FONT_D, color: C.muted, letterSpacing: '0.1em', fontWeight: 600 }}>PER-CONSIGNEE OVERRIDES</span>

            {consigneeSlaOverrides.map(override => (
              <div key={override.consigneeId} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <span style={{ flex: 1, fontSize: 12, color: C.text, fontFamily: FONT_B }}>{getConsigneeName(override.consigneeId)}</span>
                <span style={{ fontSize: 11, color: C.muted }}>max</span>
                <span style={{ fontFamily: FONT_M, fontSize: 12, color: C.accent }}>{override.maxHours}h</span>
                <button type="button" onClick={() => setConsigneeSlaOverrides(prev => prev.filter(o => o.consigneeId !== override.consigneeId))}
                  style={{ background: 'none', border: `1px solid ${C.border}`, borderRadius: 4, color: C.muted, cursor: 'pointer', fontSize: 12, padding: '2px 6px' }}>×</button>
              </div>
            ))}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <select value={newSlaConsignee} onChange={e => setNewSlaConsignee(e.target.value)} style={{ ...selectStyle, minWidth: 0 }}>
                <option value="">Consignee...</option>
                {consignees.filter(cn => !consigneeSlaOverrides.some(o => o.consigneeId === cn.id)).map(cn => (
                  <option key={cn.id} value={cn.id}>{cn.name}</option>
                ))}
              </select>
              <input type="number" value={newSlaHours} onChange={e => setNewSlaHours(e.target.value)} placeholder="hrs"
                style={{ ...inputStyle, width: 60 }} />
              <button type="button" onClick={addSlaOverride} disabled={!newSlaConsignee || !newSlaHours}
                style={{
                  padding: '8px 14px', borderRadius: 6, border: `1px solid ${C.accent}40`,
                  background: newSlaConsignee && newSlaHours ? C.accentDim : 'transparent',
                  color: newSlaConsignee && newSlaHours ? C.accent : C.muted,
                  fontSize: 11, fontFamily: FONT_D, fontWeight: 600, cursor: newSlaConsignee && newSlaHours ? 'pointer' : 'default',
                  whiteSpace: 'nowrap',
                }}>+ Add</button>
            </div>
          </div>
        </div>

        {/* ═══ Section 4: Plant Capacity Caps ═══ */}
        <div style={sectionStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2" strokeLinecap="round">
              <path d="M12 20V10" /><path d="M18 20V4" /><path d="M6 20v-4" />
            </svg>
            <span style={{ fontFamily: FONT_D, fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: '0.12em' }}>
              CAPACITY LIMITS
            </span>
          </div>
          <p style={{ fontFamily: FONT_B, fontSize: 11, color: C.muted, margin: 0, lineHeight: 1.5 }}>
            Cap how many monthly shipments each plant can handle in the optimized network
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {plants.map(plant => {
              const cap = plantCapacityCaps.find(c => c.plantId === plant.id)
              const capValue = cap?.maxShipments || 0
              const maxVol = Math.max(...plants.map(p => p.monthlyVolume), 1)
              const fillPct = Math.min(100, (plant.monthlyVolume / maxVol) * 100)
              const overCap = capValue > 0 && plant.monthlyVolume > capValue

              return (
                <div key={plant.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 12, color: C.text, fontFamily: FONT_B }}>{plant.name}</span>
                    <span style={{ fontSize: 10, color: C.muted, fontFamily: FONT_M }}>
                      Current: <span style={{ color: C.text }}>{plant.monthlyVolume.toLocaleString()}</span>
                    </span>
                  </div>
                  {/* Progress bar */}
                  <div style={{ width: '100%', height: 8, borderRadius: 4, background: C.surface2, position: 'relative', overflow: 'hidden' }}>
                    <div style={{
                      position: 'absolute', left: 0, top: 0, bottom: 0,
                      width: `${fillPct}%`, borderRadius: 4,
                      background: overCap ? C.danger : `linear-gradient(90deg, ${C.accent}60, ${C.accent})`,
                    }} />
                    {capValue > 0 && (
                      <div style={{
                        position: 'absolute', top: -2, bottom: -2,
                        left: `${Math.min(100, (capValue / maxVol) * 100)}%`,
                        width: 2, background: C.warning, borderRadius: 1,
                      }} />
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 10, color: C.muted, fontFamily: FONT_B, flexShrink: 0 }}>Cap:</span>
                    <input
                      type="number"
                      value={capValue || ''}
                      onChange={e => updateCapacity(plant.id, e.target.value)}
                      placeholder="∞"
                      style={{ ...inputStyle, width: 80 }}
                    />
                    <span style={{ fontSize: 10, color: C.muted }}>/mo</span>
                    {overCap && (
                      <span style={{
                        fontSize: 9, fontFamily: FONT_M, color: C.danger, background: C.dangerDim,
                        padding: '2px 8px', borderRadius: 10, whiteSpace: 'nowrap',
                      }}>OVER CAP</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* ═══ Bottom Summary Bar ═══ */}
      <div style={{
        padding: '14px 24px', borderTop: `1px solid ${C.border}`,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: C.surface, flexShrink: 0, gap: 16, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, color: C.muted, fontFamily: FONT_D, fontWeight: 600, letterSpacing: '0.06em' }}>Active:</span>
            {mandatoryPlants.length > 0 && (
              <span style={{ fontSize: 10, color: C.text, fontFamily: FONT_M }}>{mandatoryPlants.length} mandatory</span>
            )}
            {mandatoryPlants.length > 0 && (materialRestrictionCount > 0 || globalSlaHours != null || activeCapCount > 0) && (
              <span style={{ color: C.muted }}>·</span>
            )}
            {materialRestrictionCount > 0 && (
              <span style={{ fontSize: 10, color: C.text, fontFamily: FONT_M }}>{materialRestrictionCount} material</span>
            )}
            {materialRestrictionCount > 0 && (globalSlaHours != null || activeCapCount > 0) && (
              <span style={{ color: C.muted }}>·</span>
            )}
            {globalSlaHours != null && (
              <span style={{ fontSize: 10, color: C.text, fontFamily: FONT_M }}>{globalSlaHours}hr SLA</span>
            )}
            {globalSlaHours != null && activeCapCount > 0 && <span style={{ color: C.muted }}>·</span>}
            {activeCapCount > 0 && (
              <span style={{ fontSize: 10, color: C.text, fontFamily: FONT_M }}>{activeCapCount} cap{activeCapCount > 1 ? 's' : ''}</span>
            )}
            {mandatoryPlants.length === 0 && materialRestrictionCount === 0 && globalSlaHours == null && activeCapCount === 0 && (
              <span style={{ fontSize: 10, color: C.muted, fontFamily: FONT_M, fontStyle: 'italic' }}>None</span>
            )}
          </div>
          <div style={{ fontSize: 10, fontFamily: FONT_M }}>
            <span style={{ color: excludedCount > 0 ? C.warning : C.success }}>
              {excludedCount} pair{excludedCount !== 1 ? 's' : ''} excluded
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <button type="button" onClick={handleReset} style={{
            padding: '8px 16px', borderRadius: 8, border: `1px solid ${C.border}`,
            background: 'transparent', color: C.muted, fontSize: 11, fontFamily: FONT_D,
            fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
          }}>Reset All</button>
          <button type="button" onClick={handleApply} style={{
            padding: '10px 24px', borderRadius: 8, border: 'none',
            background: C.accent, color: C.bg, fontSize: 12, fontFamily: FONT_D,
            fontWeight: 700, cursor: 'pointer', letterSpacing: '0.04em',
            boxShadow: `0 0 20px ${C.accent}40`, whiteSpace: 'nowrap',
          }}>Apply & Optimize →</button>
        </div>
      </div>
    </div>
  )
}
