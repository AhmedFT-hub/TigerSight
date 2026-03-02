import { useState, useEffect, useMemo, useRef } from 'react'
import { Logo, Icon, type LogoName } from 'ft-design-system'
import { useAuth } from '../auth/AuthContext'
import { useNavigate } from 'react-router-dom'
import { getCompanyInfo } from '../data/companyApiService'
import { useCompanyHierarchy } from '../hooks/useRealApiData'

type CompanyLogoName = LogoName

const resolveCompanyLogo = (companyName: string): CompanyLogoName | null => {
  const normalized = companyName.trim().toLowerCase()
  if (!normalized) return null
  if (normalized.includes('tata motors') || normalized.includes('tatamotors')) {
    return 'tata-motors'
  }
  if (normalized.includes('shadow')) return 'shadowfax'
  if (normalized.includes('jsw')) return 'jsw-one'
  return null
}

/* ── Inline SVG icons matching ft-design-system AppHeader ── */

const GridIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 21 21" fill="none">
    <path d="M3 3h6v6H3zM12 3h6v6h-6zM12 12h6v6h-6zM3 12h6v6H3z"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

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
  const [companyLogoName, setCompanyLogoName] = useState<CompanyLogoName | null>(null)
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
    navigate('/login', { replace: true })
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
      setCompanyLogoName(null)
      setCompanyDisplayName('')
      return undefined
    }

    const loadCompanyLogo = async () => {
      try {
        const companyInfo = await getCompanyInfo()
        const companyName = companyInfo?.name || ''
        const logoName = resolveCompanyLogo(companyName)
        if (isMounted) {
          setCompanyLogoName(logoName)
          setCompanyDisplayName(companyName)
        }
      } catch {
        if (isMounted) {
          setCompanyLogoName(null)
          setCompanyDisplayName('')
        }
      }
    }

    loadCompanyLogo()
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
      backgroundColor: '#000000',
      borderBottom: '1px solid #1a1a1a',
      boxSizing: 'border-box',
      flexShrink: 0,
    }}>
      {/* ── LEFT: Grid icon + FT logo + company info ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        {/* Grid icon circle */}
        <div style={{
          width: 40,
          height: 40,
          borderRadius: '50%',
          backgroundColor: '#0a0a0a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#a1a1aa',
          flexShrink: 0,
        }}>
          <GridIcon size={20} />
        </div>

        {/* FT logo */}
        <div style={{ height: 28, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          <Logo name="ft-white" width={163} height={28} />
        </div>

        {/* Company name + branch divider */}
        {isAuthenticated && (companyDisplayName || branchName) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginLeft: 4 }}>
            {/* Vertical divider between FT logo and company */}
            <span style={{ width: 1, height: 24, backgroundColor: '#1a1a1a', flexShrink: 0 }} />
            {companyDisplayName && (
              <span style={{
                fontSize: 14,
                fontWeight: 600,
                color: '#f4f4f5',
                whiteSpace: 'nowrap',
                letterSpacing: '-0.01em',
              }}>
                {companyDisplayName}
              </span>
            )}
            {branchName && (
              <>
                <span style={{ width: 1, height: 16, backgroundColor: '#1a1a1a', flexShrink: 0 }} />
                <span style={{
                  fontSize: 12,
                  fontWeight: 400,
                  color: '#71717a',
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
            background: 'transparent', cursor: 'pointer', color: '#a1a1aa',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'color 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.color = '#f4f4f5' }}
            onMouseLeave={e => { e.currentTarget.style.color = '#a1a1aa' }}
          >
            <RocketIcon size={20} />
          </button>
          <button type="button" style={{
            width: 24, height: 24, padding: 0, border: 'none',
            background: 'transparent', cursor: 'pointer', color: '#a1a1aa',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'color 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.color = '#f4f4f5' }}
            onMouseLeave={e => { e.currentTarget.style.color = '#a1a1aa' }}
          >
            <BellIcon size={20} />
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
              backgroundColor: '#0a0a0a',
              cursor: 'pointer',
            }}
              onClick={() => setIsDropdownOpen(prev => !prev)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsDropdownOpen(prev => !prev) } }}
              role="button"
              tabIndex={0}
            >
              {/* Company logo inside profile trigger */}
              {companyLogoName && (
                <div style={{ height: 26, width: 155, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                  <Logo name={companyLogoName} width={155} height={26} />
                </div>
              )}

              {/* Avatar */}
              <div style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                backgroundColor: '#1a1a1a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 14,
                fontWeight: 600,
                color: '#a1a1aa',
                flexShrink: 0,
                border: '1px solid #262626',
              }}>
                {initials}
              </div>
            </div>

            {/* Logout button — always visible */}
            <button
              type="button"
              onClick={handleLogout}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid #262626',
                backgroundColor: 'transparent',
                cursor: 'pointer',
                color: '#EF4444',
                fontSize: 13,
                fontWeight: 500,
                whiteSpace: 'nowrap',
                transition: 'background-color 0.15s, border-color 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#141414'; e.currentTarget.style.borderColor = '#EF444440' }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.borderColor = '#262626' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 16, height: 16, flexShrink: 0 }}>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              Logout
            </button>

            {/* ── Dropdown ── */}
            {isDropdownOpen && (
              <div style={{
                position: 'absolute',
                top: 'calc(100% + 12px)',
                right: 0,
                width: 400,
                backgroundColor: '#0a0a0a',
                border: '1px solid #1a1a1a',
                borderRadius: 8,
                boxShadow: '0 8px 32px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.03) inset',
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
                    backgroundColor: '#1a1a1a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 20,
                    fontWeight: 600,
                    color: '#a1a1aa',
                    flexShrink: 0,
                    border: '1px solid #262626',
                  }}>
                    {initials}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* Name + badge row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 16, fontWeight: 600, color: '#f4f4f5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {userName}
                      </span>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: '#a1a1aa',
                        backgroundColor: '#1a1a1a',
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
                        <span style={{ fontSize: 13, fontWeight: 400, color: '#a1a1aa' }}>{userRole}</span>
                      )}
                      {branchName && (
                        <>
                          <span style={{ width: 3, height: 3, borderRadius: '50%', backgroundColor: '#404040', flexShrink: 0 }} />
                          <span style={{ fontSize: 13, fontWeight: 500, color: '#71717a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {branchName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Divider */}
                <div style={{ height: 1, backgroundColor: '#1a1a1a', margin: '0 20px' }} />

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
                        color: '#d4d4d8',
                        fontSize: 14,
                        fontWeight: 400,
                        width: '100%',
                        textAlign: 'left',
                        transition: 'background-color 0.1s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#141414' }}
                      onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent' }}
                    >
                      <Icon name={item.icon as any} size={16} color="#71717a" />
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Divider */}
                <div style={{ height: 1, backgroundColor: '#1a1a1a', margin: '0 20px' }} />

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
                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#141414' }}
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
