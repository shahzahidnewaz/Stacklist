import {
  Bug,
  LayoutDashboard,
  ListOrdered,
  Moon,
  SquareKanban,
  Sun,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useColorMode } from '../components/ThemeModeProvider';
import { Button } from '../components/ui/button';

const FEATURES = [
  {
    icon: SquareKanban,
    title: 'Scrum board',
    body: 'Four columns, drag and drop between them, and a keyboard path for every transition. Optimistic locking stops two people moving the same card silently.',
  },
  {
    icon: TrendingUp,
    title: 'Sprint reporting',
    body: 'A burndown rebuilt from the activity history, not from current status, so past days stay accurate. Committed, completed and scope added after start.',
  },
  {
    icon: Bug,
    title: 'Bugs with detail',
    body: 'Environment, steps to reproduce, expected and actual results, severity. Linked to the story it blocks so you can see what a fix unblocks.',
  },
  {
    icon: ListOrdered,
    title: 'Backlog you can rank',
    body: 'Drag an issue above or below another, or use the arrow buttons from the keyboard. Fractional ranks keep ordering stable without renumbering the whole list.',
  },
  {
    icon: Users,
    title: 'Roles that mean something',
    body: 'Only a QA member can send an issue back from In Review or verify it as Done. Reopening a finished issue needs a manager.',
  },
  {
    icon: LayoutDashboard,
    title: 'Dashboards',
    body: 'Issues by project, type, priority and status, bug severity, active sprint progress and workload per member. Filterable.',
  },
];

const STEPS = [
  { number: '1', title: 'Create an account', body: 'Sign up with your email and a password. No invite needed.' },
  { number: '2', title: 'Ask to join a project', body: 'A project manager adds you to their project from the Members page.' },
  { number: '3', title: 'Plan a sprint', body: 'Rank the backlog, pull issues into a sprint, then start it.' },
  { number: '4', title: 'Ship and report', body: 'Move work across the board and read the burndown when the sprint closes.' },
];

export function LandingPage() {
  const { user } = useAuth();
  const { mode, toggle } = useColorMode();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const rise = (delay: number) => ({
    opacity: ready ? 1 : 0,
    transform: ready ? 'translateY(0)' : 'translateY(18px)',
    transition: `opacity 0.55s ease-out ${delay}ms, transform 0.55s ease-out ${delay}ms`,
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/72 backdrop-blur-md backdrop-saturate-180">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <RouterLink to="/" className="text-lg font-bold text-foreground no-underline">
            Stacklist
          </RouterLink>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={mode === 'dark' ? 'Switch to light' : 'Switch to dark'}
            >
              {mode === 'dark' ? <Sun /> : <Moon />}
            </Button>

            {user ? (
              <Button asChild>
                <RouterLink to="/projects">Open the app</RouterLink>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline">
                  <RouterLink to="/login">Sign in</RouterLink>
                </Button>
                <Button asChild>
                  <RouterLink to="/register">Get started</RouterLink>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-border bg-linear-to-b from-[var(--hero-from)] to-background py-20 md:py-28">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-28 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full opacity-35 blur-3xl"
          style={{ background: 'radial-gradient(circle, var(--primary) 0%, transparent 70%)' }}
        />

        <div className="relative mx-auto max-w-3xl px-6 text-center">
          <h1 className="text-4xl leading-tight font-bold tracking-tight md:text-5xl" style={rise(0)}>
            Plan sprints, track issues, ship on time
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground" style={rise(120)}>
            A focused agile tracker for small teams. Backlog ranking, a drag-and-drop board, bug
            tracking and sprint reports, without the enterprise overhead.
          </p>

          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row" style={rise(240)}>
            {user ? (
              <Button asChild size="lg">
                <RouterLink to="/projects">Open the app</RouterLink>
              </Button>
            ) : (
              <>
                <Button asChild size="lg" className="px-8">
                  <RouterLink to="/register">Create a free account</RouterLink>
                </Button>
                <Button asChild size="lg" variant="outline" className="px-8">
                  <RouterLink to="/login">Sign in</RouterLink>
                </Button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16 md:py-24">
        <div className="mb-12 text-center" style={rise(0)}>
          <h2 className="text-2xl font-semibold md:text-3xl">What you get</h2>
          <p className="mt-2 text-muted-foreground">
            Everything a sprint needs, nothing that gets in the way.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="h-full rounded-lg border border-border bg-card p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                style={rise(index * 70)}
              >
                <Icon className="mb-3 size-8 text-primary" aria-hidden />
                <h3 className="mb-2 text-base font-semibold">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-t border-border bg-card py-16 md:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mb-12 text-center" style={rise(0)}>
            <h2 className="text-2xl font-semibold md:text-3xl">How it works</h2>
            <p className="mt-2 text-muted-foreground">From sign-up to your first sprint report.</p>
          </div>

          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <div key={step.number} style={rise(index * 80)}>
                <div className="mb-4 flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                  {step.number}
                </div>
                <h3 className="mb-2 text-base font-semibold">{step.title}</h3>
                <p className="text-sm text-muted-foreground">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-16 text-center md:py-24">
        <div style={rise(0)}>
          <h2 className="text-2xl font-semibold md:text-3xl">Ready to try it?</h2>
          <p className="mt-3 text-muted-foreground">
            Create an account in seconds. You will be added as a team member and can ask a project
            manager to add you to their project.
          </p>
          <div className="mt-6">
            {user ? (
              <Button asChild size="lg">
                <RouterLink to="/projects">Open the app</RouterLink>
              </Button>
            ) : (
              <Button asChild size="lg" className="px-8">
                <RouterLink to="/register">Create a free account</RouterLink>
              </Button>
            )}
          </div>
        </div>
      </section>

      <footer className="border-t border-border bg-card/72 py-8 backdrop-blur-md backdrop-saturate-180">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-6 sm:flex-row">
          <span className="font-bold text-foreground">Stacklist</span>
          <span className="text-xs text-muted-foreground">Agile project and issue management</span>
        </div>
      </footer>
    </div>
  );
}
