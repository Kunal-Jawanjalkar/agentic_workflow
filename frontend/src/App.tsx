import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/app/AppLayout'
import { WorkflowEditorPage } from '@/components/app/WorkflowLayout'
import { WorkflowsPage } from '@/features/workflows/WorkflowsPage'
import { PlaceholderPage } from '@/features/app/PlaceholderPage'
import { GuestRoute } from '@/features/auth/GuestRoute'
import { LoginPage } from '@/features/auth/LoginPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { HomePage } from '@/features/home/HomePage'
import { ApprovalsPage } from '@/features/approvals/ApprovalsPage'
import { CredentialsPage } from '@/features/credentials/CredentialsPage'
import { KnowledgePage } from '@/features/knowledge/KnowledgePage'
import { RunsPage } from '@/features/runs/RunsPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { ToolsPage } from '@/features/tools/ToolsPage'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="workflows" element={<WorkflowsPage />} />
          <Route path="workflows/:workflowId" element={<WorkflowEditorPage />} />
          <Route path="runs" element={<RunsPage />} />
          <Route path="approvals" element={<ApprovalsPage />} />
          <Route path="evals" element={<PlaceholderPage title="Evals" />} />
          <Route path="tools" element={<ToolsPage />} />
          <Route path="knowledge" element={<KnowledgePage />} />
          <Route path="credentials" element={<CredentialsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route
          path="/login"
          element={
            <GuestRoute>
              <LoginPage />
            </GuestRoute>
          }
        />
        <Route
          path="/register"
          element={
            <GuestRoute>
              <RegisterPage />
            </GuestRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App
