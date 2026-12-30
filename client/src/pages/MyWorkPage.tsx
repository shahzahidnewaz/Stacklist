import { Link as RouterLink } from 'react-router-dom';
import { useMyWork } from '../api/hooks';
import type { WorkItem } from '../api/types';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../components/IssueBadges';
import { Card } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';

const SECTIONS: { key: 'overdue' | 'active' | 'todo'; label: string; hint: string }[] = [
  { key: 'overdue', label: 'Overdue', hint: 'Past the due date. Start here.' },
  { key: 'active', label: 'In progress and in review', hint: 'Work you have started.' },
  { key: 'todo', label: 'To do', hint: 'Not started yet.' },
];

function WorkRow({ item }: { item: WorkItem }) {
  return (
    <RouterLink
      to={`/issues/${item.key}`}
      className="flex items-center gap-3 px-3 py-2.5 no-underline transition-colors hover:bg-muted"
    >
      <IssueTypeIcon type={item.type} />
      <span className="w-24 shrink-0 text-xs font-medium text-muted-foreground">{item.key}</span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{item.title}</span>
      <PriorityIcon priority={item.priority} />
      <span className="hidden w-20 shrink-0 truncate text-xs text-muted-foreground sm:inline">
        {item.projectKey}
      </span>
      <span className="hidden w-24 shrink-0 text-xs text-muted-foreground md:inline">
        {item.dueDate ?? '—'}
      </span>
      <span className="w-8 shrink-0 text-right text-xs text-muted-foreground">
        {item.storyPoints ?? '—'}
      </span>
      <StatusLozenge status={item.status} className="shrink-0" />
    </RouterLink>
  );
}

export function MyWorkPage() {
  const work = useMyWork();

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">My work</h1>
        <p className="mt-1 text-sm text-muted-foreground">Everything assigned to you that is not done.</p>
      </div>

      {work.isLoading && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {work.error && <p className="text-sm text-destructive">Could not load your work.</p>}

      {work.data && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {work.data.stats.map((tile) => (
              <div key={tile.label} className="rounded-lg border border-border bg-card p-4">
                <p className="text-sm font-medium text-muted-foreground">{tile.label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{tile.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{tile.hint}</p>
              </div>
            ))}
          </div>

          {SECTIONS.map((section) => {
            const items = work.data![section.key];

            return (
              <section key={section.key} className="mb-6">
                <h2 className="mb-1 text-lg font-semibold">
                  {section.label}{' '}
                  <span className="ml-1 font-normal text-muted-foreground">{items.length}</span>
                </h2>
                <p className="mb-3 text-sm text-muted-foreground">{section.hint}</p>

                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing here.</p>
                ) : (
                  <Card className="divide-y divide-border overflow-hidden">
                    {items.map((item) => (
                      <WorkRow key={item.key} item={item} />
                    ))}
                  </Card>
                )}
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}
