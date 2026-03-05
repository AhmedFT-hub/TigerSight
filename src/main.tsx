import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FTProvider, cssVariables } from 'ft-design-system'
import 'ft-design-system/styles.css'
import App from './App'
import './index.css'
import { AuthProvider } from './modules/summary-dashboard/auth/AuthContext'
import { ThemeProvider, useTheme } from './modules/summary-dashboard/context/ThemeContext'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 1,
    },
  },
})

const tokenStyleId = 'ft-design-system-tokens'
if (!document.getElementById(tokenStyleId)) {
  const style = document.createElement('style')
  style.id = tokenStyleId
  style.textContent = cssVariables
  document.head.appendChild(style)
}

function ThemedApp() {
  const { isDark } = useTheme()
  return (
    <FTProvider theme={isDark ? 'night' : 'light'} injectCSS={false}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter basename="/v10/agentic/control-tower">
            <App />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </FTProvider>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <ThemedApp />
    </ThemeProvider>
  </React.StrictMode>,
)
