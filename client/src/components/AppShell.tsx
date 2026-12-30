import {
  BarChart3,
  Bell,
  ChevronRight,
  FolderKanban,
  HelpCircle,
  Inbox,
  Menu,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link as RouterLink, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useNotificationCount } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { useColorMode } from './ThemeModeProvider';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';

type NavItem = {
  to: string;
  label: string;
  end: boolean;
  icon: typeof FolderKanban;
};

const WORKSPACE_ITEMS: NavItem[] = [
  { to: '/projects', label: 'Projects', end: true, icon: FolderKanban },
  { to: '/my-work', label: 'My work', end: false, icon: Inbox },
  { to: '/dashboard', label: 'Dashboard', end: false, icon: BarChart3 },
];

const PERSONAL_ITEMS: NavItem[] = [
  { to: '/notifications', label: 'Notifications', end: false, icon: Bell },
  { to: '/profile', label: 'Profile', end: false, icon: User },
  { to: '/help', label: 'Help', end: false, icon: HelpCircle },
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
  dashboard: 'Dashboard',
  'my-work': 'My work',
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

function NavGroup({
  title,
  items,
  unread,
  onNavigate,
}: {
  title: string;
  items: NavItem[];
  unread: number;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </p>
      {items.map(({ to, label, end, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `group relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm no-underline transition-colors ${
              isActive
                ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-primary'
                : 'text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground'
            }`
          }
        >
          <Icon className="size-4 shrink-0 opacity-75 group-hover:opacity-100" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {label === 'Notifications' && unread > 0 && (
            <span
              aria-hidden
              className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </NavLink>
      ))}
    </div>
  );
}

function SidebarContent({ unread, onNavigate }: { unread: number; onNavigate?: () => void }) {
  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-2 px-4">
        <RouterLink to="/projects" className="flex items-center gap-2 no-underline">
          <span
            aria-hidden
            className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground"
          >
            S
          </span>
          <span className="text-sm font-semibold tracking-tight text-foreground">Stacklist</span>
        </RouterLink>
      </div>

      <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-2 py-3" aria-label="Application">
        <NavGroup title="Workspace" items={WORKSPACE_ITEMS} unread={unread} onNavigate={onNavigate} />
        <NavGroup title="Personal" items={PERSONAL_ITEMS} unread={unread} onNavigate={onNavigate} />
      </nav>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { mode, toggle } = useColorMode();
  const navigate = useNavigate();
  const location = useLocation();
  const crumbs = useBreadcrumbs();
  const counts = useNotificationCount();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  const unread = counts.data?.unread ?? 0;

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <SidebarContent unread={unread} />
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 bg-black/50"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative z-10 flex w-64 max-w-[80vw] flex-col bg-sidebar shadow-xl">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close navigation"
              className="absolute top-3 right-2"
              onClick={() => setMenuOpen(false)}
            >
              <X />
            </Button>
            <SidebarContent unread={unread} onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-card/85 px-4 backdrop-blur-md lg:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              className="md:hidden"
              aria-label="Open navigation"
              onClick={() => setMenuOpen(true)}
            >
              <Menu />
            </Button>

            <nav aria-label="breadcrumb" className="flex min-w-0 items-center gap-1 text-sm">
              {crumbs.map((crumb, index) => (
                <span key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1">
                  {index > 0 && (
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  {crumb.to ? (
                    <RouterLink
                      to={crumb.to}
                      className="truncate rounded px-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {crumb.label}
                    </RouterLink>
                  ) : (
                    <span className="truncate px-1 font-medium text-foreground">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
          </div>

          {user && (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggle}
                aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={mode === 'dark' ? 'Switch to light' : 'Switch to dark'}
              >
                {mode === 'dark' ? <Sun /> : <Moon />}
              </Button>

              <RouterLink
                to="/profile"
                aria-label="Your profile"
                className="flex items-center gap-2 rounded-md px-1 py-1 transition-colors hover:bg-muted"
              >
                <Avatar className="size-7">
                  {user.hasAvatar && <AvatarImage src={`/api/v1/auth/users/${user.id}/avatar`} alt="" />}
                  <AvatarFallback className="bg-primary text-xs font-bold text-primary-foreground">
                    {initials(user.fullName)}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden text-sm font-medium sm:inline">{user.fullName}</span>
              </RouterLink>

              <Button variant="outline" size="sm" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          )}
        </header>

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
