import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import {
  createRinggAgent,
  testCall,
  pollCallResult,
  fetchWorkspaceNumbers,
  fetchRinggAssistants,
  generateAgentConfig,
  RINGG_VOICES,
  RINGG_LANGUAGES,
} from '../../data/agentsService'
import type { WorkspaceNumber, PlaygroundGenerateResult, RinggAssistant, AgentMatch } from '../../data/agentsService'

interface VoiceAgentPlaygroundProps {
  onBack: () => void
}

type Step = 1 | 2 | 3 | 4
type CallStatus = 'idle' | 'calling' | 'polling' | 'completed' | 'failed'

const FONT = 'var(--font-family-primary, Inter, sans-serif)'

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  fontSize: 13,
  background: 'rgba(0,0,0,0.3)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  color: '#FFF',
  outline: 'none',
  fontFamily: FONT,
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

const EXAMPLE_PROMPTS = [
  'Call the driver about a 4-hour stoppage near Pune and ask for ETA',
  'Call the warehouse manager to confirm dock availability for an incoming truck',
  'POD confirmation call to the driver in Hindi',
  'Call consignee about delayed shipment ETA in English',
]

export default function VoiceAgentPlayground({ onBack }: VoiceAgentPlaygroundProps) {
  const [step, setStep] = useState<Step>(1)

  // ── Step 1: Describe ──
  const [userPrompt, setUserPrompt] = useState('')
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [isListening, setIsListening] = useState(false)
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const [autoCreating, setAutoCreating] = useState(false)
  const [creationPhase, setCreationPhase] = useState<'generating' | 'creating' | 'configuring'>('generating')
  const [existingAgents, setExistingAgents] = useState<RinggAssistant[]>([])
  const [matchedAgentName, setMatchedAgentName] = useState<string | null>(null)
  const [suggestedMatches, setSuggestedMatches] = useState<AgentMatch[]>([])
  const [pendingConfig, setPendingConfig] = useState<PlaygroundGenerateResult['config'] | null>(null)

  // ── Step 2: Review / Edit config ──
  const [agentName, setAgentName] = useState('')
  const [introObjective, setIntroObjective] = useState('')
  const [responseGuidelines, setResponseGuidelines] = useState('')
  const [task, setTask] = useState('')
  const [introMessage, setIntroMessage] = useState('')
  const [primaryLanguage, setPrimaryLanguage] = useState('hi-IN')
  const [voiceId, setVoiceId] = useState(RINGG_VOICES[0].id)
  const [customVarsText, setCustomVarsText] = useState('callee_name, mobile_number')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  // ── Step 3: Call ──
  const [createdAgentId, setCreatedAgentId] = useState<string | null>(null)
  const [workspaceNumbers, setWorkspaceNumbers] = useState<WorkspaceNumber[]>([])
  const [numbersLoading, setNumbersLoading] = useState(false)
  const [fromNumber, setFromNumber] = useState('')
  const [calleeName, setCalleeName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [customArgsText, setCustomArgsText] = useState('')
  const [callStatus, setCallStatus] = useState<CallStatus>('idle')
  const [callId, setCallId] = useState<string | null>(null)
  const [callError, setCallError] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // ── Step 4: Result ──
  const [callResult, setCallResult] = useState<Record<string, unknown> | null>(null)
  const [analysisReceived, setAnalysisReceived] = useState(false)

  const stopPolling = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null }
  }, [])

  useEffect(() => () => { stopPolling(); recognitionRef.current?.stop() }, [stopPolling])

  // Fetch existing agents on mount for matching
  useEffect(() => {
    fetchRinggAssistants().then(setExistingAgents).catch(() => {})
  }, [])

  // Filter voices by language
  const filteredVoices = useMemo(
    () => RINGG_VOICES.filter((v) => v.languages.includes(primaryLanguage)),
    [primaryLanguage],
  )
  const selectedVoice = useMemo(() => {
    return filteredVoices.find((v) => v.id === voiceId) || filteredVoices[0] || RINGG_VOICES[0]
  }, [filteredVoices, voiceId])

  // ── Speech recognition ──
  const hasSpeechAPI = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)

  const toggleListening = useCallback(() => {
    if (isListening) {
      recognitionRef.current?.stop()
      setIsListening(false)
      return
    }
    const SpeechRecognition = (window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    if (!SpeechRecognition) return
    const recognition = new (SpeechRecognition as new () => SpeechRecognition)()
    recognition.lang = 'en-IN'
    recognition.interimResults = true
    recognition.continuous = false
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript
      }
      setUserPrompt(transcript)
    }
    recognition.onend = () => setIsListening(false)
    recognition.onerror = () => setIsListening(false)
    recognitionRef.current = recognition
    recognition.start()
    setIsListening(true)
  }, [isListening])

  // ── Step 1: Generate config & check for existing matches ──
  const handleGenerate = useCallback(async () => {
    if (!userPrompt.trim()) return
    setGenerating(true)
    setGenError(null)
    setSuggestedMatches([])
    setPendingConfig(null)

    try {
      const agentSummaries = existingAgents.map((a) => ({
        id: a.id,
        name: a.agent_display_name || '',
        label: a.template_label || '',
        type: a.agent_type || 'outbound',
        custom_variables: a.custom_variables ? Object.keys(a.custom_variables) : [],
        call_count: a.call_count || 0,
      }))

      const result: PlaygroundGenerateResult = await generateAgentConfig(userPrompt.trim(), agentSummaries)
      if (!result.success || !result.config) {
        setGenError(result.error || 'Failed to generate config')
        setGenerating(false)
        return
      }

      // Store the generated config
      setPendingConfig(result.config)

      // If matches found → show suggestion panel, let user choose
      if (result.matches && result.matches.length > 0) {
        setSuggestedMatches(result.matches)
        setGenerating(false)
        return
      }

      // No matches → auto-create
      setGenerating(false)
      await createNewAgent(result.config)
    } catch {
      setGenError('Network error — please try again')
      setGenerating(false)
    }
  }, [userPrompt, existingAgents]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Pick an existing agent from suggestions ──
  const handlePickExisting = useCallback(async (match: AgentMatch) => {
    setSuggestedMatches([])
    setAutoCreating(true)
    setCreationPhase('configuring')
    setMatchedAgentName(match.agentName)
    setCreatedAgentId(match.agentId)
    setAgentName(match.agentName)

    const matched = existingAgents.find((a) => a.id === match.agentId)
    const vars = matched?.custom_variables ? Object.keys(matched.custom_variables) : ['callee_name', 'mobile_number']
    const argsTemplate = vars.filter((v) => v !== 'callee_name' && v !== 'mobile_number').map((k) => `${k}: `).join('\n')
    setCustomArgsText(argsTemplate)

    setNumbersLoading(true)
    fetchWorkspaceNumbers().then((nums) => {
      setWorkspaceNumbers(nums)
      if (nums.length > 0) setFromNumber(nums[0].number)
      setNumbersLoading(false)
    })

    setStep(3)
    setAutoCreating(false)
  }, [existingAgents])

  // ── Create a brand-new agent from the pending config ──
  const createNewAgent = useCallback(async (configOverride?: PlaygroundGenerateResult['config']) => {
    const c = configOverride || pendingConfig
    if (!c) return

    setSuggestedMatches([])
    setAutoCreating(true)
    setCreationPhase('creating')
    setMatchedAgentName(null)
    setGenError(null)

    setAgentName(c.agent_name || '')
    setIntroObjective(c.introduction_and_objective || '')
    setResponseGuidelines(c.response_guidelines || '')
    setTask(c.task || '')
    setIntroMessage(c.intro_message || '')
    if (c.primary_language) setPrimaryLanguage(c.primary_language)
    if (c.voice_id) setVoiceId(c.voice_id)
    const customVars = Array.isArray(c.custom_variables) ? c.custom_variables : ['callee_name', 'mobile_number']
    setCustomVarsText(customVars.join(', '))

    const createResult = await createRinggAgent({
      agent_name: (c.agent_name || '').trim(),
      introduction_and_objective: (c.introduction_and_objective || '').trim(),
      response_guidelines: (c.response_guidelines || '').trim(),
      task: (c.task || '').trim(),
      intro_message: (c.intro_message || '').trim(),
      primary_language: c.primary_language || primaryLanguage,
      voice_id: c.voice_id || selectedVoice.id,
      agent_type: 'outbound',
      custom_variables: customVars,
    })

    if (!createResult.success) {
      setGenError(createResult.error || 'Failed to create agent')
      setAutoCreating(false)
      return
    }

    setCreatedAgentId(createResult.agentId || null)
    setCreationPhase('configuring')

    const argsTemplate = customVars.filter((v) => v !== 'callee_name' && v !== 'mobile_number').map((k) => `${k}: `).join('\n')
    setCustomArgsText(argsTemplate)
    setNumbersLoading(true)
    fetchWorkspaceNumbers().then((nums) => {
      setWorkspaceNumbers(nums)
      if (nums.length > 0) setFromNumber(nums[0].number)
      setNumbersLoading(false)
    })

    setStep(3)
    setAutoCreating(false)
  }, [pendingConfig, primaryLanguage, selectedVoice]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Step 3 → 4: Make call ──
  const handleMakeCall = useCallback(async () => {
    if (!createdAgentId || !calleeName.trim() || !phoneNumber.trim() || !fromNumber.trim()) return
    setCallError(null)
    setCallResult(null)
    setCallStatus('calling')

    let mobile = phoneNumber.trim()
    if (!mobile.startsWith('+')) mobile = `+91${mobile}`

    const customArgs: Record<string, string> = { callee_name: calleeName.trim() }
    if (customArgsText.trim()) {
      customArgsText.split('\n').forEach((line) => {
        const idx = line.indexOf(':')
        if (idx > 0) {
          const key = line.slice(0, idx).trim()
          const val = line.slice(idx + 1).trim()
          if (key && val) customArgs[key] = val
        }
      })
    }

    const result = await testCall({
      name: calleeName.trim(),
      mobile_number: mobile,
      agent_id: createdAgentId,
      from_number: fromNumber.trim(),
      custom_args_values: customArgs,
      call_config: {
        idle_timeout_warning: 5,
        idle_timeout_end: 10,
        max_call_length: 120,
        call_retry_config: { retry_count: 1, retry_busy: 30, retry_not_picked: 30, retry_failed: 30 },
        call_time: { call_start_time: '00:00', call_end_time: '23:59', timezone: 'Asia/Kolkata' },
      },
    })

    if (!result.success) {
      setCallStatus('failed')
      setCallError(result.error || 'Call failed')
      return
    }

    setCallId(result.callId || null)
    setCallStatus('polling')

    if (result.callId) {
      let attempts = 0
      pollRef.current = setInterval(async () => {
        attempts++
        try {
          const poll = await pollCallResult(result.callId!)
          if (poll.status === 'completed') {
            const data = poll.data as Record<string, unknown> ?? null
            const hasAnalysis = (poll as Record<string, unknown>).has_analysis === true
            setCallResult(data)
            setCallStatus('completed')
            setStep(4)
            if (hasAnalysis) {
              setAnalysisReceived(true)
              stopPolling()
            }
            // Keep polling for analysis if not yet received (max 90 more polls)
          } else if (attempts > 150) {
            stopPolling()
            setCallStatus('completed')
            setCallResult({ _timeout: true })
            setStep(4)
          }
        } catch { /* keep polling */ }
      }, 5000)
    }
  }, [createdAgentId, calleeName, phoneNumber, fromNumber, customArgsText, stopPolling])

  // ── Reset ──
  const handleStartOver = useCallback(() => {
    stopPolling()
    setStep(1)
    setUserPrompt('')
    setGenError(null)
    setAgentName('')
    setIntroObjective('')
    setResponseGuidelines('')
    setTask('')
    setIntroMessage('')
    setPrimaryLanguage('hi-IN')
    setVoiceId(RINGG_VOICES[0].id)
    setCustomVarsText('callee_name, mobile_number')
    setCreateError(null)
    setCreatedAgentId(null)
    setCalleeName('')
    setPhoneNumber('')
    setFromNumber('')
    setCustomArgsText('')
    setCallStatus('idle')
    setCallId(null)
    setCallError(null)
    setCallResult(null)
    setAnalysisReceived(false)
    setAutoCreating(false)
    setCreationPhase('generating')
    setMatchedAgentName(null)
    setSuggestedMatches([])
    setPendingConfig(null)
  }, [stopPolling])

  const isStep3Valid = calleeName.trim() && phoneNumber.trim() && fromNumber.trim()
  const isBusy = callStatus === 'calling' || callStatus === 'polling'

  // ── Stepper indicator ──
  const stepLabels = ['Describe', 'Create', 'Call', 'Result']

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        style={{
          background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)',
          cursor: 'pointer', fontSize: 13, padding: 0, fontFamily: FONT,
          transition: 'color 0.2s',
        }}
        onMouseEnter={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}
        onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.4)' }}
      >
        ← Back to Voice Agents
      </button>

      <h2 style={{ fontSize: 20, fontWeight: 600, color: '#FFF', margin: '12px 0 4px', letterSpacing: '-0.01em', fontFamily: FONT }}>
        Playground
      </h2>
      <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.38)', margin: '0 0 24px', fontFamily: FONT }}>
        Describe a scenario, auto-generate an agent, make a test call — all in one flow.
      </p>

      {/* ── Stepper ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0, marginBottom: 32 }}>
        {stepLabels.map((label, i) => {
          const stepNum = (i + 1) as Step
          const effectiveStep = autoCreating ? 2 : step
          const isActive = effectiveStep === stepNum
          const isCompleted = effectiveStep > stepNum
          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: '50%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 12, fontWeight: 700, fontFamily: FONT,
                  background: isCompleted ? 'rgba(34,197,94,0.2)' : isActive ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.04)',
                  border: `2px solid ${isCompleted ? 'rgba(34,197,94,0.5)' : isActive ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.08)'}`,
                  color: isCompleted ? '#22C55E' : isActive ? '#FFF' : 'rgba(255,255,255,0.25)',
                  transition: 'all 0.3s',
                }}>
                  {isCompleted ? '✓' : stepNum}
                </div>
                <span style={{
                  fontSize: 10, fontWeight: 600, letterSpacing: '0.03em',
                  color: isActive ? 'rgba(255,255,255,0.7)' : isCompleted ? 'rgba(34,197,94,0.6)' : 'rgba(255,255,255,0.2)',
                  fontFamily: FONT, textTransform: 'uppercase',
                }}>
                  {label}
                </span>
              </div>
              {i < 3 && (
                <div style={{
                  width: 48, height: 2, margin: '0 8px', marginBottom: 20,
                  background: effectiveStep > stepNum + 1 ? 'rgba(34,197,94,0.3)' : effectiveStep > stepNum ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.06)',
                  borderRadius: 1, transition: 'all 0.3s',
                }} />
              )}
            </div>
          )
        })}
      </div>

      {/* ── Step 1: Describe ── */}
      {step === 1 && !autoCreating && suggestedMatches.length === 0 && (
        <div style={{
          background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 12, padding: 24,
        }}>
          <label style={labelStyle}>Describe your call scenario</label>
          <div style={{ position: 'relative' }}>
            <textarea
              placeholder="e.g. Call the truck driver in Hindi about a 4-hour stoppage near Pune. Ask why they stopped and when they'll resume."
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              rows={5}
              disabled={generating}
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6, paddingRight: hasSpeechAPI ? 48 : 12 }}
            />
            {hasSpeechAPI && (
              <button
                type="button"
                onClick={toggleListening}
                disabled={generating}
                title={isListening ? 'Stop listening' : 'Speak your scenario'}
                style={{
                  position: 'absolute', right: 8, top: 8,
                  width: 34, height: 34, borderRadius: '50%',
                  border: 'none', cursor: 'pointer',
                  background: isListening ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.08)',
                  color: isListening ? '#EF4444' : 'rgba(255,255,255,0.5)',
                  fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  animation: isListening ? 'pulse 1.2s infinite' : 'none',
                  transition: 'all 0.2s',
                }}
              >
                🎤
              </button>
            )}
          </div>
          <div style={hintStyle}>Type or use the microphone to describe what the AI agent should do on the call.</div>

          {/* Example prompt chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            {EXAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setUserPrompt(prompt)}
                disabled={generating}
                style={{
                  padding: '6px 12px', fontSize: 11, borderRadius: 16,
                  background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)',
                  color: 'rgba(255,255,255,0.45)', cursor: 'pointer', fontFamily: FONT,
                  transition: 'all 0.2s', whiteSpace: 'nowrap',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = 'rgba(255,255,255,0.45)' }}
              >
                {prompt}
              </button>
            ))}
          </div>

          {genError && (
            <div style={{
              marginTop: 14, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.15)',
              borderRadius: 8, padding: 10, fontSize: 12, color: '#EF4444',
            }}>
              {genError}
            </div>
          )}

          <div style={{ marginTop: 20, display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={!userPrompt.trim() || generating}
              style={{
                padding: '10px 28px', fontSize: 13, fontWeight: 600, color: '#FFF',
                background: userPrompt.trim() && !generating ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${userPrompt.trim() && !generating ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)'}`,
                borderRadius: 8, cursor: userPrompt.trim() && !generating ? 'pointer' : 'not-allowed',
                fontFamily: FONT, transition: 'all 0.2s', minWidth: 140,
              }}
            >
              {generating ? 'Generating...' : 'Generate Agent Config'}
            </button>
          </div>
        </div>
      )}

      {/* ── Suggestion panel: existing agents match ── */}
      {suggestedMatches.length > 0 && !autoCreating && (
        <div style={{
          background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 12, padding: 24,
        }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#FFF', marginBottom: 6, fontFamily: FONT }}>
            Existing agents found
          </div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', marginBottom: 20, fontFamily: FONT, lineHeight: 1.5 }}>
            We found {suggestedMatches.length} agent{suggestedMatches.length > 1 ? 's' : ''} that already match your scenario.
            Pick one to use it directly, or create a brand-new agent.
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
            {suggestedMatches.map((m) => (
              <button
                key={m.agentId}
                type="button"
                onClick={() => handlePickExisting(m)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 14,
                  padding: '14px 16px', borderRadius: 10, cursor: 'pointer',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)',
                  textAlign: 'left', fontFamily: FONT, transition: 'all 0.2s',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(34,197,94,0.08)'; e.currentTarget.style.borderColor = 'rgba(34,197,94,0.3)' }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)' }}
              >
                <div style={{
                  width: 36, height: 36, borderRadius: '50%',
                  background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.25)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 16, flexShrink: 0,
                }}>
                  📞
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#FFF', marginBottom: 2 }}>
                    {m.agentName}
                  </div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', display: 'flex', gap: 10 }}>
                    <span style={{
                      background: 'rgba(34,197,94,0.1)', color: 'rgba(34,197,94,0.8)',
                      padding: '1px 6px', borderRadius: 4, fontSize: 10, fontWeight: 600,
                    }}>
                      {m.reason}
                    </span>
                    {m.callCount > 0 && <span>{m.callCount} call{m.callCount !== 1 ? 's' : ''} made</span>}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', fontWeight: 500 }}>
                  Use this →
                </div>
              </button>
            ))}
          </div>

          <div style={{
            borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 16,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <button
              type="button"
              onClick={() => { setSuggestedMatches([]); setPendingConfig(null) }}
              style={{
                padding: '9px 20px', fontSize: 13, fontWeight: 500,
                color: 'rgba(255,255,255,0.5)', background: 'none',
                border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8,
                cursor: 'pointer', fontFamily: FONT,
              }}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => createNewAgent()}
              style={{
                padding: '10px 24px', fontSize: 13, fontWeight: 600, color: '#FFF',
                background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 8, cursor: 'pointer', fontFamily: FONT, transition: 'all 0.2s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.16)' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)' }}
            >
              + Create New Agent Instead
            </button>
          </div>
        </div>
      )}

      {/* ── Loading overlay while auto-creating ── */}
      {autoCreating && (
        <div style={{
          background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 12, padding: '60px 24px',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          textAlign: 'center', minHeight: 340,
        }}>
          {/* Animated rings */}
          <div style={{ position: 'relative', width: 64, height: 64, marginBottom: 28 }}>
            <div style={{
              position: 'absolute', inset: 0, borderRadius: '50%',
              border: '3px solid rgba(255,255,255,0.06)',
              borderTopColor: 'rgba(255,255,255,0.5)',
              animation: 'spin 1s linear infinite',
            }} />
            <div style={{
              position: 'absolute', inset: 8, borderRadius: '50%',
              border: '2px solid rgba(255,255,255,0.04)',
              borderTopColor: 'rgba(96,165,250,0.5)',
              animation: 'spin 1.5s linear infinite reverse',
            }} />
            <div style={{
              position: 'absolute', inset: 18, borderRadius: '50%',
              border: '2px solid rgba(255,255,255,0.03)',
              borderTopColor: 'rgba(34,197,94,0.5)',
              animation: 'spin 2s linear infinite',
            }} />
          </div>

          <div style={{ fontSize: 16, fontWeight: 600, color: '#FFF', fontFamily: FONT, marginBottom: 8 }}>
            {creationPhase === 'creating' && 'Building your AI voice agent...'}
            {creationPhase === 'configuring' && 'Finalizing setup...'}
          </div>

          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.35)', fontFamily: FONT, maxWidth: 400, lineHeight: 1.6 }}>
            {creationPhase === 'creating' && 'Deploying a custom voice agent on the Ringg AI platform with optimized call settings and webhook integrations.'}
            {creationPhase === 'configuring' && 'Setting up call analytics and loading your workspace phone numbers.'}
          </div>

          {/* Phase indicator dots */}
          <div style={{ display: 'flex', gap: 8, marginTop: 28 }}>
            {(['creating', 'configuring'] as const).map((phase) => (
              <div key={phase} style={{
                width: 8, height: 8, borderRadius: '50%',
                background: creationPhase === phase ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.08)',
                transition: 'all 0.3s',
                animation: creationPhase === phase ? 'pulse 1.2s infinite' : 'none',
              }} />
            ))}
          </div>
        </div>
      )}

      {/* ── Step 3: Call ── */}
      {step === 3 && (
        <div style={{
          background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 12, padding: 24,
        }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#FFF', marginBottom: 4, fontFamily: FONT }}>
            Make a Test Call
          </div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', marginBottom: 18, fontFamily: FONT }}>
            {matchedAgentName ? (
              <>Using existing agent <span style={{ color: 'rgba(34,197,94,0.85)', fontWeight: 600 }}>{matchedAgentName}</span>. Now test it with a real call.</>
            ) : (
              <>Agent created successfully{createdAgentId ? ` (${createdAgentId})` : ''}. Now test it with a real call.</>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div>
              <label style={labelStyle}>Callee Name *</label>
              <input type="text" placeholder="e.g. Rajesh Kumar" value={calleeName} onChange={(e) => setCalleeName(e.target.value)} disabled={isBusy} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Phone Number *</label>
              <input type="tel" placeholder="e.g. 9876543210" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} disabled={isBusy} style={inputStyle} />
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginTop: 2 }}>+91 added if no country code</div>
            </div>
          </div>

          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>From Number *</label>
            {numbersLoading ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0' }}>
                <div style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,0.08)', borderTopColor: 'rgba(255,255,255,0.35)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)' }}>Loading numbers...</span>
              </div>
            ) : workspaceNumbers.length > 0 ? (
              <select value={fromNumber} onChange={(e) => setFromNumber(e.target.value)} disabled={isBusy} style={{ ...inputStyle, maxWidth: 360, appearance: 'auto' }}>
                {workspaceNumbers.map((wn) => (
                  <option key={wn.id} value={wn.number}>
                    {wn.number}{wn.agent ? ` — ${wn.agent.agent_display_name}` : ''}{wn.call_count > 0 ? ` (${wn.call_count} calls)` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input type="tel" placeholder="e.g. +912269976754" value={fromNumber} onChange={(e) => setFromNumber(e.target.value)} disabled={isBusy} style={{ ...inputStyle, maxWidth: 280 }} />
            )}
          </div>

          {/* Custom Args */}
          {customArgsText && (
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Custom Variables</label>
              <textarea value={customArgsText} onChange={(e) => setCustomArgsText(e.target.value)} disabled={isBusy} rows={3} style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }} placeholder={'vehicle_number: MH12AB1234'} />
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginTop: 2 }}>One per line: key: value</div>
            </div>
          )}

          {callError && (
            <div style={{
              background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.15)',
              borderRadius: 8, padding: 10, fontSize: 12, color: '#EF4444', marginBottom: 14,
            }}>
              {callError}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              type="button"
              onClick={handleMakeCall}
              disabled={!isStep3Valid || isBusy}
              style={{
                padding: '10px 28px', fontSize: 13, fontWeight: 600, color: '#FFF',
                background: isStep3Valid && !isBusy ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${isStep3Valid && !isBusy ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)'}`,
                borderRadius: 8, cursor: isStep3Valid && !isBusy ? 'pointer' : 'not-allowed',
                fontFamily: FONT, minWidth: 130,
              }}
            >
              {isBusy ? 'Calling...' : 'Make Call'}
            </button>

            {/* Status indicator */}
            {callStatus !== 'idle' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
                <div style={{
                  width: 7, height: 7, borderRadius: '50%',
                  background: callStatus === 'completed' ? '#22C55E' : callStatus === 'failed' ? '#EF4444' : 'rgba(255,255,255,0.7)',
                  animation: isBusy ? 'pulse 1.5s infinite' : 'none',
                }} />
                <span style={{
                  fontSize: 11,
                  color: callStatus === 'completed' ? '#22C55E' : callStatus === 'failed' ? '#EF4444' : 'rgba(255,255,255,0.7)',
                }}>
                  {callStatus === 'calling' ? 'Initiating call...' : callStatus === 'polling' ? 'Call in progress...' : callStatus === 'completed' ? 'Completed' : callStatus === 'failed' ? 'Failed' : ''}
                </span>
                {callId && <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginLeft: 8 }}>{callId}</span>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Step 4: Result ── */}
      {step === 4 && (
        <div style={{
          background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 12, padding: 24,
        }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#FFF', marginBottom: 16, fontFamily: FONT }}>
            Call Result
          </div>

          {callResult && !callResult._timeout && (() => {
            const analysisData = callResult.analysis_data as Record<string, string> | undefined
            const transcript = callResult.transcript as Array<Record<string, string>> | undefined
            const duration = callResult.call_duration as number | undefined
            const agentMsgs = callResult.agent_message_count as number | undefined
            const userMsgs = callResult.user_message_count as number | undefined
            const subStatus = callResult.sub_status as string | undefined
            const callCost = callResult.call_cost as number | undefined

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Analysis Data */}
                {analysisData && Object.keys(analysisData).length > 0 ? (
                  <div style={{
                    background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.15)',
                    borderRadius: 10, padding: 14,
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(34,197,94,0.8)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                      Analysis
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      {Object.entries(analysisData).map(([key, val]) => (
                        <div key={key}>
                          <div style={{ fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>
                            {key.replace(/_/g, ' ')}
                          </div>
                          <div style={{ fontSize: 13, color: '#FFF', fontWeight: 500 }}>{val || '—'}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : !analysisReceived && (
                  <div style={{
                    background: 'rgba(234,179,8,0.06)', border: '1px solid rgba(234,179,8,0.15)',
                    borderRadius: 10, padding: 14, display: 'flex', alignItems: 'center', gap: 10,
                  }}>
                    <div style={{ width: 16, height: 16, border: '2px solid rgba(234,179,8,0.5)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
                    <div style={{ fontSize: 12, color: 'rgba(234,179,8,0.8)', fontWeight: 500 }}>
                      Waiting for call analysis...
                    </div>
                  </div>
                )}

                {/* Call Meta */}
                <div style={{
                  display: 'flex', gap: 16, padding: '10px 14px',
                  background: 'rgba(255,255,255,0.03)', borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.05)', flexWrap: 'wrap',
                }}>
                  {subStatus && (
                    <div>
                      <div style={{ fontSize: 9, fontWeight: 600, color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Status</div>
                      <div style={{ fontSize: 12, color: subStatus === 'ACCEPTED' ? '#22C55E' : 'rgba(255,255,255,0.7)', fontWeight: 600 }}>{subStatus}</div>
                    </div>
                  )}
                  {duration != null && (
                    <div>
                      <div style={{ fontSize: 9, fontWeight: 600, color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Duration</div>
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>{Math.round(duration)}s</div>
                    </div>
                  )}
                  {(agentMsgs != null || userMsgs != null) && (
                    <div>
                      <div style={{ fontSize: 9, fontWeight: 600, color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Messages</div>
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>Agent: {agentMsgs ?? 0} · User: {userMsgs ?? 0}</div>
                    </div>
                  )}
                  {callCost != null && (
                    <div>
                      <div style={{ fontSize: 9, fontWeight: 600, color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cost</div>
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>₹{callCost}</div>
                    </div>
                  )}
                </div>

                {/* Transcript */}
                {Array.isArray(transcript) && transcript.length > 0 && (
                  <div style={{
                    background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(255,255,255,0.05)',
                    borderRadius: 10, padding: 14, maxHeight: 300, overflow: 'auto',
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                      Transcript
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {transcript.map((msg, i) => {
                        const isBot = 'bot' in msg
                        const text = msg.bot || msg.user || ''
                        return (
                          <div key={msg.message_id || i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                            <div style={{
                              fontSize: 9, fontWeight: 700,
                              color: isBot ? 'rgba(96,165,250,0.7)' : 'rgba(255,255,255,0.4)',
                              textTransform: 'uppercase', letterSpacing: '0.04em',
                              minWidth: 36, paddingTop: 2, flexShrink: 0,
                            }}>
                              {isBot ? 'Agent' : 'User'}
                            </div>
                            <div style={{
                              fontSize: 12,
                              color: isBot ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.85)',
                              lineHeight: 1.55,
                            }}>
                              {text}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          {callResult?._timeout && (
            <div style={{
              background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 8, padding: 14, fontSize: 12, color: 'rgba(255,255,255,0.5)',
            }}>
              Call completed (poll timeout — check dashboard for details).
            </div>
          )}

          {!callResult && (
            <div style={{ padding: '20px 0', fontSize: 13, color: 'rgba(255,255,255,0.35)', fontFamily: FONT }}>
              No result data available.
            </div>
          )}

          <div style={{ marginTop: 20 }}>
            <button
              type="button"
              onClick={handleStartOver}
              style={{
                padding: '10px 28px', fontSize: 13, fontWeight: 600, color: '#FFF',
                background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: 8, cursor: 'pointer', fontFamily: FONT,
              }}
            >
              Start Over
            </button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
