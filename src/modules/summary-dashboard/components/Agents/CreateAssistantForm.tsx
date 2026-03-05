import { useState, useCallback, useMemo } from 'react'
import { createRinggAgent, RINGG_VOICES, RINGG_LANGUAGES } from '../../data/agentsService'

interface CreateAssistantFormProps {
  onSave: () => void
  onCancel: () => void
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  fontSize: 13,
  background: 'rgba(0,0,0,0.3)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  color: '#FFF',
  outline: 'none',
  fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: 'rgba(255,255,255,0.6)',
  marginBottom: 6,
  display: 'block',
}

const hintStyle: React.CSSProperties = {
  fontSize: 11,
  color: 'rgba(255,255,255,0.3)',
  marginTop: 4,
}

export default function CreateAssistantForm({ onSave, onCancel }: CreateAssistantFormProps) {
  const [agentName, setAgentName] = useState('')
  const [introObjective, setIntroObjective] = useState('')
  const [responseGuidelines, setResponseGuidelines] = useState('')
  const [task, setTask] = useState('')
  const [introMessage, setIntroMessage] = useState('')
  const [primaryLanguage, setPrimaryLanguage] = useState('hi-IN')
  const [secondaryLanguage, setSecondaryLanguage] = useState('')
  const [voiceId, setVoiceId] = useState(RINGG_VOICES[0].id)
  const [agentType, setAgentType] = useState<'outbound' | 'inbound'>('outbound')
  const [faq, setFaq] = useState('')
  const [customVarsText, setCustomVarsText] = useState('callee_name, mobile_number')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Filter voices by selected primary language
  const filteredVoices = useMemo(
    () => RINGG_VOICES.filter((v) => v.languages.includes(primaryLanguage)),
    [primaryLanguage]
  )

  // Auto-select first compatible voice when language changes
  const selectedVoice = useMemo(() => {
    const match = filteredVoices.find((v) => v.id === voiceId)
    if (match) return match
    return filteredVoices[0] || RINGG_VOICES[0]
  }, [filteredVoices, voiceId])

  const isValid = agentName.trim() && introObjective.trim() && responseGuidelines.trim() && task.trim() && introMessage.trim()

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isValid) return
    setError(null)
    setSaving(true)

    const customVars = customVarsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    const result = await createRinggAgent({
      agent_name: agentName.trim(),
      introduction_and_objective: introObjective.trim(),
      response_guidelines: responseGuidelines.trim(),
      task: task.trim(),
      intro_message: introMessage.trim(),
      primary_language: primaryLanguage,
      voice_id: selectedVoice.id,
      agent_type: agentType,
      ...(secondaryLanguage ? { secondary_language: secondaryLanguage } : {}),
      ...(faq.trim() ? { faq: faq.trim() } : {}),
      ...(customVars.length > 0 ? { custom_variables: customVars } : {}),
    })

    setSaving(false)
    if (result.success) {
      onSave()
    } else {
      setError(result.error || 'Failed to create agent')
    }
  }, [isValid, agentName, introObjective, responseGuidelines, task, introMessage, primaryLanguage, selectedVoice, agentType, secondaryLanguage, faq, customVarsText, onSave])

  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }}>
      <div style={{ marginBottom: 24 }}>
        <button
          type="button"
          onClick={onCancel}
          style={{
            background: 'none',
            border: 'none',
            color: 'rgba(255,255,255,0.4)',
            cursor: 'pointer',
            fontSize: 13,
            padding: 0,
            fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
            transition: 'color 0.2s',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.4)' }}
        >
          ← Back to Assistants
        </button>
        <h2 style={{ fontSize: 20, fontWeight: 600, color: '#FFF', margin: '12px 0 4px', letterSpacing: '-0.01em' }}>
          Create Voice Agent
        </h2>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.38)', margin: 0 }}>
          Configure a new automated voice calling assistant.
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 12,
        padding: 24,
      }}>
        {/* Agent Name */}
        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Agent Name *</label>
          <input
            type="text"
            placeholder="e.g. Amit from Freight Tiger - Long Stoppage"
            value={agentName}
            onChange={(e) => setAgentName(e.target.value)}
            maxLength={100}
            required
            style={inputStyle}
          />
        </div>

        {/* Introduction & Objective */}
        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Introduction & Objective *</label>
          <textarea
            placeholder="e.g. You are Amit, a logistics coordinator at Freight Tiger. Your role is to call drivers whose vehicles have been stopped for extended periods and understand the reason for the delay."
            value={introObjective}
            onChange={(e) => setIntroObjective(e.target.value)}
            rows={3}
            maxLength={2000}
            required
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
          />
          <div style={hintStyle}>Who is this agent and what is its purpose?</div>
        </div>

        {/* Task */}
        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Task *</label>
          <textarea
            placeholder="e.g. Call the driver, greet them by name, ask why the vehicle is stopped, get an estimated time of departure, and log the response."
            value={task}
            onChange={(e) => setTask(e.target.value)}
            rows={3}
            maxLength={1500}
            required
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
          />
          <div style={hintStyle}>What specific task should the agent perform during the call?</div>
        </div>

        {/* Response Guidelines */}
        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Response Guidelines *</label>
          <textarea
            placeholder="e.g. Be polite and patient. Speak in Hindi. If the driver is rude, remain calm. Keep the conversation under 2 minutes. Always confirm the estimated departure time."
            value={responseGuidelines}
            onChange={(e) => setResponseGuidelines(e.target.value)}
            rows={3}
            maxLength={3000}
            required
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
          />
          <div style={hintStyle}>How should the agent behave and respond?</div>
        </div>

        {/* Intro Message */}
        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Intro Message (first thing agent says) *</label>
          <textarea
            placeholder='e.g. Namaste {callee_name}, main Amit bol raha hoon Freight Tiger se. Aapki gaadi {vehicle_number} kaafi der se ruki hui hai, kya sab theek hai?'
            value={introMessage}
            onChange={(e) => setIntroMessage(e.target.value)}
            rows={2}
            maxLength={500}
            required
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
          />
          <div style={hintStyle}>Use {'{callee_name}'}, {'{vehicle_number}'} etc. for dynamic values</div>
        </div>

        {/* Language + Voice row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18 }}>
          <div>
            <label style={labelStyle}>Primary Language *</label>
            <select
              value={primaryLanguage}
              onChange={(e) => {
                setPrimaryLanguage(e.target.value)
                // Reset voice to first compatible
                const compat = RINGG_VOICES.filter((v) => v.languages.includes(e.target.value))
                if (compat.length > 0 && !compat.find((v) => v.id === voiceId)) {
                  setVoiceId(compat[0].id)
                }
              }}
              style={{ ...inputStyle, appearance: 'auto' }}
            >
              {RINGG_LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Secondary Language</label>
            <select
              value={secondaryLanguage}
              onChange={(e) => setSecondaryLanguage(e.target.value)}
              style={{ ...inputStyle, appearance: 'auto' }}
            >
              <option value="">None</option>
              {RINGG_LANGUAGES.filter((l) => l.value !== primaryLanguage).map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Voice + Agent Type */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18 }}>
          <div>
            <label style={labelStyle}>Voice ({filteredVoices.length} available)</label>
            <select
              value={selectedVoice.id}
              onChange={(e) => setVoiceId(e.target.value)}
              style={{ ...inputStyle, appearance: 'auto' }}
            >
              {filteredVoices.map((v) => (
                <option key={v.id} value={v.id}>{v.name} ({v.gender})</option>
              ))}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Agent Type</label>
            <select
              value={agentType}
              onChange={(e) => setAgentType(e.target.value as 'outbound' | 'inbound')}
              style={{ ...inputStyle, appearance: 'auto' }}
            >
              <option value="outbound">Outbound</option>
              <option value="inbound">Inbound</option>
            </select>
          </div>
        </div>

        {/* Custom Variables */}
        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Custom Variables</label>
          <input
            type="text"
            placeholder="callee_name, mobile_number, vehicle_number, transaction_id"
            value={customVarsText}
            onChange={(e) => setCustomVarsText(e.target.value)}
            style={inputStyle}
          />
          <div style={hintStyle}>Comma-separated variable names. callee_name and mobile_number are always included for outbound agents.</div>
        </div>

        {/* FAQ (optional) */}
        <div style={{ marginBottom: 24 }}>
          <label style={labelStyle}>FAQ (optional)</label>
          <textarea
            placeholder="Q: What if the driver doesn't pick up? A: The system retries 3 times automatically."
            value={faq}
            onChange={(e) => setFaq(e.target.value)}
            rows={3}
            maxLength={5000}
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
          />
        </div>

        {/* Error */}
        {error && (
          <div style={{
            background: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 8,
            padding: 10,
            fontSize: 12,
            color: '#EF4444',
            marginBottom: 16,
          }}>
            {error}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '9px 20px',
              fontSize: 13,
              fontWeight: 500,
              color: 'rgba(255,255,255,0.6)',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 8,
              cursor: 'pointer',
              fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!isValid || saving}
            style={{
              padding: '9px 24px',
              fontSize: 13,
              fontWeight: 600,
              color: '#FFF',
              background: isValid && !saving ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${isValid && !saving ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)'}`,
              borderRadius: 8,
              cursor: isValid && !saving ? 'pointer' : 'not-allowed',
              fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
              minWidth: 140,
            }}
          >
            {saving ? 'Creating…' : 'Create Agent'}
          </button>
        </div>
      </form>
    </div>
  )
}
