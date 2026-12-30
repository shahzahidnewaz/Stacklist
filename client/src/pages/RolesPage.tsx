import { useState } from 'react';
import { ApiError } from '../api/client';
import { useRoleActions, useRoleCatalogue } from '../api/hooks';
import type { RoleDefinition } from '../api/types';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import { Textarea } from '../components/ui/textarea';

export function RolesPage() {
  const catalogue = useRoleCatalogue();
  const actions = useRoleActions();

  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<RoleDefinition | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');

  if (catalogue.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (catalogue.error || !catalogue.data) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Alert variant="destructive">
          <AlertDescription>The role catalogue is available to administrators.</AlertDescription>
        </Alert>
      </main>
    );
  }

  const roles = catalogue.data.items;

  async function handleCreate() {
    setError(null);
    if (!name.trim() || !key.trim()) return;
    try {
      await actions.create.mutateAsync({
        key: key.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim(),
      });
      setName('');
      setKey('');
      setDescription('');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not create the role.',
      );
    }
  }

  async function handleSaveEdit() {
    if (!editing) return;
    setError(null);
    try {
      await actions.update.mutateAsync({
        key: editing.key,
        body: { name: editName.trim(), description: editDescription.trim() },
      });
      setEditing(null);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not update the role.',
      );
    }
  }

  async function handleDelete(role: RoleDefinition) {
    setError(null);
    try {
      await actions.remove.mutateAsync(role.key);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not delete the role.',
      );
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Project roles</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          The roles every project can assign. Grant them project by project on a project's
          Permissions tab.
        </p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>New role</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="role-name">Name</Label>
              <Input
                id="role-name"
                maxLength={80}
                placeholder="Reviewers"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:w-52">
              <Label htmlFor="role-key">Key</Label>
              <Input
                id="role-key"
                maxLength={50}
                placeholder="REVIEWER"
                value={key}
                onChange={(e) => setKey(e.target.value.toUpperCase())}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="role-description">Description</Label>
            <Textarea
              id="role-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div>
            <Button
              disabled={actions.create.isPending || !name.trim() || !key.trim()}
              onClick={() => void handleCreate()}
            >
              {actions.create.isPending ? 'Creating…' : 'Create role'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3">
        {roles.map((role) => (
          <Card key={role.key}>
            <CardContent className="flex flex-col gap-3">
              {editing?.key === role.key ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`edit-name-${role.key}`}>Name</Label>
                    <Input
                      id={`edit-name-${role.key}`}
                      maxLength={80}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`edit-description-${role.key}`}>Description</Label>
                    <Textarea
                      id={`edit-description-${role.key}`}
                      rows={2}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button disabled={actions.update.isPending} onClick={() => void handleSaveEdit()}>
                      Save
                    </Button>
                    <Button variant="outline" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold">
                      {role.name}{' '}
                      <span className="text-xs font-normal text-muted-foreground">{role.key}</span>
                    </p>
                    {role.description && (
                      <p className="mt-1 text-sm text-muted-foreground">{role.description}</p>
                    )}
                    <p className="mt-2 text-xs text-muted-foreground">
                      {role.permissions.length} default permission
                      {role.permissions.length === 1 ? '' : 's'} · {role.memberCount} member
                      {role.memberCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditing(role);
                        setEditName(role.name);
                        setEditDescription(role.description);
                      }}
                    >
                      Rename
                    </Button>
                    {!role.isSystem && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={actions.remove.isPending}
                        onClick={() => void handleDelete(role)}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
