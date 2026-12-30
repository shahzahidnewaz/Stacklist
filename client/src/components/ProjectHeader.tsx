import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useProject } from '../api/hooks';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Skeleton } from '../components/ui/skeleton';
import { ProjectTabs } from './ProjectTabs';

export function ProjectHeader({
  projectKey,
  title,
  actions,
  children,
}: {
  projectKey: string | undefined;
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const project = useProject(projectKey);

  if (project.isLoading) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Skeleton className="mb-3 h-8 w-72" />
        <Skeleton className="mb-6 h-9 w-full max-w-2xl" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (project.error || !project.data) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No project with the key {projectKey}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to organizations</RouterLink>
        </Button>
      </main>
    );
  }

  const initial = project.data.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden
            className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight lg:text-2xl">
              <span className="mr-2 text-sm font-normal text-muted-foreground">{project.data.key}</span>
              {project.data.name}
            </h1>
            {project.data.description && (
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{project.data.description}</p>
            )}
          </div>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>

      <ProjectTabs projectKey={project.data.key} />

      <h2 className="mt-5 mb-3 text-base font-semibold">{title}</h2>

      {children}
    </main>
  );
}
