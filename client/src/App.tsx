import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage } from './pages/LoginPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectPage } from './pages/ProjectPage';
import { IssuePage } from './pages/IssuePage';
import { BoardPage } from './pages/BoardPage';
import { SprintsPage } from './pages/SprintsPage';
import { DashboardPage } from './pages/DashboardPage';
import { SprintReportPage } from './pages/SprintReportPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { MembersPage } from './pages/MembersPage';
import { RequireAuth } from './auth/RequireAuth';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireAuth>
            <ChangePasswordPage />
          </RequireAuth>
        }
      />
      <Route
        path="/projects"
        element={
          <RequireAuth>
            <ProjectsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/projects/:key"
        element={
          <RequireAuth>
            <ProjectPage />
          </RequireAuth>
        }
      />
      <Route
        path="/projects/:key/board"
        element={
          <RequireAuth>
            <BoardPage />
          </RequireAuth>
        }
      />
      <Route
        path="/projects/:key/sprints"
        element={
          <RequireAuth>
            <SprintsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/issues/:key"
        element={
          <RequireAuth>
            <IssuePage />
          </RequireAuth>
        }
      />
      <Route
        path="/projects/:key/members"
        element={
          <RequireAuth>
            <MembersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/dashboard"
        element={
          <RequireAuth>
            <DashboardPage />
          </RequireAuth>
        }
      />
      <Route
        path="/sprints/:id/report"
        element={
          <RequireAuth>
            <SprintReportPage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/projects" replace />} />
    </Routes>
  );
}
