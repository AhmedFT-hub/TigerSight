import { useState, useRef, useCallback, useEffect } from 'react'
import { testCall, pollCallResult, fetchAgentDetails, fetchWorkspaceNumbers } from '../../data/agentsService'
import type { AssistantDisplayItem, AgentDetails, WorkspaceNumber } from '../../data/agentsService'
import { C, FONT_D, FONT_B, tsInputStyle, tsLabelStyle } from './agentTheme'

interface TestCallModalProps {
  item: AssistantDisplayItem
  onClose: () => void
}

type CallStatus = 'idle' | 'calling' | 'polling' | 'completed' | 'failed'

const inputStyle: React.CSSProperties = {
  ...tsInputStyle,
  padding: '9px 11px',
  fontSize: 12,
}

const labelStyle: React.CSSProperties = {
  ...tsLabelStyle,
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
    idle: C.muted,
    calling: C.accent,
    polling: C.accent,
    completed: C.success,
    failed: C.danger,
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
          background: `${C.bg}B3`,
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
            background: `${C.surface}FA`,
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            border: `1px solid ${C.border}`,
            borderRadius: 14,
            animation: 'modalScaleIn 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
            fontFamily: FONT_B,
          }}
        >
          {/* Header */}
          <div style={{
            padding: '18px 22px',
            borderBottom: `1px solid ${C.border}99`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: C.text, fontFamily: FONT_D }}>Test Call</div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{item.name}</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              style={{
                background: `${C.border}99`,
                border: `1px solid ${C.border}`,
                borderRadius: 8,
                color: `${C.text}80`,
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
                <div style={{ fontSize: 10, color: `${C.text}33`, marginTop: 2 }}>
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
                    border: `2px solid ${C.border}`,
                    borderTopColor: C.accent,
                    borderRadius: '50%',
                    animation: 'spin 0.8s linear infinite',
                  }} />
                  <span style={{ fontSize: 11, color: `${C.text}40` }}>Loading numbers...</span>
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
              <div style={{ fontSize: 10, color: `${C.text}33`, marginTop: 2 }}>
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
                color: C.muted,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 500,
                padding: '4px 0',
                fontFamily: FONT_B,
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
                background: `${C.surface}80`,
                borderRadius: 8,
                border: `1px solid ${C.border}`,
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
                  <div style={{ fontSize: 10, color: `${C.text}33`, marginTop: 2 }}>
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
                  color: isValid && !isBusy ? C.text : C.muted,
                  background: isValid && !isBusy ? `${C.accent}1F` : C.surface,
                  border: `1px solid ${isValid && !isBusy ? C.border : `${C.border}99`}`,
                  borderRadius: 8,
                  cursor: isValid && !isBusy ? 'pointer' : 'not-allowed',
                  fontFamily: FONT_B,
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
                    color: C.muted,
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontFamily: FONT_B,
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
                    <span style={{ fontSize: 10, color: `${C.text}33`, marginLeft: 8 }}>{callId}</span>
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
                      background: `${C.success}0F`,
                      border: `1px solid ${C.success}26`,
                      borderRadius: 10,
                      padding: 14,
                    }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: `${C.success}CC`, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                        Analysis
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {Object.entries(analysisData).map(([key, val]) => (
                          <div key={key}>
                            <div style={{ fontSize: 10, fontWeight: 600, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>
                              {key.replace(/_/g, ' ')}
                            </div>
                            <div style={{ fontSize: 13, color: C.text, fontWeight: 500 }}>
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
                    background: `${C.surface}80`,
                    borderRadius: 8,
                    border: `1px solid ${C.border}80`,
                    flexWrap: 'wrap',
                  }}>
                    {subStatus && (
                      <div>
                        <div style={{ fontSize: 9, fontWeight: 600, color: `${C.text}40`, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Status</div>
                        <div style={{ fontSize: 12, color: subStatus === 'ACCEPTED' ? C.success : `${C.text}B3`, fontWeight: 600 }}>{subStatus}</div>
                      </div>
                    )}
                    {duration != null && (
                      <div>
                        <div style={{ fontSize: 9, fontWeight: 600, color: `${C.text}40`, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Duration</div>
                        <div style={{ fontSize: 12, color: `${C.text}B3` }}>{Math.round(duration)}s</div>
                      </div>
                    )}
                    {(agentMsgs != null || userMsgs != null) && (
                      <div>
                        <div style={{ fontSize: 9, fontWeight: 600, color: `${C.text}40`, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Messages</div>
                        <div style={{ fontSize: 12, color: `${C.text}B3` }}>Agent: {agentMsgs ?? 0} · User: {userMsgs ?? 0}</div>
                      </div>
                    )}
                    {callCost != null && (
                      <div>
                        <div style={{ fontSize: 9, fontWeight: 600, color: `${C.text}40`, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cost</div>
                        <div style={{ fontSize: 12, color: `${C.text}B3` }}>₹{callCost}</div>
                      </div>
                    )}
                  </div>

                  {/* Transcript */}
                  {Array.isArray(transcript) && transcript.length > 0 && (
                    <div style={{
                      background: `${C.bg}26`,
                      border: `1px solid ${C.border}80`,
                      borderRadius: 10,
                      padding: 14,
                      maxHeight: 260,
                      overflow: 'auto',
                    }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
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
                                color: isBot ? `${C.accent}B3` : `${C.text}66`,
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
                                color: isBot ? `${C.text}A6` : `${C.text}D9`,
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
                background: `${C.bg}33`,
                border: `1px solid ${C.border}99`,
                borderRadius: 8,
                padding: 14,
                fontSize: 12,
                color: `${C.text}80`,
              }}>
                Call completed (poll timeout — check dashboard for details).
              </div>
            )}

            {/* Error */}
            {error && (
              <div style={{
                marginTop: 14,
                background: `${C.danger}14`,
                border: `1px solid ${C.danger}26`,
                borderRadius: 8,
                padding: 12,
                fontSize: 12,
                color: C.danger,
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
