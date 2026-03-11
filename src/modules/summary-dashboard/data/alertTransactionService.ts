/* ── Alert Transaction Service ──
 * Two-step fetch:
 * 1. GET /transactions/by-alert/{alert_id} → transaction details + procedural memory
 * 2. GET /execution-summary/by-source-transaction?source_transaction_id={txn.id} → workflow trail
 */

import { ftTmsFetch } from './ftTmsClient'
import { apiCache, CacheTTL } from './apiCache'

/* ── Types: Transaction ── */

export interface ProceduralState {
  state_id: string
  trigger_field: string
  trigger_value: number
  priority: string
  actions: string[]
  owner: string[]
}

export interface AlertTransaction {
  id: string
  alert_id: string
  alert_name: string
  alert_text: string
  alert_status: string       // CLOSED, IN_PROGRESS
  status: string             // AUTO_RESOLVED, ACTIVE, etc.
  category: string
  source: string
  severity: string
  risk_score: number
  confidence_score: number
  parent_id: string
  parent_name: string
  alert_data: {
    route?: string
    location?: string
    company_name?: string
    transporter_name?: string
    duration_minutes?: number
    alert_location_lat?: number
    alert_location_lon?: number
    workflow_instance_fteid?: string
    [k: string]: unknown
  }
  alert_generated_at: string
  alert_updated_at: string
  created_at: string
  updated_at: string
  procedural_memory: ProceduralState[]
}

/* ── Types: Workflow Execution ── */

export interface WorkflowStage {
  stage: string
  status: 'IN_PROGRESS' | 'COMPLETED' | 'PENDING' | 'FAILED' | 'EXPIRED'
  severity: string
  description: string
  sequence_order: number
  display_name: string
  stage_type: string
  created_at: number
  updated_at: number
  created_by: string
  updated_by: string
  processed_at?: number
  task_instance_fteid?: string
  flowable_task_id?: string
  analysis?: {
    reason?: string
    status?: string
    severity?: string
    risk_score?: number
    llm_analysis?: string
    auto_resolved?: boolean
    confidence_score?: number
  } | null
  sub_stages?: WorkflowStage[]
  transcript?: Array<{ bot?: string; user?: string; timestamp?: string; message_id?: string }> | null
  form_schema?: Record<string, unknown> | null
  form_response?: Record<string, unknown> | null
  form_submission_status?: string | null
  ticket_response?: {
    status?: string
    remarks?: { remarks: string | null; submitted_at?: string | number; submitted_by?: string }
    ticket_id?: string
    ticket_url?: string
    sub_status_name?: string
    sub_status?: string
    closed_at?: number
    closed_by?: string
    trip_id?: string
    success?: boolean
    [k: string]: unknown
  } | null
}

export interface WorkflowEscalation {
  stages: WorkflowStage[]
  escalation_level: string
  display_name: string
}

export interface WorkflowSummary {
  escalation_levels: string[]
  total_steps: number
  completed_steps: number
  in_progress_steps: number
  pending_steps: number
  failed_steps: number
  expired_steps: number
}

export interface WorkflowExecution {
  status: string
  escalations: WorkflowEscalation[]
  summary: WorkflowSummary
  process_instance_id: number
  process_instance_fteid: string
  workflow_name: string
  module_name: string
  module_transaction_id: string
  status_message: string
  in_progress_stages: Array<{ stage: string; display_name: string }>
}

/* ── Combined result ── */

export interface AlertAgentData {
  transaction: AlertTransaction
  workflow: WorkflowExecution | null
}

/* ── Fetch: Step 1 — Transaction by alert ── */

async function fetchTransactionByAlert(alertId: string): Promise<AlertTransaction | null> {
  try {
    const resp = await ftTmsFetch(
      `/api/control-tower-service/api/v1/transactions/by-alert/${encodeURIComponent(alertId)}`
    )

    if (!resp.ok) {
      console.warn(`[AlertTxn] Failed for ${alertId}: ${resp.status}`)
      return null
    }

    const json = await resp.json()
    if (json.status !== 'success' || !json.transaction) return null

    const t = json.transaction
    const pm = json.related_data?.procedural_memory?.states ?? []

    return {
      id: t.id ?? '',
      alert_id: t.alert_id ?? alertId,
      alert_name: t.alert_name ?? '',
      alert_text: t.alert_text ?? '',
      alert_status: t.alert_status ?? '',
      status: t.status ?? '',
      category: t.category ?? '',
      source: t.source ?? '',
      severity: t.severity ?? '',
      risk_score: t.risk_score ?? 0,
      confidence_score: t.confidence_score ?? 0,
      parent_id: t.parent_id ?? '',
      parent_name: t.parent_name ?? '',
      alert_data: t.alert_data ?? {},
      alert_generated_at: t.alert_generated_at ?? '',
      alert_updated_at: t.alert_updated_at ?? '',
      created_at: t.created_at ?? '',
      updated_at: t.updated_at ?? '',
      procedural_memory: pm.map((s: Record<string, unknown>) => ({
        state_id: String(s.state_id ?? ''),
        trigger_field: String(s.trigger_field ?? ''),
        trigger_value: Number(s.trigger_value ?? 0),
        priority: String(s.priority ?? ''),
        actions: (s.actions as string[]) ?? [],
        owner: (s.owner as string[]) ?? [],
      })),
    }
  } catch (err) {
    console.warn('[AlertTxn] Error:', err)
    return null
  }
}

/* ── Fetch: Step 2 — Workflow execution by source transaction ── */

async function fetchWorkflowByTransaction(transactionId: string): Promise<WorkflowExecution | null> {
  try {
    const resp = await ftTmsFetch(
      `/api/control-tower-service/ft-workflow-agents/api/process-instances/execution-summary/by-source-transaction?source_module=control-tower&source_transaction_id=${encodeURIComponent(transactionId)}`
    )

    if (!resp.ok) return null

    const json = await resp.json()
    if (json.status !== 'success' || !json.value) return null

    const v = json.value
    return {
      status: v.status ?? 'UNKNOWN',
      escalations: (v.escalations ?? []).map((esc: Record<string, unknown>) => ({
        stages: (esc.stages as WorkflowStage[]) ?? [],
        escalation_level: (esc.escalation_level as string) ?? '',
        display_name: (esc.display_name as string) ?? '',
      })),
      summary: {
        escalation_levels: v.summary?.escalation_levels ?? [],
        total_steps: v.summary?.total_steps ?? 0,
        completed_steps: v.summary?.completed_steps ?? 0,
        in_progress_steps: v.summary?.in_progress_steps ?? 0,
        pending_steps: v.summary?.pending_steps ?? 0,
        failed_steps: v.summary?.failed_steps ?? 0,
        expired_steps: v.summary?.expired_steps ?? 0,
      },
      process_instance_id: v.process_instance_id ?? 0,
      process_instance_fteid: v.process_instance_fteid ?? '',
      workflow_name: v.workflow_name ?? '',
      module_name: v.module_name ?? '',
      module_transaction_id: v.module_transaction_id ?? '',
      status_message: v.status_message ?? '',
      in_progress_stages: (v.in_progress_stages ?? []).map((s: Record<string, unknown>) => ({
        stage: (s.stage as string) ?? '',
        display_name: (s.display_name as string) ?? '',
      })),
    }
  } catch (err) {
    console.warn('[WorkflowExec] Error:', err)
    return null
  }
}

/* ── Public: Combined fetch ── */

export async function fetchAlertAgentData(alertId: string): Promise<AlertAgentData | null> {
  const cacheKey = `alert-agent:${alertId}`
  const cached = apiCache.get<AlertAgentData>(cacheKey)
  if (cached) return cached

  // Step 1: Get the transaction
  const txn = await fetchTransactionByAlert(alertId)
  if (!txn) return null

  // Step 2: Get workflow execution using the transaction ID
  const workflow = await fetchWorkflowByTransaction(txn.id)

  const result: AlertAgentData = { transaction: txn, workflow }
  apiCache.set(cacheKey, result, CacheTTL.JOURNEY_DETAILS)
  return result
}
