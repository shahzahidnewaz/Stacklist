import { useEffect, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { usePermissionScheme, usePermissionSchemeActions, useProject } from '../api/hooks';
import type { Permission } from '../api/types';
import { ProjectTabs } from '../components/ProjectTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';

export function PermissionsPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const scheme = usePermissionScheme(key);
  const actions = usePermissionSchemeActions(key ?? '');

  const [draft, setDraft] = useState<Record<string, Set<Permission>>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!scheme.data) return;
    const next: Record<string, Set<Permission>> = {};
    for (const role of scheme.data.roles) {
      next[role.key] = new Set(role.permissions);
    }
    setDraft(next);
  }, [scheme.data]);

  if (project.isLoading || scheme.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (project.error || !project.data || !scheme.data) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No project with the key {key}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to projects</RouterLink>
        </Button>
      </main>
    );
  }

  const canManage = project.data.permissions.includes('PERMISSION_MANAGE');
  const data = scheme.data;
  const columns = data.roles;

  function toggle(roleKey: string, permission: Permission) {
    setSaved(false);
    setDraft((current) => {
      const next = { ...current };
      const set = new Set(next[roleKey] ?? []);
      if (set.has(permission)) set.delete(permission);
      else set.add(permission);
      next[roleKey] = set;
      return next;
    });
  }

  function dirtyRole(roleKey: string): boolean {
    const original = data.roles.find((role) => role.key === roleKey)?.permissions ?? [];
    const current = draft[roleKey] ?? new Set<Permission>();
    return original.length !== current.size || original.some((p) => !current.has(p));
  }

  async function handleSave() {
    setError(null);
    setSaved(false);
    const changed = columns.filter((role) => dirtyRole(role.key));
    if (changed.length === 0) return;

    try {
      await actions.save.mutateAsync(
        changed.map((role) => ({
          roleKey: role.key,
          permissions: [...(draft[role.key] ?? [])],
        })),
      );
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not save the permission scheme.',
      );
    }
  }

  async function handleReset() {
    setError(null);
    setSaved(false);
    try {
      await actions.reset.mutateAsync();
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not reset the permission scheme.',
      );
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-2">
        <h1 className="text-2xl font-semibold">
          <span className="mr-2 text-sm text-muted-foreground">{project.data.key}</span>
          Permission scheme
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Tick what each role may do in this project. Changes here override the role defaults and
          apply only to {project.data.name}.
        </p>
      </div>

      <ProjectTabs projectKey={key ?? ''} />

      {error && (
        <Alert variant="destructive" className="mt-4 mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {saved && (
        <Alert className="mt-4 mb-4">
          <AlertDescription>The permission scheme was saved.</AlertDescription>
        </Alert>
      )}

      {!canManage && (
        <Alert className="mt-4 mb-4">
          <AlertDescription>
            Your role does not allow changing the scheme. You can read it here.
          </AlertDescription>
        </Alert>
      )}

      {canManage && (
        <div className="mt-4 mb-4 flex gap-2">
          <Button
            disabled={actions.save.isPending || !columns.some((role) => dirtyRole(role.key))}
            onClick={() => void handleSave()}
          >
            {actions.save.isPending ? 'Saving…' : 'Save scheme'}
          </Button>
          <Button
            variant="outline"
            disabled={actions.reset.isPending || !columns.some((role) => role.customized)}
            onClick={() => void handleReset()}
          >
            Reset to defaults
          </Button>
        </div>
      )}

      <Card className="mt-4 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-56">Permission</TableHead>
              {columns.map((role) => (
                <TableHead key={role.key} className="text-center">
                  <span className="block">{role.name}</span>
                  {role.customized && (
                    <span className="text-xs font-normal text-muted-foreground">overridden</span>
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.groups.map((group) => (
              <FragmentRows
                key={group.label}
                groupLabel={group.label}
                permissions={group.permissions}
                columns={columns}
                draft={draft}
                canManage={canManage}
                onToggle={toggle}
              />
            ))}
          </TableBody>
        </Table>
      </Card>
    </main>
  );
}

function FragmentRows({
  groupLabel,
  permissions,
  columns,
  draft,
  canManage,
  onToggle,
}: {
  groupLabel: string;
  permissions: { key: Permission; label: string }[];
  columns: { key: string; name: string }[];
  draft: Record<string, Set<Permission>>;
  canManage: boolean;
  onToggle: (roleKey: string, permission: Permission) => void;
}) {
  return (
    <>
      <TableRow className="bg-muted/50">
        <TableCell colSpan={columns.length + 1} className="text-xs font-bold tracking-wide uppercase">
          {groupLabel}
        </TableCell>
      </TableRow>
      {permissions.map((permission) => (
        <TableRow key={permission.key}>
          <TableCell>
            <span className="text-sm">{permission.label}</span>
            <span className="block text-xs text-muted-foreground">{permission.key}</span>
          </TableCell>
          {columns.map((role) => (
            <TableCell key={role.key} className="text-center">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                aria-label={`${role.name}: ${permission.label}`}
                checked={draft[role.key]?.has(permission.key) ?? false}
                disabled={!canManage}
                onChange={() => onToggle(role.key, permission.key)}
              />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}
