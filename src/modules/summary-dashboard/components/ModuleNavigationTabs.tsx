import { useMemo, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Tabs, TabsList, TabsTrigger } from 'ft-design-system'

/** Module tabs matching the design: Overview | Plan | Execute | Audit | Agents */
const MODULE_TABS = [
  { id: 'overview', label: 'Overview', url: '/summarydashboard?tab=war-room' },
  { id: 'plan', label: 'Plan', url: '/summarydashboard?tab=orders' },
  { id: 'execute', label: 'Execute', url: '/summarydashboard?tab=exceptions' },
  { id: 'audit', label: 'Audit', url: '/summarydashboard?tab=audit' },
  { id: 'agents', label: 'Agents', url: '/summarydashboard?tab=agents' },
] as const

/** Map URL tab params to module tab IDs */
function resolveActiveModule(tab: string | null): string {
  if (!tab || tab === 'exceptions' || tab === 'network' || tab === 'journeys' || tab === 'journeys-at-risk' || tab === 'cockpit') return 'execute'
  if (tab === 'war-room') return 'overview'
  if (tab === 'orders' || tab === 'shipments' || tab === 'ptl' || tab === 'invoices') return 'plan'
  if (tab === 'audit') return 'audit'
  if (tab === 'agents' || tab.startsWith('agents-')) return 'agents'
  return 'execute'
}

export default function ModuleNavigationTabs() {
  const location = useLocation()
  const navigate = useNavigate()

  const activeModule = useMemo(() => {
    if (!location.pathname.startsWith('/summarydashboard')) return 'execute'
    const tab = new URLSearchParams(location.search).get('tab')
    return resolveActiveModule(tab)
  }, [location.pathname, location.search])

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
