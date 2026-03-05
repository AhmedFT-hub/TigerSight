import { useState, useRef, useCallback, useEffect } from 'react'
import { testCall, pollCallResult, fetchAgentDetails, fetchWorkspaceNumbers } from '../../data/agentsService'
import type { AssistantDisplayItem, AgentDetails, WorkspaceNumber } from '../../data/agentsService'

interface TestCallModalProps {
  item: AssistantDisplayItem
  onClose: () => void
}

type CallStatus = 'idle' | 'calling' | 'polling' | 'completed' | 'failed'

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 11px',
  fontSize: 12,
  background: 'rgba(0,0,0,0.3)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 7,
  color: '#FFF',
  outline: 'none',
  fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 600,
  color: 'rgba(255,255,255,0.35)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  marginBottom: 4,
  display: 'block',
}

export default function TestCallModal({ item, onClose }: TestCallModalProps) {
  const [details, setDetails] = useState<AgentDetails | null>(null)

  // Workspace numbers
  const [workspaceNumbers, setWorkspaceNumbers] = useState<WorkspaceNumber[]>([])
  const [numbersLoading, setNumbersLoading] = useState(true)

  // Mandatory fields
  const [calleeName, setCalleeName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [fromNumber, setFromNumber] = useState('')

  // Advanced fields
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [customArgsText, setCustomArgsText] = useState('')
  const [maxCallLength, setMaxCallLength] = useState('120')
  const [retryCount, setRetryCount] = useState('1')
  const [callStartTime, setCallStartTime] = useState('00:00')
  const [callEndTime, setCallEndTime] = useState('23:59')

  // Call state
  const [callStatus, setCallStatus] = useState<CallStatus>('idle')
  const [callId, setCallId] = useState<string | null>(null)
  const [callResult, setCallResult] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  useEffect(() => () => stopPolling(), [stopPolling])

  // Fetch workspace numbers
  useEffect(() => {
    setNumbersLoading(true)
    fetchWorkspaceNumbers().then((nums) => {
      setWorkspaceNumbers(nums)
      if (nums.length > 0 && !fromNumber) {
        setFromNumber(nums[0].number)
      }
      setNumbersLoading(false)
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch agent details for pre-filling custom vars
  useEffect(() => {
    if (!item.ringgAgentId) return
    fetchAgentDetails(item.ringgAgentId).then(setDetails)
  }, [item.ringgAgentId])

  // Pre-fill custom args
  useEffect(() => {
    if (!details?.agent_config?.custom_variables) return
    const entries = Object.entries(details.agent_config.custom_variables)
      .filter(([k]) => k !== 'callee_name' && k !== 'mobile_number')
      .map(([k]) => `${k}: `)
      .join('\n')
    if (entries && !customArgsText) setCustomArgsText(entries)
  }, [details]) // eslint-disable-line react-hooks/exhaustive-deps

  const isValid = calleeName.trim() && phoneNumber.trim() && fromNumber.trim()
  const isBusy = callStatus === 'calling' || callStatus === 'polling'

  const handleTestCall = useCallback(async () => {
    if (!isValid) return
    setError(null)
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
      agent_id: item.ringgAgentId || item.id,
      from_number: fromNumber.trim(),
      custom_args_values: customArgs,
      call_config: {
        idle_timeout_warning: 5,
        idle_timeout_end: 10,
        max_call_length: parseInt(maxCallLength) || 120,
        call_retry_config: {
          retry_count: parseInt(retryCount) || 1,
          retry_busy: 30,
          retry_not_picked: 30,
          retry_failed: 30,
        },
        call_time: {
          call_start_time: callStartTime,
          call_end_time: callEndTime,
          timezone: 'Asia/Kolkata',
        },
      },
    })

    if (!result.success) {
      setCallStatus('failed')
      setError(result.error || 'Call failed')
      return
    }

    setCallId(result.callId || null)
    setCallStatus('polling')

    if (result.callId) {
      let attempts = 0
      pollRef.current = setInterval(async () => {
        try {
          attempts++
          const poll = await pollCallResult(result.callId!)
          if (poll.status === 'completed') {
            stopPolling()
            setCallStatus('completed')
            setCallResult(poll.data as Record<string, unknown> ?? null)
          } else if (poll.status === 'partial') {
            // Show partial call data while waiting for analysis
            setCallResult(poll.data as Record<string, unknown> ?? null)
          } else if (attempts > 60) {
            stopPolling()
            setCallStatus('completed')
            setCallResult({ _timeout: true })
          }
        } catch (err) {
          console.error('[TestCallModal] Poll error:', err)
          // Don't crash — just keep polling
        }
      }, 5000)
    }
  }, [isValid, calleeName, phoneNumber, fromNumber, customArgsText, maxCallLength, retryCount, callStartTime, callEndTime, item.ringgAgentId, item.id, stopPolling])

  const statusColor: Record<CallStatus, string> = {
    idle: 'rgba(255,255,255,0.3)',
    calling: 'rgba(255,255,255,0.7)',
    polling: 'rgba(255,255,255,0.7)',
    completed: '#22C55E',
    failed: '#EF4444',
  }

  const statusLabel: Record<CallStatus, string> = {
    idle: 'Ready',
    calling: 'Initiating call...',
    polling: 'Call in progress...',
    completed: 'Completed',
    failed: 'Failed',
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={isBusy ? undefined : onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.6)',
          zIndex: 999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          animation: 'modalFadeIn 0.2s ease',
        }}
      >
        {/* Modal */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: 520,
            maxWidth: '92vw',
            maxHeight: '85vh',
            overflow: 'auto',
            background: 'rgba(18, 18, 20, 0.98)',
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 14,
            animation: 'modalScaleIn 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
            fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
          }}
        >
          {/* Header */}
          <div style={{
            padding: '18px 22px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#FFF' }}>Test Call</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 2 }}>{item.name}</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 8,
                color: 'rgba(255,255,255,0.5)',
                cursor: isBusy ? 'not-allowed' : 'pointer',
                fontSize: 14,
                width: 32,
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ✕
            </button>
          </div>

          {/* Form */}
          <div style={{ padding: '18px 22px' }}>
            {/* Mandatory fields */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={labelStyle}>Callee Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Rajesh Kumar"
                  value={calleeName}
                  onChange={(e) => setCalleeName(e.target.value)}
                  disabled={isBusy}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Phone Number *</label>
                <input
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  disabled={isBusy}
                  style={inputStyle}
                />
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginTop: 2 }}>
                  +91 added automatically if no country code
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>From Number *</label>
              {numbersLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0' }}>
                  <div style={{
                    width: 14,
                    height: 14,
                    border: '2px solid rgba(255,255,255,0.08)',
                    borderTopColor: 'rgba(255,255,255,0.35)',
                    borderRadius: '50%',
                    animation: 'spin 0.8s linear infinite',
                  }} />
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)' }}>Loading numbers...</span>
                </div>
              ) : workspaceNumbers.length > 0 ? (
                <select
                  value={fromNumber}
                  onChange={(e) => setFromNumber(e.target.value)}
                  disabled={isBusy}
                  style={{ ...inputStyle, maxWidth: 320, appearance: 'auto' }}
                >
                  {workspaceNumbers.map((wn) => (
                    <option key={wn.id} value={wn.number}>
                      {wn.number}{wn.agent ? ` — ${wn.agent.agent_display_name}` : ''}{wn.call_count > 0 ? ` (${wn.call_count} calls)` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="tel"
                  placeholder="e.g. +912269976754"
                  value={fromNumber}
                  onChange={(e) => setFromNumber(e.target.value)}
                  disabled={isBusy}
                  style={{ ...inputStyle, maxWidth: 240 }}
                />
              )}
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginTop: 2 }}>
                {workspaceNumbers.length > 0 ? 'Select a provisioned workspace number' : 'Enter a provisioned workspace number'}
              </div>
            </div>

            {/* Advanced accordion */}
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              disabled={isBusy}
              style={{
                background: 'none',
                border: 'none',
                color: 'rgba(255,255,255,0.35)',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 500,
                padding: '4px 0',
                fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                marginBottom: showAdvanced ? 10 : 16,
              }}
            >
              <span style={{
                display: 'inline-block',
                transition: 'transform 0.2s',
                transform: showAdvanced ? 'rotate(90deg)' : 'rotate(0deg)',
                fontSize: 10,
              }}>
                ▶
              </span>
              Advanced Options
            </button>

            {showAdvanced && (
              <div style={{
                padding: 14,
                marginBottom: 16,
                background: 'rgba(0,0,0,0.12)',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.04)',
              }}>
                <div style={{ marginBottom: 10 }}>
                  <label style={labelStyle}>Custom Variables</label>
                  <textarea
                    placeholder={'vehicle_number: MH12AB1234\ntransaction_id: TXN-001'}
                    value={customArgsText}
                    onChange={(e) => setCustomArgsText(e.target.value)}
                    disabled={isBusy}
                    rows={3}
                    style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
                  />
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginTop: 2 }}>
                    One per line: key: value
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8 }}>
                  <div>
                    <label style={labelStyle}>Max Duration (s)</label>
                    <input type="number" value={maxCallLength} onChange={(e) => setMaxCallLength(e.target.value)} disabled={isBusy} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Retries</label>
                    <input type="number" value={retryCount} onChange={(e) => setRetryCount(e.target.value)} disabled={isBusy} min={0} max={5} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Start Time</label>
                    <input type="time" value={callStartTime} onChange={(e) => setCallStartTime(e.target.value)} disabled={isBusy} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>End Time</label>
                    <input type="time" value={callEndTime} onChange={(e) => setCallEndTime(e.target.value)} disabled={isBusy} style={inputStyle} />
                  </div>
                </div>
              </div>
            )}

            {/* Actions */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                type="button"
                onClick={handleTestCall}
                disabled={!isValid || isBusy}
                style={{
                  padding: '9px 24px',
                  fontSize: 12,
                  fontWeight: 600,
                  color: isValid && !isBusy ? '#FFF' : 'rgba(255,255,255,0.3)',
                  background: isValid && !isBusy ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${isValid && !isBusy ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)'}`,
                  borderRadius: 8,
                  cursor: isValid && !isBusy ? 'pointer' : 'not-allowed',
                  fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
                  transition: 'all 0.2s',
                }}
              >
                {isBusy ? 'Calling...' : 'Initiate Call'}
              </button>

              {!isBusy && callStatus === 'idle' && (
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: '9px 16px',
                    fontSize: 12,
                    color: 'rgba(255,255,255,0.35)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
                  }}
                >
                  Cancel
                </button>
              )}

              {/* Status indicator */}
              {callStatus !== 'idle' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
                  <div style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: statusColor[callStatus],
                    animation: isBusy ? 'pulse 1.5s infinite' : 'none',
                  }} />
                  <span style={{ fontSize: 11, color: statusColor[callStatus] }}>
                    {statusLabel[callStatus]}
                  </span>
                  {callId && (
                    <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginLeft: 8 }}>{callId}</span>
                  )}
                </div>
              )}
            </div>

            {/* Call Result */}
            {callResult && !callResult._timeout && (() => {
              const analysisData = callResult.analysis_data as Record<string, string> | undefined
              const transcript = callResult.transcript as Array<Record<string, string>> | undefined
              const duration = callResult.call_duration as number | undefined
              const agentMsgs = callResult.agent_message_count as number | undefined
              const userMsgs = callResult.user_message_count as number | undefined
              const subStatus = callResult.sub_status as string | undefined
              const callCost = callResult.call_cost as number | undefined

              return (
                <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {/* Analysis Data — most important */}
                  {analysisData && Object.keys(analysisData).length > 0 && (
                    <div style={{
                      background: 'rgba(34,197,94,0.06)',
                      border: '1px solid rgba(34,197,94,0.15)',
                      borderRadius: 10,
                      padding: 14,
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
                            <div style={{ fontSize: 13, color: '#FFF', fontWeight: 500 }}>
                              {val || '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Call Meta */}
                  <div style={{
                    display: 'flex',
                    gap: 16,
                    padding: '10px 14px',
                    background: 'rgba(255,255,255,0.03)',
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.05)',
                    flexWrap: 'wrap',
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
                      background: 'rgba(0,0,0,0.15)',
                      border: '1px solid rgba(255,255,255,0.05)',
                      borderRadius: 10,
                      padding: 14,
                      maxHeight: 260,
                      overflow: 'auto',
                    }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                        Transcript
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {transcript.map((msg, i) => {
                          const isBot = 'bot' in msg
                          const text = msg.bot || msg.user || ''
                          return (
                            <div key={msg.message_id || i} style={{
                              display: 'flex',
                              gap: 8,
                              alignItems: 'flex-start',
                            }}>
                              <div style={{
                                fontSize: 9,
                                fontWeight: 700,
                                color: isBot ? 'rgba(96,165,250,0.7)' : 'rgba(255,255,255,0.4)',
                                textTransform: 'uppercase',
                                letterSpacing: '0.04em',
                                minWidth: 36,
                                paddingTop: 2,
                                flexShrink: 0,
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

            {/* Poll timeout */}
            {callResult?._timeout && (
              <div style={{
                marginTop: 14,
                background: 'rgba(0,0,0,0.2)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 8,
                padding: 14,
                fontSize: 12,
                color: 'rgba(255,255,255,0.5)',
              }}>
                Call completed (poll timeout — check dashboard for details).
              </div>
            )}

            {/* Error */}
            {error && (
              <div style={{
                marginTop: 14,
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.15)',
                borderRadius: 8,
                padding: 12,
                fontSize: 12,
                color: '#EF4444',
              }}>
                {error}
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes modalFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes modalScaleIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </>
  )
}
