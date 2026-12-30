import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';

const SECTIONS = [
  {
    title: 'Organizations and projects',
    body: 'Every project lives inside an organization. Create an organization, then create projects in it. Whoever creates a project becomes its manager.',
  },
  {
    title: 'Members and invitations',
    body: 'Invite people by email from the Team tab. They need an account first. A member can invite, but a project manager must approve the invitation before it can be accepted.',
  },
  {
    title: 'Issues',
    body: 'Issues are Stories, Tasks or Bugs. Every member can create, edit, assign and move any issue. Only a project manager can delete an issue or reorder the backlog.',
  },
  {
    title: 'Workflow',
    body: 'An issue can go from any status to any other. Sending work back from In Review asks for a note, leaves it as a comment and tells the assignee. Moving to In Review tells the project managers.',
  },
  {
    title: 'Sprints',
    body: 'Plan a sprint, add issues, then start it. Starting freezes the committed points. Completing a sprint carries unfinished work into the next sprint, creating one if needed.',
  },
  {
    title: 'Time tracking',
    body: 'Start a timer on an issue to track work. Stopping it writes a time log. A timer stops on its own after its limit, which defaults to two hours. You can also log time by hand.',
  },
  {
    title: 'Team chat',
    body: 'The Chat tab is the project conversation. Mention people with @Name. A message with no mentions goes to the whole team. A message with mentions is private to the people named, and replies go to the author of the thread.',
  },
  {
    title: 'Notifications',
    body: 'The bell shows unread notifications: assignments, mentions, review requests, chat and invitations. Mark them all read from the notifications page.',
  },
];

export function HelpPage() {
  return (
    <main className="mx-auto w-full max-w-3xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">How Stacklist works</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A short guide to the roles, the workflow and the tools.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        {SECTIONS.map((section) => (
          <Card key={section.title}>
            <CardHeader>
              <CardTitle>{section.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed">{section.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
