import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { RequireAuth } from './auth/RequireAuth';
import { BoardPage } from './pages/BoardPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { ChatPage } from './pages/ChatPage';
import { DashboardPage } from './pages/DashboardPage';
import { EpicDetailPage } from './pages/EpicDetailPage';
import { EpicsPage } from './pages/EpicsPage';
import { HelpPage } from './pages/HelpPage';
import { IssuePage } from './pages/IssuePage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyWorkPage } from './pages/MyWorkPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OrganizationPage } from './pages/OrganizationPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectSettingsPage } from './pages/ProjectSettingsPage';
import { ProjectSummaryPage } from './pages/ProjectSummaryPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { RegisterPage } from './pages/RegisterPage';
import { SprintDetailPage } from './pages/SprintDetailPage';
import { SprintReportPage } from './pages/SprintReportPage';
import { SprintsPage } from './pages/SprintsPage';
import { TeamPage } from './pages/TeamPage';

function ProtectedLayout() {
  return (
    <RequireAuth>
      <AppShell>
        <Routes>
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/organizations/:id" element={<OrganizationPage />} />
          <Route path="/my-work" element={<MyWorkPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />

          <Route path="/projects/:key" element={<Navigate to="summary" replace />} />
          <Route path="/projects/:key/summary" element={<ProjectSummaryPage />} />
          <Route path="/projects/:key/backlog" element={<ProjectPage />} />
          <Route path="/projects/:key/sprints" element={<SprintsPage />} />
          <Route path="/projects/:key/sprints/:id" element={<SprintDetailPage />} />
          <Route path="/projects/:key/board" element={<BoardPage />} />
          <Route path="/projects/:key/epics" element={<EpicsPage />} />
          <Route path="/projects/:key/epics/:number" element={<EpicDetailPage />} />
          <Route path="/projects/:key/team" element={<TeamPage />} />
          <Route path="/projects/:key/chat" element={<ChatPage />} />
          <Route path="/projects/:key/settings" element={<ProjectSettingsPage />} />

          <Route path="/issues/:key" element={<IssuePage />} />
          <Route path="/sprints/:id/report" element={<SprintReportPage />} />
          <Route path="*" element={<Navigate to="/projects" replace />} />
        </Routes>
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
      <Route path="/*" element={<ProtectedLayout />} />
    </Routes>
  );
}
