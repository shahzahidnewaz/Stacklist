import { useState, type ChangeEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAvatarActions } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || parts[0] === '') return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function ProfilePage() {
  const { user } = useAuth();
  const avatar = useAvatarActions();

  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (!user) {
    return (
      <main className="mx-auto w-full max-w-2xl p-6">
        <p className="text-sm text-muted-foreground">Not signed in.</p>
      </main>
    );
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    setSaved(false);
    try {
      await avatar.upload.mutateAsync(file);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The upload failed.');
    }
    event.target.value = '';
  }

  async function remove() {
    setError(null);
    try {
      await avatar.remove.mutateAsync();
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Could not remove it.');
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your account and picture.</p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {saved && (
        <Alert className="mb-4">
          <AlertDescription>Your picture was updated.</AlertDescription>
        </Alert>
      )}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Picture</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <Avatar className="size-16">
              {user.hasAvatar && <AvatarImage src={`/api/v1/auth/users/${user.id}/avatar`} alt="" />}
              <AvatarFallback className="bg-primary text-lg font-bold text-primary-foreground">
                {initials(user.fullName)}
              </AvatarFallback>
            </Avatar>

            <div className="flex flex-col gap-2">
              <Label htmlFor="avatar-file">Upload a new picture</Label>
              <Input
                id="avatar-file"
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                disabled={avatar.upload.isPending}
                onChange={(e) => void upload(e)}
              />
              {user.hasAvatar && (
                <Button variant="outline" size="sm" onClick={() => void remove()}>
                  Remove picture
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="profile-name">Name</Label>
            <Input id="profile-name" readOnly value={user.fullName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="profile-email">Email</Label>
            <Input id="profile-email" readOnly value={user.email} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="profile-role">Role</Label>
            <Input id="profile-role" readOnly value={user.role} />
          </div>
          <div>
            <Button asChild variant="outline">
              <RouterLink to="/change-password">Change password</RouterLink>
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
