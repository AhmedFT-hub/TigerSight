import { useState, useEffect, useMemo, useRef } from 'react'
import { Logo, Icon } from 'ft-design-system'
import { useAuth } from '../auth/AuthContext'
import { useNavigate } from 'react-router-dom'
import { getCompanyInfo } from '../data/companyApiService'
import { useCompanyHierarchy } from '../hooks/useRealApiData'
import { useTheme } from '../context/ThemeContext'



/* ── Inline SVG icons matching ft-design-system AppHeader ── */

const BellIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M10.268 21C10.4435 21.304 10.696 21.5565 11 21.732C11.304 21.9075 11.6489 22 12 22C12.3511 22 12.696 21.9075 13 21.732C13.304 21.5565 13.5565 21.304 13.732 21M18 8C18 6.4087 17.3679 4.88258 16.2426 3.75736C15.1174 2.63214 13.5913 2 12 2C10.4087 2 8.88258 2.63214 7.75736 3.75736C6.63214 4.88258 6 6.4087 6 8C6 15 3 17 3 17H21C21 17 18 15 18 8Z"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const RocketIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M12 14.9998L9 11.9998M12 14.9998C13.3968 14.4685 14.7369 13.7985 16 12.9998M12 14.9998V19.9998C12 19.9998 15.03 19.4498 16 17.9998C17.08 16.3798 16 12.9998 16 12.9998M9 11.9998C9.53214 10.6053 10.2022 9.26727 11 7.99984C12.1652 6.21523 13.7876 4.77231 15.7 3.82984C17.6124 2.88737 19.7453 2.47963 21.87 2.64984C22.0402 4.77453 21.6325 6.90748 20.69 8.81984C19.7475 10.7322 18.3046 12.3546 16.52 13.5198C16.52 13.5198 16 12.9998 16 12.9998M9 11.9998H4C4 11.9998 4.55 8.96984 6 7.99984C7.62 6.91984 11 7.99984 11 7.99984M4.5 16.4998C3 17.7598 2.5 21.4998 2.5 21.4998C2.5 21.4998 6.24 20.9998 7.5 19.4998C8.21 18.6598 8.2 17.3698 7.41 16.5898C7.02131 16.2188 6.50929 16.0044 5.97223 15.9878C5.43516 15.9712 4.91088 16.1535 4.5 16.4998Z"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const SunIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

const MoonIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/* ── Dropdown menu items (matching ft-design-system) ── */
const MENU_ITEMS = [
  { id: 'view-profile', label: 'View Profile', icon: 'user' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'change-desk', label: 'Change Desk', icon: 'refresh' },
  { id: 'change-password', label: 'Change Password', icon: 'password' },
] as const

export default function AppHeader() {
  const { user, logout, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const { isDark, toggleTheme, variant, setVariant } = useTheme()
  const [companyDisplayName, setCompanyDisplayName] = useState('')
  const { data: hierarchyData, error: hierarchyError } = useCompanyHierarchy()

  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const profileRef = useRef<HTMLDivElement>(null)

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!isDropdownOpen) return
    const handleClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [isDropdownOpen])

  const handleLogout = () => {
    logout()
    const host = window.location.hostname
    if (host === 'freighttiger.com' || host.endsWith('.freighttiger.com')) {
      window.location.href = 'https://www.freighttiger.com/login'
    } else {
      navigate('/login', { replace: true })
    }
  }

  const handleMenuItemClick = (item: string) => {
    setIsDropdownOpen(false)
    if (item === 'logout') {
      handleLogout()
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
          setCompanyDisplayName(companyInfo?.name || '')
        }
      } catch {
        if (isMounted) {
          setCompanyDisplayName('')
        }
      }
    }

    loadCompanyName()
    return () => { isMounted = false }
  }, [isAuthenticated])

  const initials = useMemo(() => {
    if (!userName) return '?'
    const parts = userName.split(' ').filter(Boolean)
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    return parts[0][0]?.toUpperCase() || '?'
  }, [userName])

  return (
    <header style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
      height: 64,
      padding: '0 16px',
      backgroundColor: 'var(--background)',
      borderBottom: '1px solid var(--border)',
      boxSizing: 'border-box',
      flexShrink: 0,
    }}>
      {/* ── LEFT: FT logo + company info ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        {/* FT logo */}
        <div style={{ height: 28, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          <Logo name="ft-white" width={163} height={28} />
        </div>

        {/* Company name + branch divider */}
        {isAuthenticated && (companyDisplayName || branchName) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginLeft: 4 }}>
            {/* Vertical divider between FT logo and company */}
            <span style={{ width: 1, height: 24, backgroundColor: 'var(--border)', flexShrink: 0 }} />
            {companyDisplayName && (
              <span style={{
                fontSize: 14,
                fontWeight: 600,
                color: 'var(--foreground)',
                whiteSpace: 'nowrap',
                letterSpacing: '-0.01em',
              }}>
                {companyDisplayName}
              </span>
            )}
            {branchName && (
              <>
                <span style={{ width: 1, height: 16, backgroundColor: 'var(--border)', flexShrink: 0 }} />
                <span style={{
                  fontSize: 12,
                  fontWeight: 400,
                  color: 'var(--muted-foreground)',
                  whiteSpace: 'nowrap',
                }}>
                  {branchName}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* ── RIGHT: Action icons + User profile ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        {/* Notification icons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <button type="button" style={{
            width: 24, height: 24, padding: 0, border: 'none',
            background: 'transparent', cursor: 'pointer', color: 'var(--muted-foreground)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'color 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--foreground)' }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--muted-foreground)' }}
          >
            <RocketIcon size={20} />
          </button>
          <button type="button" style={{
            width: 24, height: 24, padding: 0, border: 'none',
            background: 'transparent', cursor: 'pointer', color: 'var(--muted-foreground)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'color 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--foreground)' }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--muted-foreground)' }}
          >
            <BellIcon size={20} />
          </button>
          {/* Theme variant toggle */}
          <button
            type="button"
            onClick={() => setVariant(variant === 'origin-ui' ? 'ft-dark' : 'origin-ui')}
            title={variant === 'origin-ui' ? 'Switch to FT Dark theme' : 'Switch to Origin UI theme'}
            style={{
              height: 24, padding: '0 6px', border: '1px solid var(--border)',
              borderRadius: 6, background: 'var(--secondary)', cursor: 'pointer',
              color: 'var(--muted-foreground)', fontSize: 10, fontWeight: 600,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'color 0.15s, border-color 0.15s', letterSpacing: '0.02em',
            }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--foreground)'; e.currentTarget.style.borderColor = 'var(--ring)' }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--muted-foreground)'; e.currentTarget.style.borderColor = 'var(--border)' }}
          >
            {variant === 'origin-ui' ? 'OUI' : 'FT'}
          </button>
        </div>

        {/* User profile section */}
        {isAuthenticated && user && (
          <div ref={profileRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 12 }}>
            {/* Trigger: company logo + avatar */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 15,
              padding: 8,
              borderRadius: 8,
              backgroundColor: 'var(--secondary)',
              cursor: 'pointer',
            }}
              onClick={() => setIsDropdownOpen(prev => !prev)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsDropdownOpen(prev => !prev) } }}
              role="button"
              tabIndex={0}
            >
              {/* Company name */}
              {companyDisplayName && (
                <span style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--foreground)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 180,
                }}>
                  {companyDisplayName}
                </span>
              )}

              {/* Avatar */}
              <div style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                backgroundColor: 'var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 14,
                fontWeight: 600,
                color: 'var(--muted-foreground)',
                flexShrink: 0,
                border: '1px solid var(--input)',
              }}>
                {initials}
              </div>
            </div>

            {/* ── Dropdown ── */}
            {isDropdownOpen && (
              <div style={{
                position: 'absolute',
                top: 'calc(100% + 12px)',
                right: 0,
                width: 400,
                backgroundColor: 'var(--secondary)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                boxShadow: '0 8px 32px rgba(0,0,0,0.6), 0 0 0 1px var(--card) inset',
                zIndex: 1000,
                padding: '20px 0',
                animation: 'appheader-dropdown-in 0.15s ease-out',
              }}>
                {/* User info block */}
                <div style={{ padding: '0 20px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
                  {/* Large avatar */}
                  <div style={{
                    width: 56,
                    height: 56,
                    borderRadius: '50%',
                    backgroundColor: 'var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 20,
                    fontWeight: 600,
                    color: 'var(--muted-foreground)',
                    flexShrink: 0,
                    border: '1px solid var(--input)',
                  }}>
                    {initials}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* Name + badge row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {userName}
                      </span>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--muted-foreground)',
                        backgroundColor: 'var(--border)',
                        padding: '2px 8px',
                        borderRadius: 4,
                        whiteSpace: 'nowrap',
                      }}>
                        Admin
                      </span>
                    </div>
                    {/* Role + location row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {userRole && (
                        <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--muted-foreground)' }}>{userRole}</span>
                      )}
                      {branchName && (
                        <>
                          <span style={{ width: 3, height: 3, borderRadius: '50%', backgroundColor: 'var(--border)', flexShrink: 0 }} />
                          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted-foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {branchName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Divider */}
                <div style={{ height: 1, backgroundColor: 'var(--border)', margin: '0 20px' }} />

                {/* Menu items */}
                <div style={{ padding: '12px 20px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {MENU_ITEMS.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleMenuItemClick(item.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: 12,
                        borderRadius: 8,
                        border: 'none',
                        backgroundColor: 'transparent',
                        cursor: 'pointer',
                        color: 'var(--foreground)',
                        fontSize: 14,
                        fontWeight: 400,
                        width: '100%',
                        textAlign: 'left',
                        transition: 'background-color 0.1s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'var(--accent)' }}
                      onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent' }}
                    >
                      <Icon name={item.icon as any} size={16} color="var(--muted-foreground)" />
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Divider */}
                <div style={{ height: 1, backgroundColor: 'var(--border)', margin: '0 20px' }} />

                {/* Logout in dropdown too */}
                <div style={{ padding: '12px 20px 0' }}>
                  <button
                    type="button"
                    onClick={() => handleMenuItemClick('logout')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '12px 12px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor: 'transparent',
                      cursor: 'pointer',
                      color: '#EF4444',
                      fontSize: 14,
                      fontWeight: 500,
                      width: '100%',
                      textAlign: 'left',
                      transition: 'background-color 0.1s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'var(--accent)' }}
                    onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent' }}
                  >
                    <Icon name="logout" size={16} color="#EF4444" />
                    Logout
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dropdown animation keyframe */}
      <style>{`
        @keyframes appheader-dropdown-in {
          from { opacity: 0; transform: translateY(-8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </header>
  )
}
