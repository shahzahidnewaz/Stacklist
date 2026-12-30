import { Reply, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useChat, useChatActions, useProjectMembers } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { ProjectHeader } from '../components/ProjectHeader';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import { Textarea } from '../components/ui/textarea';

export function ChatPage() {
  const { key } = useParams<{ key: string }>();
  const { user } = useAuth();
  const chat = useChat(key);
  const actions = useChatActions(key ?? '');
  const members = useProjectMembers(key);

  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [mentions, setMentions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const markedRef = useRef(false);

  useEffect(() => {
    if (markedRef.current) return;
    markedRef.current = true;
    void actions.markRead.mutateAsync();
  }, [actions]);

  async function send() {
    if (!body.trim()) return;
    setError(null);
    try {
      await actions.post.mutateAsync({
        body: body.trim(),
        mentionIds: mentions,
        ...(replyTo ? { parentId: replyTo } : {}),
      });
      setBody('');
      setMentions([]);
      setReplyTo(null);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'The message could not be sent.',
      );
    }
  }

  function toggleMention(id: string) {
    setMentions((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  const threads = chat.data?.items ?? [];

  return (
    <ProjectHeader projectKey={key} title="Team chat">
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card className="mb-4">
        <CardContent className="flex flex-col gap-3">
          <Label htmlFor="chat-body">
            {replyTo ? 'Reply' : 'Message the team'}
          </Label>
          <Textarea
            id="chat-body"
            rows={3}
            maxLength={4000}
            placeholder="Write a message. Mention someone with @Name."
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />

          <div className="flex flex-wrap gap-1.5">
            {(members.data ?? []).map((member) => (
              <Button
                key={member.id}
                type="button"
                size="xs"
                variant={mentions.includes(member.id) ? 'default' : 'outline'}
                onClick={() => toggleMention(member.id)}
              >
                @{member.fullName}
              </Button>
            ))}
          </div>

          <div className="flex gap-2">
            <Button disabled={actions.post.isPending || !body.trim()} onClick={() => void send()}>
              {actions.post.isPending ? 'Sending…' : replyTo ? 'Reply' : 'Send'}
            </Button>
            {replyTo && (
              <Button variant="outline" onClick={() => setReplyTo(null)}>
                Cancel reply
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {chat.isLoading && <Skeleton className="h-48 w-full" />}

      {threads.length === 0 && !chat.isLoading && (
        <p className="text-sm text-muted-foreground">No messages yet. Start the conversation.</p>
      )}

      <div className="flex flex-col gap-3">
        {threads.map((thread) => (
          <Card key={thread.id}>
            <CardContent className="flex flex-col gap-3">
              <div>
                <div className="mb-1 flex items-baseline gap-2">
                  <strong className="text-sm">{thread.author.name}</strong>
                  <time dateTime={thread.createdAt} className="text-xs text-muted-foreground">
                    {new Date(thread.createdAt).toLocaleString()}
                  </time>
                  {thread.edited && <span className="text-xs text-muted-foreground">(edited)</span>}
                </div>
                <p className="text-sm whitespace-pre-wrap">{thread.body}</p>
              </div>

              {thread.replies.length > 0 && (
                <ul className="flex list-none flex-col gap-2 border-l-2 border-border pl-3">
                  {thread.replies.map((reply) => (
                    <li key={reply.id}>
                      <div className="flex items-baseline gap-2">
                        <strong className="text-xs">{reply.author.name}</strong>
                        <time dateTime={reply.createdAt} className="text-xs text-muted-foreground">
                          {new Date(reply.createdAt).toLocaleString()}
                        </time>
                      </div>
                      <p className="text-sm whitespace-pre-wrap">{reply.body}</p>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex gap-2">
                <Button variant="outline" size="xs" onClick={() => setReplyTo(thread.id)}>
                  <Reply /> Reply
                </Button>
                {thread.author.id === user?.id && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => void actions.remove.mutateAsync(thread.id)}
                  >
                    <Trash2 /> Delete
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </ProjectHeader>
  );
}
