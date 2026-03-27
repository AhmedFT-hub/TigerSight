import { useMemo, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Tabs, TabsList, TabsTrigger } from 'ft-design-system'

/** Module tabs matching the design: Overview | Plan | Execute | Audit | Agents */
const MODULE_TABS = [
  { id: 'overview', label: 'Overview', url: '/summarydashboard/overview' },
  { id: 'plan', label: 'Plan', url: '/summarydashboard/plan/orders' },
  { id: 'execute', label: 'Execute', url: '/summarydashboard/execute/liveview' },
  { id: 'audit', label: 'Audit', url: '/summarydashboard/audit' },
  { id: 'agents', label: 'Agents', url: '/summarydashboard/agents' },
] as const

/** Map URL path segment to module tab ID */
function resolveActiveModule(pathname: string): string {
  const segments = pathname.replace('/summarydashboard', '').split('/').filter(Boolean)
  const module = segments[0] || 'execute'
  if (module === 'overview') return 'overview'
  if (module === 'plan') return 'plan'
  if (module === 'audit') return 'audit'
  if (module === 'agents') return 'agents'
  return 'execute'
}

export default function ModuleNavigationTabs() {
  const location = useLocation()
  const navigate = useNavigate()

  const activeModule = useMemo(() => {
    if (!location.pathname.startsWith('/summarydashboard')) return 'execute'
    return resolveActiveModule(location.pathname)
  }, [location.pathname])

  const handleModuleChange = useCallback((moduleId: string) => {
    const mod = MODULE_TABS.find(m => m.id === moduleId)
    if (mod) navigate(mod.url, { state: { from: location.pathname } })
  }, [navigate, location.pathname])

  return (
    <Tabs
      activeTab={MODULE_TABS.findIndex(m => m.id === activeModule)}
      onTabChange={(index) => handleModuleChange(MODULE_TABS[index].id)}
    >
      <TabsList>
        {MODULE_TABS.map((mod) => (
          <TabsTrigger key={mod.id} value={mod.id}>
            {mod.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
