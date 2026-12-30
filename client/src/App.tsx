import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth/RequireAuth';
import { AppShell } from './components/AppShell';
import { BoardPage } from './pages/BoardPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { EpicDetailPage } from './pages/EpicDetailPage';
import { EpicsPage } from './pages/EpicsPage';
import { IssuePage } from './pages/IssuePage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyWorkPage } from './pages/MyWorkPage';
import { PeoplePage } from './pages/PeoplePage';
import { PermissionsPage } from './pages/PermissionsPage';
import { RolesPage } from './pages/RolesPage';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectSummaryPage } from './pages/ProjectSummaryPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { RegisterPage } from './pages/RegisterPage';
import { SprintReportPage } from './pages/SprintReportPage';
import { SprintsPage } from './pages/SprintsPage';

function ProtectedLayout() {
  return (
    <RequireAuth>
      <AppShell>
        <Outlet />
      </AppShell>
    </RequireAuth>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedLayout />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/my-work" element={<MyWorkPage />} />
        <Route path="/projects/:key" element={<ProjectPage />} />
        <Route path="/projects/:key/summary" element={<ProjectSummaryPage />} />
        <Route path="/projects/:key/board" element={<BoardPage />} />
        <Route path="/projects/:key/sprints" element={<SprintsPage />} />
        <Route path="/projects/:key/epics" element={<EpicsPage />} />
        <Route path="/projects/:key/epics/:number" element={<EpicDetailPage />} />
        <Route path="/projects/:key/people" element={<PeoplePage />} />
        <Route path="/projects/:key/permissions" element={<PermissionsPage />} />
        <Route path="/issues/:key" element={<IssuePage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/admin/roles" element={<RolesPage />} />
        <Route path="/sprints/:id/report" element={<SprintReportPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/projects" replace />} />
    </Routes>
  );
}
