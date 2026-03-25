import type { VercelRequest, VercelResponse } from '@vercel/node'

const FT_TMS_BASE = 'https://api.freighttiger.com'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, token, Source, X-Org-Id, X-User-Role, X-User-Id, X-FT-ORGID, X-FT-USERID, X-Branch-Id, x-ft-unique-id, x-ft-appid, x-ft-branch-fteid')
  res.setHeader('Access-Control-Expose-Headers', 'Authorization, token')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  const fullUrl = req.url || ''
  const proxyPrefix = '/api/ft-tms'
  const idx = fullUrl.indexOf(proxyPrefix)
  const remainder = idx >= 0 ? fullUrl.substring(idx + proxyPrefix.length) : fullUrl
  const cleanRemainder = remainder.replace(/[?&]path=[^&]*/, '').replace(/\?$/, '')

  const targetUrl = `${FT_TMS_BASE}${cleanRemainder}`

  const forwardHeaders: Record<string, string> = {}

  const allowedHeaders = [
    'content-type', 'accept',
    'authorization', 'token',
    'source',
    'x-org-id', 'x-user-role', 'x-user-id',
    'x-ft-orgid', 'x-ft-userid', 'x-branch-id',
    'x-ft-unique-id', 'x-ft-appid', 'x-ft-branch-fteid',
    'cache-control',
  ]

  for (const h of allowedHeaders) {
    const val = req.headers[h]
    if (val) {
      forwardHeaders[h] = Array.isArray(val) ? val[0] : val
    }
  }

  try {
    const fetchOptions: RequestInit = {
      method: req.method || 'GET',
      headers: forwardHeaders,
    }

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body) {
      fetchOptions.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
    }

    const upstream = await fetch(targetUrl, fetchOptions)

    const responseHeaders = ['content-type', 'authorization', 'token']
    for (const h of responseHeaders) {
      const val = upstream.headers.get(h)
      if (val) res.setHeader(h, val)
    }

    const body = await upstream.text()
    return res.status(upstream.status).send(body)
  } catch (err) {
    console.error('[ft-tms proxy] Error:', err)
    return res.status(502).json({
      error: 'Failed to proxy request to FT TMS API',
      message: err instanceof Error ? err.message : 'Unknown error',
    })
  }
}
