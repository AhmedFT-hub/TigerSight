import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FTProvider } from 'ft-design-system'
import 'ft-design-system/styles.css'
import App from './App'
import './index.css'
import { AuthProvider } from './modules/summary-dashboard/auth/AuthContext'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 1,
    },
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <FTProvider theme="system">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter basename={import.meta.env.DEV ? '/' : '/v10/agentic/control-tower'}>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </FTProvider>
  </React.StrictMode>,
)
