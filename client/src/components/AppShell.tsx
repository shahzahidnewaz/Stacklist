import { Bell, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link as RouterLink, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useNotificationCount } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { useColorMode } from './ThemeModeProvider';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { Separator } from './ui/separator';

const NAV_ITEMS = [
  { to: '/projects', label: 'Projects', end: true },
  { to: '/my-work', label: 'My work', end: false },
  { to: '/dashboard', label: 'Dashboard', end: false },
  { to: '/notifications', label: 'Notifications', end: false },
  { to: '/profile', label: 'Profile', end: false },
  { to: '/help', label: 'Help', end: false },
];

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || parts[0] === '') return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const SEGMENT_LABELS: Record<string, string> = {
  backlog: 'Backlog',
  board: 'Board',
  sprints: 'Sprints',
  team: 'Team',
  chat: 'Chat',
  settings: 'Settings',
  epics: 'Epics',
  summary: 'Summary',
  report: 'Bug report',
  'team-report': 'Team report',
  issues: 'Issues',
  organizations: 'Organizations',
  notifications: 'Notifications',
  profile: 'Profile',
  help: 'Help',
};

function useBreadcrumbs(): { label: string; to?: string }[] {
  const location = useLocation();
  const segments = location.pathname.split('/').filter(Boolean);

  if (segments.length === 0) return [{ label: 'Projects' }];

  const crumbs: { label: string; to?: string }[] = [];

  if (segments[0] === 'projects' && segments[1]) {
    crumbs.push({ label: 'Projects', to: '/projects' });
    crumbs.push({ label: segments[1], to: `/projects/${segments[1]}/summary` });
    for (const segment of segments.slice(2)) {
      crumbs.push({ label: SEGMENT_LABELS[segment] ?? segment });
    }
    return crumbs;
  }

  if (segments[0] === 'issues' && segments[1]) {
    const projectKey = segments[1].split('-')[0];
    return [
      { label: 'Projects', to: '/projects' },
      { label: projectKey, to: `/projects/${projectKey}/summary` },
      { label: segments[1] },
    ];
  }

  if (segments[0] === 'sprints') {
    return [{ label: 'Projects', to: '/projects' }, { label: 'Sprint' }];
  }

  if (segments[0] === 'organizations') {
    return [{ label: 'Projects', to: '/projects' }, { label: 'Organization' }];
  }

  crumbs.push({ label: SEGMENT_LABELS[segments[0]] ?? segments[0] });
  return crumbs;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { mode, toggle } = useColorMode();
  const navigate = useNavigate();
  const crumbs = useBreadcrumbs();
  const counts = useNotificationCount();

  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  const unread = counts.data?.unread ?? 0;

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-60 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="px-4 py-5">
          <RouterLink to="/projects" className="text-lg font-bold text-white no-underline">
            Stacklist
          </RouterLink>
        </div>

        <Separator className="bg-sidebar-border" />

        <nav className="flex flex-col gap-1 p-2" aria-label="Application">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `rounded-md px-3 py-2 text-sm font-medium no-underline transition-colors ${
                  isActive
                    ? 'bg-sidebar-primary text-white'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-4 border-b border-border bg-card/80 px-6 backdrop-blur-md">
          <nav aria-label="breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
            {crumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-2">
                {index > 0 && <span className="text-muted-foreground">/</span>}
                {crumb.to ? (
                  <RouterLink to={crumb.to} className="text-muted-foreground hover:text-foreground">
                    {crumb.label}
                  </RouterLink>
                ) : (
                  <span className="truncate font-medium text-foreground">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>

          {user && (
            <div className="flex shrink-0 items-center gap-3">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggle}
                aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={mode === 'dark' ? 'Switch to light' : 'Switch to dark'}
              >
                {mode === 'dark' ? <Sun /> : <Moon />}
              </Button>

              <RouterLink
                to="/notifications"
                aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                className="relative inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Bell className="size-4" aria-hidden />
                {unread > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </RouterLink>

              <RouterLink to="/profile" aria-label="Your profile">
                <Avatar className="size-7">
                  {user.hasAvatar && <AvatarImage src={`/api/v1/auth/users/${user.id}/avatar`} alt="" />}
                  <AvatarFallback className="bg-primary text-xs font-bold text-primary-foreground">
                    {initials(user.fullName)}
                  </AvatarFallback>
                </Avatar>
              </RouterLink>

              <span className="hidden text-sm text-muted-foreground sm:inline">{user.fullName}</span>

              <Button variant="outline" size="sm" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          )}
        </header>

        <div className="flex-1">{children}</div>
      </div>
    </div>
  );
}
