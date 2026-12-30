import { CheckCheck, Trash2 } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { useNotificationActions, useNotifications } from '../api/hooks';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';

export function NotificationsPage() {
  const notifications = useNotifications();
  const actions = useNotificationActions();

  const items = notifications.data?.items ?? [];
  const unread = notifications.data?.unread ?? 0;

  return (
    <main className="mx-auto w-full max-w-4xl p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">{unread} unread</p>
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={actions.readAll.isPending || unread === 0}
          onClick={() => void actions.readAll.mutateAsync(undefined)}
        >
          <CheckCheck /> Mark all read
        </Button>
      </div>

      {notifications.isLoading && <Skeleton className="h-48 w-full" />}

      {items.length === 0 && !notifications.isLoading && (
        <p className="text-sm text-muted-foreground">No notifications yet.</p>
      )}

      {items.length > 0 && (
        <Card className="divide-y divide-border overflow-hidden">
          {items.map((item) => (
            <div
              key={item.id}
              className={`flex items-start gap-3 px-4 py-3 ${item.read ? '' : 'bg-muted/50'}`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  {item.actorName && <strong>{item.actorName} </strong>}
                  {item.message}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {new Date(item.createdAt).toLocaleString()}
                  {item.projectKey && ` · ${item.projectKey}`}
                </p>
              </div>

              {item.issueKey && (
                <RouterLink
                  to={`/issues/${item.issueKey}`}
                  className="shrink-0 text-xs font-bold tracking-wide text-primary uppercase hover:underline"
                >
                  {item.issueKey}
                </RouterLink>
              )}

              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Dismiss notification"
                onClick={() => void actions.remove.mutateAsync(item.id)}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </Card>
      )}
    </main>
  );
}
