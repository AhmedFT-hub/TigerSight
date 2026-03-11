import { useMemo, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getAvailableModules, navigationUtils } from '../config/moduleNavigation'
import { usePermissions } from '../hooks/usePermissions'

export default function ModuleNavigationTabs() {
  const { userPermissions } = usePermissions()
  const location = useLocation()
  const navigate = useNavigate()
  const availableModules = useMemo(() => getAvailableModules(userPermissions || []), [userPermissions])

  // Include "Pulse" (Summary Dashboard) as the first option
  const allModules = useMemo(() => {
    const modules = [
      {
        id: 'war-room',
        label: 'Overview',
        url: '/summarydashboard?tab=war-room',
        isInternal: true
      },
      {
        id: 'exceptions',
        label: 'Live view',
        url: '/summarydashboard?tab=exceptions',
        isInternal: true
      },
      {
        id: 'network',
        label: 'Network',
        url: '/summarydashboard?tab=network',
        isInternal: true
      },
      {
        id: 'agents',
        label: 'Agents',
        url: '/summarydashboard?tab=agents',
        isInternal: true
      },
      ...availableModules.map(module => ({
        ...module,
        isInternal: false
      }))
    ]
    return modules
  }, [availableModules])

  // Determine active module based on current URL
  const activeModule = useMemo(() => {
    if (allModules.length === 0) return ''
    const currentPath = location.pathname
    const searchParams = new URLSearchParams(location.search)
    
    // Active Journeys: tab=journeys (map) or tab=journeys-at-risk (both inside Active Journeys)
    if (currentPath === '/summarydashboard' || currentPath.startsWith('/summarydashboard')) {
      const tab = searchParams.get('tab')
      if (tab === 'war-room') {
        return 'war-room'
      }
      if (tab === 'cockpit') {
        return 'cockpit'
      }
      if (tab === 'exceptions') {
        return 'exceptions'
      }
      if (tab === 'network') {
        return 'network'
      }
      if (tab === 'agents' || tab?.startsWith('agents-')) {
        return 'agents'
      }
      return 'exceptions'
    }
    
    // Check external modules
    const active = allModules.find(module => 
      !module.isInternal && currentPath.startsWith(module.url)
    )
    return active?.id || 'exceptions'
  }, [allModules, location.pathname, location.search])

  if (allModules.length === 0) {
    return null
  }

  const handleModuleChange = useCallback((moduleId: string) => {
    const module = allModules.find(m => m.id === moduleId)
    if (!module) return

    if (module.isInternal) {
      navigate(module.url, { state: { from: location.pathname } })
    } else {
      navigationUtils.navigateToModule(moduleId)
    }
  }, [allModules, navigate, location.pathname])

  return (
    <div style={{ display: 'inline-flex', borderRadius: '10px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.04)' }}>
      {allModules.map((module) => {
        const isActive = module.id === activeModule
        const isAgents = module.id === 'agents'
        return (
          <button
            key={module.id}
            type="button"
            onClick={() => handleModuleChange(module.id)}
            style={{
              padding: '6px 16px',
              fontSize: '13px',
              fontWeight: isActive ? 600 : 400,
              color: isAgents
                ? (isActive ? '#FE8E11' : 'rgba(254,142,17,0.6)')
                : (isActive ? '#FFFFFF' : 'rgba(255,255,255,0.5)'),
              backgroundColor: isAgents
                ? (isActive ? 'rgba(254,142,17,0.12)' : 'transparent')
                : (isActive ? 'rgba(255,255,255,0.12)' : 'transparent'),
              border: 'none',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              whiteSpace: 'nowrap',
              letterSpacing: '0.01em',
              fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
              ...(isAgents && isActive ? { boxShadow: '0 0 12px rgba(254,142,17,0.15)' } : {}),
            }}
          >
            {isAgents && <span style={{ marginRight: 4, fontSize: 11 }}>✦</span>}
            {module.label}
          </button>
        )
      })}
    </div>
  )
}
