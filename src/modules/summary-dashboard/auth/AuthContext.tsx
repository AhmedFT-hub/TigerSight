import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react'
import { TokenManager, UserContext } from './tokenManager'
import { AuthApiService, authUtils } from './authApiService'
import { resolveUserContext } from '../data/ftTmsClient'
import { realApiService } from '../data/realApiService'
import { clearCompanyCache } from '../data/companyApiService'
import { clearBranchNetworkCache } from '../data/branchApiService'
import { clearPlacesListCache } from '../data/placeApiService'
import { apiCache, persistentCache } from '../data/apiCache'

/**
 * Scan localStorage for any JWT token from the parent FT portal.
 * Only used when running on an external host (e.g., freighttiger.com).
 */
const scanForExistingJwt = (): { token: string; refreshToken?: string; userContext: UserContext } | null => {
  try {
    const knownKeys = ['ft_login_token', 'ft_access_token', 'ft_desk_token']
    // Also scan common FT portal keys
    const candidateKeys = [
      ...knownKeys,
      'auth_token', 'token', 'access_token', 'user_token',
      'ft_auth_token', 'jwt_token', 'id_token'
    ]

    // Known refresh token keys from the parent portal
    const refreshTokenKeys = [
      'ft_refresh_token', 'refresh_token', 'refreshToken',
      'ft_desk_refresh_token'
    ]

    // Scan BOTH localStorage and sessionStorage (parent portal may use either)
    const stores: Storage[] = []
    try { stores.push(localStorage) } catch { /* blocked */ }
    try { stores.push(sessionStorage) } catch { /* blocked */ }

    for (const store of stores) {
      // Check known + common keys first, then scan everything else
      const allKeys = new Set<string>(candidateKeys)
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i)
        if (key) allKeys.add(key)
      }

      for (const key of allKeys) {
        const value = store.getItem(key)
        if (!value || value.length < 50) continue
        // Quick JWT check: 3 base64 parts separated by dots
        const parts = value.split('.')
        if (parts.length !== 3) continue
        try {
          // Verify it decodes to valid JSON
          const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/')
          JSON.parse(atob(normalized))
        } catch {
          continue
        }
        // Decode user context from this JWT
        const ctx = resolveUserContext(value)
        if (ctx && ctx.orgId && ctx.orgId !== '' && ctx.userId !== 'unknown') {
          // Also look for a refresh token in both stores
          let refreshToken: string | undefined
          for (const s of stores) {
            for (const rtKey of refreshTokenKeys) {
              const rtValue = s.getItem(rtKey)
              if (rtValue && rtValue.length > 10) {
                refreshToken = rtValue
                break
              }
            }
            if (refreshToken) break
          }
          return { token: value, refreshToken, userContext: ctx }
        }
      }
    }
  } catch (err) {
    console.warn('[AuthContext] Error scanning for existing JWT:', err)
  }
  return null
}

const isExternalHost = () =>
  typeof window !== 'undefined' &&
  !window.location.hostname.includes('localhost') &&
  !window.location.hostname.includes('127.0.0.1') &&
  !window.location.hostname.includes('tiger-sight.vercel.app')

export interface LoginCredentials {
  username: string
  password: string
}

export interface AuthContextType {
  user: UserContext | null
  token: string | null
  isAuthenticated: boolean
  isLoading: boolean
  error: string | null
  login: (credentials: LoginCredentials) => Promise<void>
  logout: () => void
  refreshToken: () => Promise<void>
  clearError: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export interface AuthProviderProps {
  children: ReactNode
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<UserContext | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  /**
   * Initialize auth state from stored tokens
   */
  useEffect(() => {
    const initializeAuth = () => {
      try {
        const storedToken = TokenManager.getAccessToken()
        const storedUser = TokenManager.getUserContext()
        
        // Clear any mock or invalid tokens
        const isMockToken = storedToken === 'mock-jwt-token-for-testing'
        const isMockUser = storedUser?.userId === 'test-user-123' || storedUser?.orgId === 'company-123'
        
        // Validate token format - must be a JWT (3 parts separated by dots)
        const isValidJWTFormat = storedToken && storedToken.split('.').length === 3
        
        if (isMockToken || isMockUser || !isValidJWTFormat) {
          // Clear mock or invalid authentication data
          TokenManager.clearAuth()
          setIsLoading(false)
          return
        }
        
        // If we have a valid token and user context, restore auth state
        if (storedToken && storedUser && !TokenManager.isTokenExpired() && isValidJWTFormat) {
          setToken(storedToken)
          setUser(storedUser)
        } else if (storedToken && !TokenManager.isTokenExpired() && isValidJWTFormat) {
          // If we have a token but no user context, decode token to get user context
          const decodeJwt = (tokenValue: string) => {
            try {
              const payload = tokenValue.split('.')[1]
              if (!payload) return null
              const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
              return JSON.parse(atob(normalized))
            } catch {
              return null
            }
          }
          
          const decoded = decodeJwt(storedToken)
          if (decoded) {
            const expiresAt = decoded?.exp ? decoded.exp * 1000 : Date.now() + (60 * 60 * 1000)
            // Extract user context from token payload
            // Note: Token uses lowercase firstname/lastname
            const ucv = decoded?.ucv || {}
            const firstName = ucv.firstname || ucv.firstName || ''
            const lastName = ucv.lastname || ucv.lastName || ''
            const userFteid = ucv.fteid ?? ucv.user_fteid ?? decoded?.user_fteid ?? decoded?.fteid
            const realUser = {
              userId: String(ucv.id ?? decoded?.sub ?? decoded?.userId ?? 'unknown'),
              userFteid: userFteid ? String(userFteid) : undefined,
              email: ucv.email ?? decoded?.email ?? 'unknown',
              name: firstName && lastName 
                ? `${firstName} ${lastName}` 
                : (ucv.name ?? decoded?.name ?? firstName) || undefined,
              orgId: String(ucv.companyId ?? ucv.entity_guid?.replace('COM-', '') ?? decoded?.orgId ?? ''),
              branchId: String(ucv.groupId ?? ucv.desk_parent_fteid?.replace('COM-', '') ?? decoded?.branchId ?? ''),
              userRole: String(ucv.role_fteid ?? decoded?.role ?? 'user')
            }
            TokenManager.setTokens({
              accessToken: storedToken,
              expiresAt,
              tokenType: 'Bearer'
            })
            TokenManager.setUserContext(realUser)
            setToken(storedToken)
            setUser(realUser)
          } else {
            // Invalid token - clear it
            TokenManager.clearAuth()
          }
        } else if (TokenManager.hasRefreshToken()) {
          // Try to refresh token on app load (inline to avoid reference-before-declaration)
          const rt = TokenManager.getRefreshToken()
          if (rt) {
            AuthApiService.refreshToken(rt)
              .then(response => {
                const { tokens, userContext } = authUtils.convertRefreshResponse(response)
                TokenManager.setTokens(tokens)
                setToken(tokens.accessToken)
                if (userContext) {
                  TokenManager.setUserContext(userContext)
                  setUser(userContext)
                }
              })
              .catch(() => {
                TokenManager.clearAuth()
              })
          }
        } else if (isExternalHost()) {
          // On external hosts (e.g., freighttiger.com), scan localStorage for
          // JWT tokens from the parent portal and auto-authenticate
          const found = scanForExistingJwt()
          if (found) {
            console.log('[AuthContext] Auto-login: found existing JWT from parent portal')
            TokenManager.setTokens({
              accessToken: found.token,
              refreshToken: found.refreshToken,
              expiresAt: (() => {
                try {
                  const p = found.token.split('.')[1]
                  const d = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))
                  return d.exp ? d.exp * 1000 : Date.now() + (60 * 60 * 1000)
                } catch { return Date.now() + (60 * 60 * 1000) }
              })(),
              tokenType: 'Bearer'
            })
            TokenManager.setUserContext(found.userContext)
            setToken(found.token)
            setUser(found.userContext)

            // If there's a stored return URL (set before redirect to login),
            // navigate to it so the user lands on the control tower dashboard
            const returnUrl = localStorage.getItem('ft_ct_return_url')
            if (returnUrl) {
              localStorage.removeItem('ft_ct_return_url')
              const normalizedReturnUrl = returnUrl.includes('/summarydashboard')
                ? (() => {
                    const url = new URL(returnUrl, window.location.origin)
                    if (!url.searchParams.get('tab')) url.searchParams.set('tab', 'exceptions')
                    if (url.searchParams.get('tab') === 'exceptions' && !url.searchParams.get('view')) {
                      url.searchParams.set('view', 'vehicles')
                    }
                    return `${url.pathname}${url.search}`
                  })()
                : returnUrl
              // Only redirect if we're not already on the target path
              if (!window.location.pathname.includes('/summarydashboard')) {
                window.location.href = normalizedReturnUrl
              }
            }
          } else {
            TokenManager.clearAuth()
          }
        } else {
          // No valid auth data - ensure clean state
          TokenManager.clearAuth()
        }
      } catch (err) {
        console.error('Error initializing auth:', err)
        TokenManager.clearAuth()
      } finally {
        setIsLoading(false)
      }
    }

    initializeAuth()
  }, [])

  /**
   * Login function
   */
  const login = useCallback(async (credentials: LoginCredentials): Promise<void> => {
    setIsLoading(true)
    setError(null)

    try {
      // Clear any stale tokens before starting a fresh login
      TokenManager.clearAuth()
      clearCompanyCache()
      // Use dedicated auth API service
      // Pass email as username (API accepts username field)
      const response = await AuthApiService.login({
        username: credentials.username,
        password: credentials.password
      })

      // Convert response to tokens and user context
      const { tokens, userContext } = authUtils.convertLoginResponse(response)

      // Store tokens and user context
      TokenManager.setTokens(tokens)
      TokenManager.setUserContext(userContext)

      // Update state
      setToken(tokens.accessToken)
      setUser(userContext)

      // FT app flow: fetch desks and get desk token (used for indent API)
      try {
        if (import.meta.env.DEV) {
          console.log('[AuthContext] Starting desk fetch...')
        }
        const desks = await AuthApiService.getDesks()
        if (import.meta.env.DEV) {
          console.log('[AuthContext] Desks fetched:', {
            count: desks.length,
            desks: desks.map(d => ({ fteid: d.fteid, name: d.name }))
          })
        }
        const firstDesk = desks?.[0]
        if (firstDesk?.fteid) {
          if (import.meta.env.DEV) {
            console.log('[AuthContext] Using desk fteid:', firstDesk.fteid)
            console.log('[AuthContext] Desk payload for branch resolution:', firstDesk)
          }
          // Update user context with branch FTEID from desk (for planning API)
          const deskBranchCandidate =
            (firstDesk as any).branch_fteid ||
            (firstDesk as any).branchFteid ||
            (firstDesk as any).branch_id ||
            (firstDesk as any).branchId ||
            firstDesk.parent_fteid ||
            (firstDesk as any).parentFteid
          const isBranchFteid = (value?: string | null) =>
            Boolean(value && (value.startsWith('BRH-') || value.startsWith('BRN-')))
          if (userContext && isBranchFteid(deskBranchCandidate)) {
            const updatedContext = { ...userContext, branchId: String(deskBranchCandidate) }
            TokenManager.setUserContext(updatedContext)
            setUser(updatedContext)
            if (import.meta.env.DEV) {
              console.log('[AuthContext] Updated branchId from desk:', updatedContext.branchId)
            }
          } else {
            if (import.meta.env.DEV) {
              console.warn('[AuthContext] No branch FTEID found on desk payload')
            }
          }

          const deskTokenResponse = await AuthApiService.getDeskToken(firstDesk.fteid)
          if (deskTokenResponse?.auth_token) {
            TokenManager.setDeskTokens({
              accessToken: deskTokenResponse.auth_token,
              refreshToken: deskTokenResponse.refresh_token,
              expiresAt: Date.now() + (60 * 60 * 1000),
              tokenType: 'Bearer'
            })
            if (import.meta.env.DEV) {
              console.log('[AuthContext] Stored desk token length:', deskTokenResponse.auth_token.length)
            }
          } else if (import.meta.env.DEV) {
            console.warn('[AuthContext] Desk token missing in response')
          }

          // Fetch role permissions (access-control uses desk token)
          try {
            const roleFteid = userContext?.userRole || ''
            if (roleFteid.startsWith('ROL-')) {
              const roleResponse = await realApiService.getRoleDetails(roleFteid)
              const permissions = roleResponse?.data?.permissions || []
              const updatedContext = { ...(TokenManager.getUserContext() || userContext), permissions }
              TokenManager.setUserContext(updatedContext)
              setUser(updatedContext)
              if (import.meta.env.DEV) {
                console.log('[AuthContext] Stored role permissions:', permissions.length)
              }
            }
          } catch (permissionError) {
            if (import.meta.env.DEV) {
              console.warn('[AuthContext] Failed to fetch role permissions:', permissionError)
            }
          }
        } else if (import.meta.env.DEV) {
          console.warn('[AuthContext] No desks found for user')
        }
      } catch (deskError) {
        if (import.meta.env.DEV) {
          console.error('[AuthContext] Failed to fetch desk token:', {
            error: deskError,
            message: deskError instanceof Error ? deskError.message : 'Unknown desk error',
            userContext: userContext,
            hasLoginToken: !!TokenManager.getAccessToken()
          })
        }
        console.warn('Failed to fetch desk token:', deskError)
      }

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Login failed'
      setError(errorMessage)
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [])

  /**
   * Refresh token function
   * On external hosts, re-scans localStorage for a fresh JWT from the parent
   * portal (which has its own refresh mechanism) before falling back to the
   * refresh-token API.
   */
  const refreshToken = useCallback(async (): Promise<void> => {
    // On external hosts, the parent portal refreshes its own token in
    // localStorage. Re-scan to pick up the fresh JWT before trying our
    // own refresh endpoint.
    if (isExternalHost()) {
      const found = scanForExistingJwt()
      if (found) {
        const currentToken = TokenManager.getAccessToken()
        // Check if the scanned token is different (parent refreshed it)
        // or if it's still valid
        const isNewToken = found.token !== currentToken
        const isStillValid = (() => {
          try {
            const p = found.token.split('.')[1]
            const d = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))
            if (!d.exp) return false
            return Date.now() < (d.exp * 1000 - 5 * 60 * 1000)
          } catch { return false }
        })()

        if (isStillValid) {
          console.log('[AuthContext] Re-scanned fresh JWT from parent portal', isNewToken ? '(new token)' : '(same token still valid)')
          const expiresAt = (() => {
            try {
              const p = found.token.split('.')[1]
              const d = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))
              return d.exp ? d.exp * 1000 : Date.now() + (60 * 60 * 1000)
            } catch { return Date.now() + (60 * 60 * 1000) }
          })()
          TokenManager.setTokens({
            accessToken: found.token,
            refreshToken: found.refreshToken,
            expiresAt,
            tokenType: 'Bearer'
          })
          TokenManager.setUserContext(found.userContext)
          setToken(found.token)
          setUser(found.userContext)
          return
        }
      }
    }

    const currentRefreshToken = TokenManager.getRefreshToken()

    if (!currentRefreshToken) {
      // On external hosts, don't clear auth immediately — the parent portal
      // may refresh the token shortly. Just log and skip.
      if (isExternalHost()) {
        console.warn('[AuthContext] No refresh token and parent portal token expired. Waiting for parent to refresh.')
        return
      }
      throw new Error('No refresh token available')
    }

    try {
      const response = await AuthApiService.refreshToken(currentRefreshToken)

      // Convert response to tokens and optional user context
      const { tokens, userContext } = authUtils.convertRefreshResponse(response)

      // Update stored tokens
      TokenManager.setTokens(tokens)
      setToken(tokens.accessToken)

      // Update user context if provided
      if (userContext) {
        TokenManager.setUserContext(userContext)
        setUser(userContext)
      }

    } catch (err) {
      // On external hosts, try one more re-scan before giving up
      if (isExternalHost()) {
        const lastChance = scanForExistingJwt()
        if (lastChance) {
          const isValid = (() => {
            try {
              const p = lastChance.token.split('.')[1]
              const d = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))
              return d.exp ? Date.now() < (d.exp * 1000 - 5 * 60 * 1000) : false
            } catch { return false }
          })()
          if (isValid) {
            console.log('[AuthContext] Recovered fresh JWT from parent portal after refresh failure')
            const expiresAt = (() => {
              try {
                const p = lastChance.token.split('.')[1]
                const d = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))
                return d.exp ? d.exp * 1000 : Date.now() + (60 * 60 * 1000)
              } catch { return Date.now() + (60 * 60 * 1000) }
            })()
            TokenManager.setTokens({
              accessToken: lastChance.token,
              refreshToken: lastChance.refreshToken,
              expiresAt,
              tokenType: 'Bearer'
            })
            TokenManager.setUserContext(lastChance.userContext)
            setToken(lastChance.token)
            setUser(lastChance.userContext)
            return
          }
        }
      }
      TokenManager.clearAuth()
      setToken(null)
      setUser(null)
      throw err
    }
  }, [])

  /**
   * Logout function
   */
  const logout = useCallback(() => {
    try {
      // Call logout API to invalidate server-side session
      AuthApiService.logout().catch(err => {
        console.warn('Server-side logout failed:', err)
      })
    } catch (err) {
      console.warn('Error during logout API call:', err)
    }

    // Clear local storage and state
    TokenManager.clearAuth()
    clearCompanyCache()
    clearBranchNetworkCache()
    clearPlacesListCache()
    apiCache.clearAll()
    persistentCache.clearAll()
    setToken(null)
    setUser(null)
    setError(null)
  }, [])

  /**
   * Set up token refresh timer — must be after refreshToken and logout are defined
   * On external hosts, also sets up a periodic poll to pick up fresh tokens
   * from the parent portal's localStorage.
   */
  useEffect(() => {
    if (!token || !user) return

    const timeUntilExpiry = TokenManager.getTimeUntilExpiry()

    // If token is already expired or about to expire, refresh immediately
    if (timeUntilExpiry <= 0) {
      refreshToken().catch((err) => {
        console.error('Immediate token refresh failed:', err)
        // On external hosts, don't logout — parent may refresh soon
        if (!isExternalHost()) {
          logout()
        }
      })
    }

    // Set up refresh timer 2 minutes before expiry (TokenManager already has 5-min buffer)
    const refreshTime = Math.max(0, timeUntilExpiry - (2 * 60 * 1000))

    const timers: ReturnType<typeof setTimeout>[] = []

    if (refreshTime > 0) {
      if (import.meta.env.DEV) {
        console.log(`[AuthContext] Token refresh scheduled in ${Math.round(refreshTime / 1000)}s`)
      }
      const timeoutId = setTimeout(() => {
        refreshToken().catch((err) => {
          console.error('Automatic token refresh failed:', err)
          if (!isExternalHost()) {
            logout()
          }
        })
      }, refreshTime)
      timers.push(timeoutId)
    }

    // On external hosts, poll localStorage every 30s to pick up parent portal's
    // refreshed tokens. This handles the case where the parent refreshes its
    // token independently and we need to stay in sync.
    if (isExternalHost()) {
      const pollInterval = setInterval(() => {
        if (TokenManager.isTokenExpired()) {
          refreshToken().catch((err) => {
            console.warn('[AuthContext] Polling refresh failed:', err)
          })
        }
      }, 30_000)

      return () => {
        timers.forEach(clearTimeout)
        clearInterval(pollInterval)
      }
    }

    return () => {
      timers.forEach(clearTimeout)
    }
  }, [token, user, refreshToken, logout])

  /**
   * Clear error function
   */
  const clearError = useCallback(() => {
    setError(null)
  }, [])

  const contextValue: AuthContextType = {
    user,
    token,
    isAuthenticated: !!(token && user && (isExternalHost() || !TokenManager.isTokenExpired())),
    isLoading,
    error,
    login,
    logout,
    refreshToken,
    clearError
  }

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}

/**
 * Hook to use auth context
 */
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

/**
 * Higher-order component for protected routes
 */
export interface WithAuthProps {
  fallback?: React.ComponentType
}

export function withAuth<P extends object>(
  Component: React.ComponentType<P>,
  options: WithAuthProps = {}
) {
  return function AuthenticatedComponent(props: P) {
    const { isAuthenticated, isLoading } = useAuth()

    if (isLoading) {
      return <div>Loading...</div> // You can replace with a proper loading component
    }

    if (!isAuthenticated) {
      if (options.fallback) {
        const FallbackComponent = options.fallback
        return <FallbackComponent />
      }
      return <div>Authentication required</div>
    }

    return <Component {...props} />
  }
}
