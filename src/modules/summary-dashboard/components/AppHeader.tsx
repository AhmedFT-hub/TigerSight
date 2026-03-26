import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  AppHeader as FTAppHeader,
  Logo,
  useFTTheme,
} from 'ft-design-system'
import type { LogoName } from 'ft-design-system'
import { useAuth } from '../auth/AuthContext'
import { useNavigate } from 'react-router-dom'
import { getCompanyInfo } from '../data/companyApiService'
import { useCompanyHierarchy } from '../hooks/useRealApiData'
import { useChromeMode } from './shared/chromeMode'
import { getChromeInsetClass, getChromeInsetStyle, getChromeSurfaceClass, getChromeSurfaceStyle } from './shared/chromeSurface'

export const SUMMARY_APP_HEADER_HEIGHT = 72

/** Resolve company name to a known ft-ds LogoName (matching Landing Page logic) */
function resolveCompanyLogo(companyName: string): LogoName | null {
  const n = companyName.trim().toLowerCase()
  if (n.includes('freight tiger') || n.includes('freighttiger')) return 'ft'
  if (n.includes('tata motors') || n.includes('tatamotors')) return 'tata-motors'
  if (n.includes('shadow')) return 'shadowfax'
  if (n.includes('jsw')) return 'jsw-one'
  if (n.includes('mdc')) return 'mdc-labs'
  if (n.includes('shakthi')) return 'shakthi-logistics'
  if (n.includes('gati')) return 'gati'
  if (n.includes('birla')) return 'birla-pivot'
  if (n.includes('diageo')) return 'diageo'
  return null
}

export default function AppHeader() {
  const { user, logout, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [companyDisplayName, setCompanyDisplayName] = useState('')
  const [companyLogoName, setCompanyLogoName] = useState<LogoName | null>(null)
  const { data: hierarchyData, error: hierarchyError } = useCompanyHierarchy()
  const { chromeMode } = useChromeMode()

  // Theme from FTProvider
  const ftTheme = useFTTheme()

  const currentTheme = ftTheme.theme
  const isDark = ftTheme.isDark
  const isNight = ftTheme.isNight
  const setTheme = ftTheme.setTheme
  const defaultFtLogo: LogoName = isDark || isNight ? 'ft-white' : 'ft'

  // Cycle: light → dark → night → light
  const handleThemeToggle = useCallback(() => {
    if (setTheme) {
      if (currentTheme === 'light') setTheme('dark')
      else if (currentTheme === 'dark') setTheme('night')
      else setTheme('light')
    } else {
      const html = document.documentElement
      const current = html.classList.contains('night') ? 'night' : html.classList.contains('dark') ? 'dark' : 'light'
      html.classList.remove('light', 'dark', 'night')
      if (current === 'light') html.classList.add('dark')
      else if (current === 'dark') html.classList.add('night')
      else html.classList.add('light')
    }
  }, [currentTheme, setTheme])

  const handleLogout = () => {
    logout()
    const host = window.location.hostname
    if (host === 'freighttiger.com' || host.endsWith('.freighttiger.com')) {
      window.location.href = 'https://www.freighttiger.com/login'
    } else {
      navigate('/login', { replace: true })
    }
  }

  const userName = user?.name?.trim() || ''
  const userRole = user?.userRole?.trim() || ''

  const branchName = useMemo(() => {
    if (hierarchyError) return null
    if (!hierarchyData?.data?.total_branches || !user?.branchId) return null
    const branch = hierarchyData.data.total_branches.find(
      (b) => b.fteid === user.branchId
    )
    return branch?.name || null
  }, [hierarchyData, user?.branchId, hierarchyError])

  useEffect(() => {
    let isMounted = true
    if (!isAuthenticated) {
      setCompanyDisplayName('')
      return undefined
    }

    const loadCompanyName = async () => {
      try {
        const companyInfo = await getCompanyInfo()
        if (isMounted) {
          const name = companyInfo?.name || ''
          setCompanyDisplayName(name)
          setCompanyLogoName(resolveCompanyLogo(name))
        }
      } catch {
        if (isMounted) {
          setCompanyDisplayName('')
          setCompanyLogoName(null)
        }
      }
    }

    loadCompanyName()
    return () => { isMounted = false }
  }, [isAuthenticated])

  const headerUser = useMemo(() => {
    if (!isAuthenticated || !user) return undefined
    return {
      name: userName,
      role: userRole,
      location: branchName || undefined,
      badge: 'Admin',
    }
  }, [isAuthenticated, user, userName, userRole, branchName])

  const headerCompany = useMemo(() => {
    const resolvedLogo =
      companyLogoName === 'ft'
        ? defaultFtLogo
        : companyLogoName || defaultFtLogo

    return {
      name: resolvedLogo as LogoName,
      displayName: companyDisplayName || 'Freight Tiger',
    }
  }, [companyDisplayName, companyLogoName, defaultFtLogo])

  return (
    <div
      className={getChromeSurfaceClass(chromeMode, 'secondary')}
      style={{
        ...getChromeSurfaceStyle(chromeMode, 'secondary'),
        borderBottom: '1px solid var(--border-primary)',
      }}
    >
      <FTAppHeader
        key={`${currentTheme}-${headerCompany.name}`}
        size="xl"
        device="Desktop"
        glass={chromeMode === 'glass' ? 'prominent' : false}
        className={`w-full max-w-none summary-app-header ${chromeMode === 'glass' ? 'summary-app-header-glass' : 'summary-app-header-solid'}`}
        leftAddon={() => (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--spacing-x5)',
            }}
          >
            <div
              className={getChromeInsetClass(chromeMode)}
              style={{
                ...getChromeInsetStyle(chromeMode),
                borderRadius: '9999px',
                padding: 'var(--spacing-x4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '3.375rem',
                height: '3.375rem',
                flexShrink: 0,
              }}
            >
              <svg
                className="shrink-0"
                width="24"
                height="24"
                viewBox="0 0 21 21"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={{ width: 'var(--spacing-x6)', height: 'var(--spacing-x6)' }}
              >
                <path
                  d="M3 3h6v6H3zM12 3h6v6h-6zM12 12h6v6h-6zM3 12h6v6H3z"
                  stroke="var(--primary)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div style={{ height: '1.75rem', width: '11.89rem', display: 'flex', alignItems: 'center' }}>
              <Logo name={defaultFtLogo} width={191} height={28} />
            </div>
          </div>
        )}
        user={headerUser}
        userCompany={headerCompany}
        showThemeIcon
        themeIcon={currentTheme === 'light' ? (
          /* Moon icon — click to go dark */
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
          </svg>
        ) : currentTheme === 'dark' ? (
          /* Stars icon — click to go night */
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z" />
            <path d="M18 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
          </svg>
        ) : (
          /* Sun icon — click to go light */
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
        )}
        onThemeIconClick={handleThemeToggle}
        onUserMenuItemClick={(item) => {
          if (item === 'logout') {
            handleLogout()
          }
        }}
      />
    </div>
  )
}
