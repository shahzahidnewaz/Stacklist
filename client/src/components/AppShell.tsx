import { Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link as RouterLink, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useColorMode } from './ThemeModeProvider';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { Separator } from './ui/separator';

const NAV_ITEMS = [
  { to: '/projects', label: 'Projects', end: true },
  { to: '/my-work', label: 'My work', end: false },
  { to: '/dashboard', label: 'Dashboard', end: false },
];

const ADMIN_ITEMS = [{ to: '/admin/roles', label: 'Project roles', end: false }];

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || parts[0] === '') return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function useBreadcrumbs(): { label: string; to?: string }[] {
  const location = useLocation();
  const segments = location.pathname.split('/').filter(Boolean);

  if (segments.length === 0 || segments[0] !== 'projects') {
    if (segments[0] === 'dashboard') return [{ label: 'Dashboard' }];
    if (segments[0] === 'admin') return [{ label: 'Project roles' }];
    if (segments[0] === 'my-work') return [{ label: 'My work' }];
    if (segments[0] === 'issues') {
      return [{ label: 'Projects', to: '/projects' }, { label: segments[1] ?? '' }];
    }
    if (segments[0] === 'sprints') {
      return [{ label: 'Projects', to: '/projects' }, { label: 'Sprint report' }];
    }
    return [];
  }

  const crumbs: { label: string; to?: string }[] = [
    { label: 'Projects', to: segments.length > 1 ? '/projects' : undefined },
  ];
  if (segments[1]) {
    crumbs.push({
      label: segments[1],
      to: segments.length > 2 ? `/projects/${segments[1]}` : undefined,
    });
  }
  if (segments[2]) {
    const labels: Record<string, string> = {
      board: 'Board',
      sprints: 'Sprints',
      people: 'People',
      permissions: 'Permissions',
      epics: 'Epics',
      summary: 'Summary',
    };
    crumbs.push({ label: labels[segments[2]] ?? segments[2] });
  }
  return crumbs;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { mode, toggle } = useColorMode();
  const navigate = useNavigate();
  const crumbs = useBreadcrumbs();

  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }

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

        {user?.role === 'ADMIN' && (
          <nav className="flex flex-col gap-1 p-2" aria-label="Administration">
            <p className="px-3 py-1 text-xs font-bold tracking-wide text-sidebar-foreground/60 uppercase">
              Administration
            </p>
            {ADMIN_ITEMS.map((item) => (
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
        )}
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

              <Avatar className="size-7">
                <AvatarFallback className="bg-primary text-xs font-bold text-primary-foreground">
                  {initials(user.fullName)}
                </AvatarFallback>
              </Avatar>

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
