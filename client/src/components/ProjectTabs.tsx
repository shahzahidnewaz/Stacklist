import {
  Kanban,
  Layers,
  LayoutDashboard,
  List,
  ShieldCheck,
  Timer,
  Users,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';

const TABS = [
  { slug: 'summary', label: 'Summary', icon: LayoutDashboard },
  { slug: '', label: 'Backlog', icon: List },
  { slug: 'sprints', label: 'Sprints', icon: Timer },
  { slug: 'board', label: 'Board', icon: Kanban },
  { slug: 'epics', label: 'Epics', icon: Layers },
  { slug: 'people', label: 'People', icon: Users },
  { slug: 'permissions', label: 'Permissions', icon: ShieldCheck },
] as const;

export function ProjectTabs({ projectKey }: { projectKey: string }) {
  return (
    <nav
      aria-label={`Project ${projectKey}`}
      className="flex gap-2 overflow-x-auto py-2"
    >
      {TABS.map(({ slug, label, icon: Icon }) => (
        <NavLink
          key={label}
          to={slug ? `/projects/${projectKey}/${slug}` : `/projects/${projectKey}`}
          end
          className={({ isActive }) =>
            `flex shrink-0 items-center gap-2 rounded-lg border-2 px-4 py-2 text-sm font-bold transition-all ${
              isActive
                ? 'border-primary bg-primary text-primary-foreground shadow-md'
                : 'border-border bg-card text-foreground hover:-translate-y-px hover:border-primary hover:shadow-md'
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
