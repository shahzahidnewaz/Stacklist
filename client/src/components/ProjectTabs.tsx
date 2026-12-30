import {
  Kanban,
  Layers,
  LayoutDashboard,
  List,
  MessageSquare,
  Settings,
  Timer,
  Users,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';

const TABS = [
  { slug: 'summary', label: 'Summary', icon: LayoutDashboard },
  { slug: 'backlog', label: 'Backlog', icon: List },
  { slug: 'sprints', label: 'Sprints', icon: Timer },
  { slug: 'board', label: 'Board', icon: Kanban },
  { slug: 'epics', label: 'Epics', icon: Layers },
  { slug: 'team', label: 'Team', icon: Users },
  { slug: 'chat', label: 'Chat', icon: MessageSquare },
  { slug: 'settings', label: 'Settings', icon: Settings },
] as const;

export function ProjectTabs({ projectKey }: { projectKey: string }) {
  return (
    <nav
      aria-label={`Project ${projectKey}`}
      className="no-scrollbar -mb-px flex gap-1 overflow-x-auto border-b border-border"
    >
      {TABS.map(({ slug, label, icon: Icon }) => (
        <NavLink
          key={label}
          to={`/projects/${projectKey}/${slug}`}
          className={({ isActive }) =>
            `relative flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm no-underline transition-colors ${
              isActive
                ? 'border-primary font-medium text-primary'
                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
            }`
          }
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
