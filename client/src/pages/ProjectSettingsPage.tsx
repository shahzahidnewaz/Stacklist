import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useProject, useProjectActions } from '../api/hooks';
import { ProjectHeader } from '../components/ProjectHeader';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';

export function ProjectSettingsPage() {
  const { key } = useParams<{ key: string }>();
  const navigate = useNavigate();
  const project = useProject(key);
  const actions = useProjectActions();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [objectives, setObjectives] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!project.data) return;
    setName(project.data.name);
    setDescription(project.data.description);
    setObjectives(project.data.objectives);
    setStartDate(project.data.startDate);
    setEndDate(project.data.endDate);
  }, [project.data]);

  const isPm = project.data?.myRole === 'PM';

  async function save() {
    setError(null);
    setSaved(false);
    try {
      await actions.update.mutateAsync({
        key: key ?? '',
        body: { name: name.trim(), description, objectives, startDate, endDate },
      });
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not save the project.',
      );
    }
  }

  async function archive(value: boolean) {
    setError(null);
    try {
      await actions.update.mutateAsync({ key: key ?? '', body: { isArchived: value } });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not change the project.',
      );
    }
  }

  async function remove() {
    setError(null);
    try {
      await actions.remove.mutateAsync(key ?? '');
      navigate('/projects');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not delete the project.',
      );
    }
  }

  return (
    <ProjectHeader projectKey={key} title="Settings">
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!isPm && (
        <Alert className="mb-4">
          <AlertDescription>Only a project manager can change these settings.</AlertDescription>
        </Alert>
      )}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-name">Name</Label>
            <Input
              id="settings-name"
              maxLength={120}
              disabled={!isPm}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-description">Description</Label>
            <Textarea
              id="settings-description"
              rows={3}
              disabled={!isPm}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-objectives">Objectives</Label>
            <Textarea
              id="settings-objectives"
              rows={2}
              disabled={!isPm}
              value={objectives}
              onChange={(e) => setObjectives(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="flex flex-col gap-1.5 sm:w-44">
              <Label htmlFor="settings-start">Start date</Label>
              <Input
                id="settings-start"
                type="date"
                disabled={!isPm}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:w-44">
              <Label htmlFor="settings-end">End date</Label>
              <Input
                id="settings-end"
                type="date"
                disabled={!isPm}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          {saved && <p className="text-sm text-muted-foreground">Settings saved.</p>}

          {isPm && (
            <div>
              <Button disabled={actions.update.isPending} onClick={() => void save()}>
                {actions.update.isPending ? 'Saving…' : 'Save settings'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {isPm && (
        <Card>
          <CardHeader>
            <CardTitle>Danger zone</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              disabled={actions.update.isPending}
              onClick={() => void archive(!project.data?.isArchived)}
            >
              {project.data?.isArchived ? 'Unarchive project' : 'Archive project'}
            </Button>
            <Button variant="destructive" disabled={actions.remove.isPending} onClick={() => void remove()}>
              Delete project
            </Button>
          </CardContent>
        </Card>
      )}
    </ProjectHeader>
  );
}
