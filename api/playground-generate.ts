/* ── Vercel Serverless API: POST /api/playground-generate ──
 *
 * Takes a natural-language scenario description and uses an LLM to generate
 * a complete Ringg AI agent configuration JSON.
 *
 * Request:  { userPrompt: string }
 * Response: { config: { agent_name, introduction_and_objective, ... } }
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'

const LLM_URL = process.env.PLAYGROUND_LLM_URL || process.env.LITELLM_API_URL || 'https://api.groq.com/openai/v1'
const LLM_MODEL = process.env.PLAYGROUND_LLM_MODEL || process.env.LITELLM_MODEL || 'llama-3.1-8b-instant'
const LLM_API_KEY = process.env.PLAYGROUND_LLM_KEY || process.env.GROQ_API_KEY || process.env.LITELLM_API_KEY || ''
const TIMEOUT_MS = 15_000

const SYSTEM_PROMPT = `You are a logistics AI agent configuration generator for the Ringg AI voice calling platform.

Given a natural-language description of a call scenario, output a JSON object with these exact fields:

- agent_name: Short display name (e.g. "Amit - Stoppage Follow-up")
- introduction_and_objective: Who the agent is and what the call is about (2-3 sentences)
- response_guidelines: How the agent should behave (tone, language style, do's and don'ts)
- task: Step-by-step instructions for what the agent must accomplish during the call
- intro_message: The first sentence the agent says when the call connects. Use {callee_name} for the person's name.
- primary_language: One of: hi-IN, en-IN, en-US, ta-IN, te-IN, bn-IN, mr-IN, kn-IN, ka-IN
- voice_id: Pick the most appropriate voice from this list:
  - Amit (male, e182570c-b141-4304-b8d3-a238bd60f715) — professional Hindi/English
  - Tanya (female, 99f67ba3-ebc7-4eb2-87a1-fe9a22347a56) — friendly Hindi/English
  - Siddharth (male, 02ad256b-092b-4048-bea0-5af46a452b97) — multilingual
  - Riya (female, 95d51f79-c397-46f9-b49a-23763d3eaa2d) — multilingual
  - Naina (female, 974e92a3-90b0-4124-b66e-b227aa844557) — Hindi/English
  - Raj (male, f182570c-b141-4304-b8d3-a238bd60f717) — Hindi/English/Tamil
  - Shreya (female, 031758fd-dbd9-47c0-bc62-41dc6d16a142) — Hindi/English/Tamil
- custom_variables: Array of variable names the agent needs (always include "callee_name" and "mobile_number", plus scenario-specific ones like "vehicle_number", "location", "shipment_id", etc.)

Context: This is for a logistics control tower (TigerSight by Freight Tiger). Common scenarios involve:
- Calling drivers about long stoppages, delays, route deviations
- Calling warehouses about delivery schedules, dock availability
- POD (proof of delivery) confirmation calls
- ETA update calls to consignees
- Transporter escalation calls

Return ONLY valid JSON. No markdown, no explanation, no code fences.`

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { userPrompt, existingAgents } = req.body || {}
  if (!userPrompt || typeof userPrompt !== 'string') {
    return res.status(400).json({ error: 'Missing userPrompt' })
  }

  // Check if an existing agent matches the prompt
  const agents: Array<{ id: string; name: string; label: string; type: string; custom_variables: string[] }> =
    Array.isArray(existingAgents) ? existingAgents : []

  // If no LLM API key is configured, use template-based generation
  if (!LLM_API_KEY) {
    const matches = matchExistingAgents(userPrompt, agents)
    const config = generateFromTemplate(userPrompt)
    return res.status(200).json({ config, ...(matches.length > 0 ? { matches } : {}) })
  }

  // Find matching existing agents (returned alongside new config)
  const matches = matchExistingAgents(userPrompt, agents)

  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)

    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (LLM_API_KEY) {
      headers['Authorization'] = `Bearer ${LLM_API_KEY}`
    }

    const response = await fetch(`${LLM_URL}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: LLM_MODEL,
        temperature: 0.3,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: 800,
      }),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      return res.status(502).json({ error: `LLM API error: ${response.status}`, detail: errText })
    }

    const data = await response.json()
    const content = data.choices?.[0]?.message?.content

    if (!content) {
      return res.status(502).json({ error: 'Empty response from LLM' })
    }

    const jsonMatch = content.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      return res.status(502).json({ error: 'No JSON in LLM response', raw: content })
    }

    const config = JSON.parse(jsonMatch[0])

    // Ensure required fields exist
    if (!config.agent_name) config.agent_name = 'Playground Agent'
    if (!config.custom_variables || !Array.isArray(config.custom_variables)) {
      config.custom_variables = ['callee_name', 'mobile_number']
    }
    if (!config.custom_variables.includes('callee_name')) {
      config.custom_variables.unshift('callee_name')
    }
    if (!config.custom_variables.includes('mobile_number')) {
      config.custom_variables.push('mobile_number')
    }

    return res.status(200).json({ config, ...(matches.length > 0 ? { matches } : {}) })
  } catch {
    // Fallback to template if LLM fails
    const config = generateFromTemplate(userPrompt)
    return res.status(200).json({ config, ...(matches.length > 0 ? { matches } : {}), _fallback: true })
  }
}

/** Template-based config generator — works without LLM */
function generateFromTemplate(prompt: string) {
  const lower = prompt.toLowerCase()

  // Detect scenario type
  const isStoppage = /stop|halt|park|ruk|idle/.test(lower)
  const isDelay = /delay|late|slow|behind|eta/.test(lower)
  const isPOD = /pod|proof|delivery confirm/.test(lower)
  const isWarehouse = /warehouse|dock|facility|godown/.test(lower)
  const isDeviation = /deviat|route|wrong|off.?track/.test(lower)

  // Detect language preference
  const isHindi = /hindi|हिन्दी|namaste/.test(lower)
  const isTamil = /tamil|தமிழ்/.test(lower)
  const lang = isHindi ? 'hi-IN' : isTamil ? 'ta-IN' : 'en-IN'

  // Pick voice
  const isFemale = /female|woman|lady|tanya|riya|naina|shreya/.test(lower)
  const voiceId = isFemale
    ? '99f67ba3-ebc7-4eb2-87a1-fe9a22347a56'  // Tanya
    : 'e182570c-b141-4304-b8d3-a238bd60f715'  // Amit
  const voiceName = isFemale ? 'Tanya' : 'Amit'

  // Build config based on detected scenario
  let agentName = `${voiceName} - General Follow-up`
  let objective = `You are ${voiceName}, a logistics coordinator at Freight Tiger. Your role is to make outbound calls to stakeholders for logistics operations.`
  let task = `1. Greet the person by name\n2. Explain the reason for the call\n3. Ask for relevant information\n4. Confirm next steps\n5. Thank them and end the call`
  let guidelines = `Be polite and professional. Keep the call under 2 minutes. If the person is busy, offer to call back later.`
  let introMsg = lang === 'hi-IN'
    ? `Namaste {callee_name}, main ${voiceName} bol raha${isFemale ? 'i' : ''} hoon Freight Tiger se.`
    : `Hello {callee_name}, this is ${voiceName} from Freight Tiger.`
  const customVars = ['callee_name', 'mobile_number']

  if (isStoppage) {
    agentName = `${voiceName} - Stoppage Follow-up`
    objective = `You are ${voiceName}, a logistics coordinator at Freight Tiger. Your role is to call drivers whose vehicles have been stopped for extended periods and understand the reason for the delay.`
    task = `1. Greet the driver by name\n2. Mention the vehicle number and location of stoppage\n3. Ask why the vehicle is stopped\n4. Get estimated time of departure\n5. Log the response and thank the driver`
    guidelines = `Be empathetic and patient. ${lang === 'hi-IN' ? 'Speak in Hindi.' : 'Speak clearly.'} Do not be aggressive. Accept their reason and note it down. Keep the call under 2 minutes.`
    introMsg = lang === 'hi-IN'
      ? `Namaste {callee_name}, main ${voiceName} bol raha${isFemale ? 'i' : ''} hoon Freight Tiger se. Aapki gaadi {vehicle_number} kaafi der se ruki hui hai, kya sab theek hai?`
      : `Hello {callee_name}, this is ${voiceName} from Freight Tiger. We noticed your vehicle {vehicle_number} has been stopped for a while. Is everything okay?`
    customVars.push('vehicle_number', 'location', 'stoppage_duration')
  } else if (isDelay) {
    agentName = `${voiceName} - Delay Update`
    objective = `You are ${voiceName}, a logistics coordinator at Freight Tiger. Your role is to call about transit delays and provide or collect ETA updates.`
    task = `1. Greet the person by name\n2. Mention the shipment or vehicle details\n3. Inform about the delay or ask for updated ETA\n4. Confirm the revised timeline\n5. Thank them`
    guidelines = `Be professional and reassuring. Provide clear information about the delay. ${lang === 'hi-IN' ? 'Speak in Hindi.' : ''} Keep it concise.`
    introMsg = lang === 'hi-IN'
      ? `Namaste {callee_name}, main ${voiceName} Freight Tiger se. Aapke shipment mein thodi delay ho rahi hai, main aapko update dena chahta${isFemale ? 'i' : ''} hoon.`
      : `Hello {callee_name}, this is ${voiceName} from Freight Tiger. I'm calling regarding a delay with your shipment.`
    customVars.push('vehicle_number', 'shipment_id', 'expected_eta')
  } else if (isPOD) {
    agentName = `${voiceName} - POD Confirmation`
    objective = `You are ${voiceName}, a logistics coordinator at Freight Tiger. Your role is to confirm proof of delivery status with drivers.`
    task = `1. Greet the driver by name\n2. Ask about the delivery status\n3. Confirm if POD has been submitted\n4. If not, remind them to submit it\n5. Thank them`
    guidelines = `Be friendly but clear about the requirement. ${lang === 'hi-IN' ? 'Speak in Hindi.' : ''} Emphasize the importance of submitting POD on time.`
    introMsg = lang === 'hi-IN'
      ? `Namaste {callee_name}, main ${voiceName} Freight Tiger se. Aapki recent delivery ka proof of delivery submit hua hai kya?`
      : `Hello {callee_name}, this is ${voiceName} from Freight Tiger. I'm calling to confirm the proof of delivery for your recent trip.`
    customVars.push('vehicle_number', 'trip_id')
  } else if (isWarehouse) {
    agentName = `${voiceName} - Warehouse Coordination`
    objective = `You are ${voiceName}, a logistics coordinator at Freight Tiger. Your role is to coordinate with warehouse managers about incoming shipments and dock availability.`
    task = `1. Greet the warehouse manager\n2. Inform about the incoming vehicle and expected arrival\n3. Confirm dock availability\n4. Confirm receiving readiness\n5. Thank them`
    guidelines = `Be professional. Provide clear ETA information. ${lang === 'hi-IN' ? 'Speak in Hindi.' : ''} Confirm all logistics details.`
    introMsg = lang === 'hi-IN'
      ? `Namaste {callee_name}, main ${voiceName} Freight Tiger se. Aapke facility par ek vehicle aane wala hai, main confirm karna chahta${isFemale ? 'i' : ''} hoon ki dock available hai.`
      : `Hello {callee_name}, this is ${voiceName} from Freight Tiger. A vehicle is en route to your facility and I'd like to confirm dock availability.`
    customVars.push('vehicle_number', 'facility_name', 'expected_arrival')
  } else if (isDeviation) {
    agentName = `${voiceName} - Route Deviation Alert`
    objective = `You are ${voiceName}, a logistics coordinator at Freight Tiger. Your role is to call drivers who have deviated from their planned route.`
    task = `1. Greet the driver\n2. Mention the route deviation detected\n3. Ask for the reason\n4. Advise them to return to the planned route if possible\n5. Log the reason and thank them`
    guidelines = `Be calm and non-accusatory. Understand there may be valid reasons. ${lang === 'hi-IN' ? 'Speak in Hindi.' : ''} Focus on safety.`
    introMsg = lang === 'hi-IN'
      ? `Namaste {callee_name}, main ${voiceName} Freight Tiger se. Humne dekha ki aapki gaadi planned route se hat gayi hai. Kya sab theek hai?`
      : `Hello {callee_name}, this is ${voiceName} from Freight Tiger. We noticed your vehicle has deviated from the planned route. Is everything alright?`
    customVars.push('vehicle_number', 'planned_route', 'current_location')
  }

  return {
    agent_name: agentName,
    introduction_and_objective: objective,
    response_guidelines: guidelines,
    task,
    intro_message: introMsg,
    primary_language: lang,
    voice_id: voiceId,
    custom_variables: customVars,
  }
}

/** Match user prompt against existing agents by keyword similarity.
 *  Returns up to 3 matching agents sorted by relevance.
 */
function matchExistingAgents(
  prompt: string,
  agents: Array<{ id: string; name: string; label: string; type: string; custom_variables: string[]; call_count?: number }>,
): Array<{ agentId: string; agentName: string; reason: string; callCount: number }> {
  if (!agents || agents.length === 0) return []

  const lower = prompt.toLowerCase()

  const scenarios: Array<{
    name: string
    promptKeywords: string[]
    agentKeywords: string[]
  }> = [
    { name: 'stoppage',  promptKeywords: ['stoppage', 'stopped', 'halt', 'parked', 'idle'],          agentKeywords: ['stoppage', 'stopped', 'halt', 'idle'] },
    { name: 'delay',     promptKeywords: ['delay', 'delayed', 'late', 'overdue'],                    agentKeywords: ['delay', 'delayed', 'late', 'overdue'] },
    { name: 'pod',       promptKeywords: ['pod', 'proof of delivery', 'delivery confirm'],           agentKeywords: ['pod', 'proof', 'delivery'] },
    { name: 'warehouse', promptKeywords: ['warehouse', 'dock', 'godown', 'facility'],                agentKeywords: ['warehouse', 'dock', 'godown', 'facility'] },
    { name: 'deviation', promptKeywords: ['deviation', 'deviated', 'off route', 'wrong route'],      agentKeywords: ['deviation', 'deviated', 'route deviation'] },
    { name: 'insurance', promptKeywords: ['insurance', 'claim', 'policy'],                           agentKeywords: ['insurance', 'claim', 'policy'] },
    { name: 'return',    promptKeywords: ['return load', 'return trip', 'backhaul'],                  agentKeywords: ['return load', 'return trip', 'backhaul'] },
    { name: 'negotiate', promptKeywords: ['negotiat', 'rate', 'pricing', 'supply rate'],             agentKeywords: ['negotiat', 'rate', 'supply'] },
    { name: 'reporting', promptKeywords: ['reporting delay', 'reporting', 'report'],                  agentKeywords: ['reporting'] },
  ]

  const SKIP_NAMES = /^(test|untitled|playground|webhook|e2e|ct_test)/i

  type Candidate = { agentId: string; agentName: string; reason: string; callCount: number; _score: number }
  const candidates: Candidate[] = []

  for (const agent of agents) {
    if (SKIP_NAMES.test(agent.name.trim())) continue

    const agentName = agent.name.toLowerCase()
    let categoryScore = 0
    const matchedCategories: string[] = []

    for (const sc of scenarios) {
      const promptHit = sc.promptKeywords.some((kw) => lower.includes(kw))
      const agentHit = sc.agentKeywords.some((kw) => agentName.includes(kw))
      if (promptHit && agentHit) {
        categoryScore += 5
        matchedCategories.push(sc.name)
      }
    }

    if (categoryScore === 0) continue

    const callBonus = Math.min((agent.call_count || 0), 10)
    candidates.push({
      agentId: agent.id,
      agentName: agent.name,
      reason: matchedCategories.join(', '),
      callCount: agent.call_count || 0,
      _score: categoryScore + callBonus,
    })
  }

  // Sort by score descending, return top 3
  candidates.sort((a, b) => b._score - a._score)
  return candidates.slice(0, 3).map(({ _score, ...rest }) => rest)
}
