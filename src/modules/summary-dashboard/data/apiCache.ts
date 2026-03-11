/** Generic TTL cache with in-flight request deduplication + localStorage persistence. */

interface CacheEntry<T> {
  data: T
  expiresAt: number
}

/** TTL constants in milliseconds */
export const CacheTTL = {
  LIVE_DATA: 2 * 60 * 1000,        // 2 minutes — vehicle locations, exception counts
  JOURNEY_DETAILS: 3 * 60 * 1000,  // 3 minutes — tracking, alerts, path
  DIMENSION_DATA: 5 * 60 * 1000,   // 5 minutes — dimension breakdowns
  SEARCH_DATA: 5 * 60 * 1000,      // 5 minutes — journey search
  BRANCH_DATA: 5 * 60 * 1000,      // 5 minutes — branch children (memory)
  // Master data (rarely changes) — persisted to localStorage
  MASTER_BRANCHES: 60 * 60 * 1000,       // 1 hour
  MASTER_PLACES: 60 * 60 * 1000,         // 1 hour
  MASTER_CONSIGNEES: 2 * 60 * 60 * 1000, // 2 hours
  MASTER_CONSIGNORS: 2 * 60 * 60 * 1000, // 2 hours
  MASTER_TRANSPORTERS: 2 * 60 * 60 * 1000, // 2 hours
  MASTER_COMPANY: 4 * 60 * 60 * 1000,    // 4 hours
} as const

// ─── Tier 1: In-memory cache (existing) ─────────────────────────────

class ApiCacheStore {
  private cache = new Map<string, CacheEntry<unknown>>()
  private inflight = new Map<string, Promise<unknown>>()

  get<T>(key: string): T | undefined {
    const entry = this.cache.get(key)
    if (!entry) return undefined
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key)
      return undefined
    }
    if (import.meta.env.DEV) console.log(`[ApiCache] Cache hit: ${key}`)
    return entry.data as T
  }

  set<T>(key: string, data: T, ttlMs: number): void {
    this.cache.set(key, { data, expiresAt: Date.now() + ttlMs })
  }

  /**
   * Deduplicate concurrent calls: if a request for `key` is already in-flight,
   * return its promise instead of starting a new one.
   */
  async dedup<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
    // 1. Check cache
    const cached = this.get<T>(key)
    if (cached !== undefined) return cached

    // 2. Check in-flight
    const existing = this.inflight.get(key)
    if (existing) return existing as Promise<T>

    // 3. Start new fetch
    const promise = fetcher()
      .then((result) => {
        this.set(key, result, ttlMs)
        this.inflight.delete(key)
        return result
      })
      .catch((err) => {
        this.inflight.delete(key)
        throw err
      })

    this.inflight.set(key, promise)
    return promise
  }

  /**
   * Same as dedup but wraps value in { value: T } to handle null/undefined results.
   * Use for APIs that can legitimately return null (e.g. tracking details).
   */
  async dedupNullable<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
    const WRAPPER_KEY = key
    const cached = this.get<{ value: T }>(WRAPPER_KEY)
    if (cached !== undefined) return cached.value

    const existing = this.inflight.get(WRAPPER_KEY)
    if (existing) return (existing as Promise<{ value: T }>).then(w => w.value)

    const promise = fetcher()
      .then((result) => {
        const wrapped = { value: result }
        this.set(WRAPPER_KEY, wrapped, ttlMs)
        this.inflight.delete(WRAPPER_KEY)
        return wrapped
      })
      .catch((err) => {
        this.inflight.delete(WRAPPER_KEY)
        throw err
      })

    this.inflight.set(WRAPPER_KEY, promise)
    return promise.then(w => w.value)
  }

  invalidateByPrefix(prefix: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) this.cache.delete(key)
    }
    // Also clear in-flight requests so dedup doesn't return stale promises
    for (const key of this.inflight.keys()) {
      if (key.startsWith(prefix)) this.inflight.delete(key)
    }
  }

  clearAll(): void {
    this.cache.clear()
    this.inflight.clear()
  }
}

export const apiCache = new ApiCacheStore()

// ─── Tier 2: localStorage-backed persistent cache ────────────────────

const LS_PREFIX = 'ft_cache:'

class PersistentCacheStore {
  private inflight = new Map<string, Promise<unknown>>()

  get<T>(key: string): T | undefined {
    try {
      const raw = localStorage.getItem(`${LS_PREFIX}${key}`)
      if (!raw) return undefined
      const entry: CacheEntry<T> = JSON.parse(raw)
      if (Date.now() > entry.expiresAt) {
        localStorage.removeItem(`${LS_PREFIX}${key}`)
        return undefined
      }
      if (import.meta.env.DEV) console.log(`[PersistentCache] Hit: ${key}`)
      return entry.data
    } catch {
      return undefined
    }
  }

  set<T>(key: string, data: T, ttlMs: number): void {
    try {
      const entry: CacheEntry<T> = { data, expiresAt: Date.now() + ttlMs }
      localStorage.setItem(`${LS_PREFIX}${key}`, JSON.stringify(entry))
    } catch (e) {
      // localStorage full — evict oldest entries and retry once
      this.evictOldest(5)
      try {
        localStorage.setItem(`${LS_PREFIX}${key}`, JSON.stringify({ data, expiresAt: Date.now() + ttlMs }))
      } catch {
        console.warn('[PersistentCache] localStorage full, skipping cache write for', key)
      }
    }
  }

  /**
   * Deduplicate + persistent cache. Checks localStorage first, then in-flight,
   * then fetches. Also writes to memory cache for same-session fast access.
   */
  async dedup<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
    // 1. Check memory cache first (faster than localStorage parse)
    const mem = apiCache.get<T>(`p:${key}`)
    if (mem !== undefined) return mem

    // 2. Check localStorage
    const persisted = this.get<T>(key)
    if (persisted !== undefined) {
      apiCache.set(`p:${key}`, persisted, ttlMs)
      return persisted
    }

    // 3. Check in-flight
    const existing = this.inflight.get(key)
    if (existing) return existing as Promise<T>

    // 4. Fetch, write to both tiers
    const promise = fetcher()
      .then((result) => {
        this.set(key, result, ttlMs)
        apiCache.set(`p:${key}`, result, ttlMs)
        this.inflight.delete(key)
        return result
      })
      .catch((err) => {
        this.inflight.delete(key)
        throw err
      })

    this.inflight.set(key, promise)
    return promise
  }

  /** Evict N oldest cache entries from localStorage to free space. */
  private evictOldest(count: number): void {
    const entries: { key: string; expiresAt: number }[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k?.startsWith(LS_PREFIX)) continue
      try {
        const raw = localStorage.getItem(k)
        if (raw) {
          const parsed = JSON.parse(raw)
          entries.push({ key: k, expiresAt: parsed.expiresAt || 0 })
        }
      } catch { /* skip */ }
    }
    entries.sort((a, b) => a.expiresAt - b.expiresAt)
    entries.slice(0, count).forEach(e => localStorage.removeItem(e.key))
  }

  clearAll(): void {
    const toRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(LS_PREFIX)) toRemove.push(k)
    }
    toRemove.forEach(k => localStorage.removeItem(k))
    this.inflight.clear()
    // Also clear memory tier for persistent keys
    apiCache.invalidateByPrefix('p:')
  }
}

export const persistentCache = new PersistentCacheStore()
