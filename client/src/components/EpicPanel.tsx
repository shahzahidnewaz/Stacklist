import { ChevronRight } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { EpicChip } from './EpicChip';
import { StatusLozenge } from './IssueBadges';
import type { IssueStatus } from '../api/types';

export interface EpicPanelItem {
  number: number;
  name: string;
  issueCount: number;
  doneCount: number;
  tasks: { key: string; title: string; status: IssueStatus }[];
}

export function EpicPanel({
  projectKey,
  epics,
  selected,
  onSelect,
  onCreate,
  canCreate,
}: {
  projectKey: string;
  epics: EpicPanelItem[];
  selected: number | 'none' | null;
  onSelect: (value: number | 'none' | null) => void;
  onCreate: (name: string) => Promise<void>;
  canCreate: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [peek, setPeek] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  async function create(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    await onCreate(trimmed);
    setBusy(false);
    setName('');
    setAdding(false);
  }

  return (
    <section aria-label="Epic" className="mt-3 rounded-xl bg-card ring-1 ring-foreground/10">
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((current) => !current)}
        className="flex w-full items-center gap-3 rounded-t-xl bg-muted px-3 py-2.5 text-left"
      >
        <ChevronRight
          aria-hidden
          className={`size-5 shrink-0 text-primary transition-transform ${!collapsed ? 'rotate-90' : ''}`}
        />
        <span className="grow text-sm font-bold tracking-wide uppercase">
          All epic list{' '}
          <span className="text-sm font-normal text-muted-foreground">({epics.length})</span>
        </span>
      </button>

      {!collapsed && (
        <div className="p-3">
          <ul className="flex list-none flex-col gap-1 p-0">
            {epics.map((epic) => {
              const peeking = peek.includes(epic.number);
              const active = selected === epic.number;

              return (
                <li key={epic.number}>
                  <div className="flex items-center">
                    <button
                      type="button"
                      aria-label={`${peeking ? 'Hide' : 'Show'} the tasks of Epic ${epic.number}`}
                      aria-expanded={peeking}
                      onClick={() =>
                        setPeek(
                          peeking
                            ? peek.filter((n) => n !== epic.number)
                            : [...peek, epic.number],
                        )
                      }
                      className="px-1.5 py-1 text-muted-foreground"
                    >
                      <ChevronRight
                        aria-hidden
                        className={`size-4 transition-transform ${peeking ? 'rotate-90' : ''}`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelect(active ? null : epic.number)}
                      className={`flex min-w-0 grow items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold ${
                        active ? 'bg-primary/10 text-primary' : 'hover:bg-muted'
                      }`}
                    >
                      <span className="shrink-0">
                        <EpicChip projectKey={projectKey} number={epic.number} name={epic.name} />
                      </span>
                      <span className="min-w-0 grow truncate">{epic.name}</span>
                      <span className="flex shrink-0 items-center gap-2 text-sm font-normal text-muted-foreground">
                        <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full bg-emerald-500"
                            style={{
                              width: `${
                                epic.issueCount
                                  ? Math.round((epic.doneCount / epic.issueCount) * 100)
                                  : 0
                              }%`,
                            }}
                          />
                        </span>
                        {epic.doneCount}/{epic.issueCount}
                      </span>
                    </button>
                  </div>

                  {peeking && (
                    <ul className="mt-0.5 mb-1 ml-7 flex list-none flex-col gap-0.5 border-l border-border pl-2">
                      {epic.tasks.length === 0 && (
                        <li className="py-1 text-xs text-muted-foreground">No tasks yet.</li>
                      )}
                      {epic.tasks.map((task) => (
                        <li key={task.key}>
                          <RouterLink
                            to={`/issues/${task.key}`}
                            className="flex items-center gap-1.5 py-0.5 text-xs hover:text-primary"
                          >
                            <span className="min-w-0 grow truncate">{task.title}</span>
                            <StatusLozenge status={task.status} />
                          </RouterLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            onClick={() => onSelect(selected === 'none' ? null : 'none')}
            className={`mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold ${
              selected === 'none' ? 'bg-primary/10 text-primary' : 'hover:bg-muted'
            }`}
          >
            <span className="min-w-0 grow truncate">No epic</span>
          </button>

          {canCreate &&
            (adding ? (
              <form onSubmit={create} className="mt-2">
                <input
                  required
                  autoFocus
                  maxLength={120}
                  disabled={busy}
                  aria-label="New epic name"
                  placeholder="What will this Epic be? (it becomes Epic 1, 2 …)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setAdding(false);
                  }}
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="mt-2 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-semibold hover:bg-muted"
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  +
                </span>
                Create epic
              </button>
            ))}
        </div>
      )}
    </section>
  );
}
