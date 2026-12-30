-- ScrumMind model: PM/MEMBER project roles, organizations, invitations, chat,
-- time tracking, checklists, attachments, notifications, problems, feedback.

ALTER TYPE system_role RENAME VALUE 'PROJECT_MANAGER' TO 'PM';
ALTER TYPE system_role RENAME VALUE 'TEAM_MEMBER' TO 'MEMBER';

ALTER TYPE issue_status RENAME VALUE 'TO_DO' TO 'TODO';

ALTER TYPE sprint_status RENAME VALUE 'CLOSED' TO 'COMPLETED';

ALTER TABLE project_members DROP COLUMN role_id;
DROP TABLE project_role_grants;
DROP TABLE roles;

CREATE TYPE project_role AS ENUM ('PM', 'MEMBER');
CREATE TYPE org_role AS ENUM ('OWNER', 'MEMBER');
CREATE TYPE invitation_status AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');
CREATE TYPE removal_reason AS ENUM ('SPRINT_COMPLETED', 'MOVED_TO_OTHER_SPRINT', 'MANUAL');
CREATE TYPE link_kind AS ENUM ('BLOCKS', 'RELATES', 'DUPLICATES');
CREATE TYPE problem_status AS ENUM ('OPEN', 'RESOLVED');
CREATE TYPE feedback_kind AS ENUM ('IDEA', 'PROBLEM', 'THANKS');
CREATE TYPE notification_type AS ENUM (
    'ASSIGNED', 'MENTIONED', 'REVIEW_REQUESTED', 'REVIEW_RETURNED',
    'PROBLEM_ASSIGNED', 'PROBLEM_RESOLVED', 'CHAT_MENTION', 'CHAT_REPLY',
    'FEEDBACK', 'INVITATION'
);

ALTER TABLE project_members ADD COLUMN role project_role NOT NULL DEFAULT 'MEMBER';

UPDATE project_members pm
SET role = 'PM'
FROM projects p
WHERE p.id = pm.project_id AND p.manager_id = pm.user_id;

-- Priority and severity collapse onto one four-value scale.
ALTER TABLE issues ALTER COLUMN priority DROP DEFAULT;
ALTER TABLE bug_details ALTER COLUMN severity DROP DEFAULT;

ALTER TABLE issues ALTER COLUMN priority TYPE text USING priority::text;
ALTER TABLE bug_details ALTER COLUMN severity TYPE text USING severity::text;

UPDATE issues SET priority = 'HIGH' WHERE priority IN ('HIGHEST', 'HIGH');
UPDATE issues SET priority = 'LOW' WHERE priority = 'LOWEST';
UPDATE issues SET priority = 'MEDIUM' WHERE priority IS NULL OR priority = '';

UPDATE bug_details SET severity = 'HIGH' WHERE severity IN ('BLOCKER', 'CRITICAL', 'MAJOR');
UPDATE bug_details SET severity = 'LOW' WHERE severity = 'MINOR';
UPDATE bug_details SET severity = 'MEDIUM' WHERE severity IS NULL OR severity = '';

DROP TYPE priority;
CREATE TYPE priority AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

ALTER TABLE issues
    ALTER COLUMN priority TYPE priority USING priority::priority,
    ALTER COLUMN priority SET DEFAULT 'MEDIUM';
ALTER TABLE bug_details ALTER COLUMN severity TYPE priority USING severity::priority;

DROP TYPE severity;

ALTER TABLE projects ADD COLUMN organization_id BIGINT NULL;
ALTER TABLE projects ADD COLUMN timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Dhaka';
ALTER TABLE projects ADD COLUMN board_config JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE projects ADD COLUMN archived_at TIMESTAMPTZ NULL;
ALTER TABLE projects ALTER COLUMN next_issue_number SET DEFAULT 101;

CREATE TABLE organizations (
    id         BIGSERIAL PRIMARY KEY,
    name       VARCHAR(120) NOT NULL CHECK (length(trim(name)) > 0),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE organization_members (
    organization_id BIGINT      NOT NULL REFERENCES organizations(id),
    user_id         BIGINT      NOT NULL REFERENCES users(id),
    role            org_role    NOT NULL DEFAULT 'MEMBER',
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, user_id)
);

CREATE INDEX organization_members_user ON organization_members (user_id);

INSERT INTO organizations (name) VALUES ('Default organization');

INSERT INTO organization_members (organization_id, user_id, role)
SELECT o.id, u.id, (CASE WHEN u.role = 'ADMIN' THEN 'OWNER' ELSE 'MEMBER' END)::org_role
FROM organizations o
CROSS JOIN users u
ON CONFLICT DO NOTHING;

UPDATE projects SET organization_id = (SELECT id FROM organizations ORDER BY id LIMIT 1);
ALTER TABLE projects ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE projects
    ADD CONSTRAINT projects_organization_fk
    FOREIGN KEY (organization_id) REFERENCES organizations(id);

INSERT INTO organization_members (organization_id, user_id, role)
SELECT DISTINCT p.organization_id, p.manager_id, 'OWNER'::org_role
FROM projects p
ON CONFLICT (organization_id, user_id) DO UPDATE SET role = 'OWNER'::org_role;

CREATE TABLE invitations (
    id              BIGSERIAL PRIMARY KEY,
    organization_id BIGINT            NOT NULL REFERENCES organizations(id),
    project_id      BIGINT            NOT NULL REFERENCES projects(id),
    user_id         BIGINT            NOT NULL REFERENCES users(id),
    invited_by_id   BIGINT            NOT NULL REFERENCES users(id),
    role            project_role      NOT NULL DEFAULT 'MEMBER',
    status          invitation_status NOT NULL DEFAULT 'PENDING',
    needs_approval  BOOLEAN           NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ       NOT NULL DEFAULT now(),
    responded_at    TIMESTAMPTZ       NULL
);

CREATE INDEX invitations_user ON invitations (user_id, status);
CREATE INDEX invitations_project ON invitations (project_id, status);

ALTER TABLE sprints RENAME COLUMN closed_at TO completed_at;
ALTER TABLE sprints ADD COLUMN retro_well TEXT NOT NULL DEFAULT '';
ALTER TABLE sprints ADD COLUMN retro_improve TEXT NOT NULL DEFAULT '';
ALTER TABLE sprints ADD COLUMN epic_id BIGINT NULL REFERENCES epics(id);

ALTER TABLE sprints DROP CONSTRAINT IF EXISTS sprints_end_date_check;
ALTER TABLE sprints DROP CONSTRAINT IF EXISTS sprints_check;

DROP INDEX IF EXISTS one_open_sprint_per_issue;
ALTER TABLE sprint_issues DROP COLUMN is_open;
ALTER TABLE sprint_issues ADD COLUMN removal_reason removal_reason NULL;
ALTER TABLE sprint_issues ADD COLUMN points_at_start INTEGER NULL;

DROP INDEX IF EXISTS issues_rank;
ALTER TABLE issues DROP COLUMN backlog_rank;

ALTER TABLE issues ALTER COLUMN story_points DROP NOT NULL;
ALTER TABLE issues DROP CONSTRAINT IF EXISTS issues_story_points_check;

UPDATE issues SET story_points = NULL
WHERE story_points IS NOT NULL AND story_points NOT IN (1, 2, 3, 5, 8, 13);

ALTER TABLE issues
    ADD CONSTRAINT issues_story_points_check
    CHECK (story_points IS NULL OR story_points IN (1, 2, 3, 5, 8, 13));

ALTER TABLE issues ADD COLUMN key VARCHAR(20);
ALTER TABLE issues ADD COLUMN rank DOUBLE PRECISION NOT NULL DEFAULT 1000000000;
ALTER TABLE issues ADD COLUMN estimate_minutes INTEGER NULL;
ALTER TABLE issues ADD COLUMN timer_started_at TIMESTAMPTZ NULL;
ALTER TABLE issues ADD COLUMN timer_limit_minutes INTEGER NULL;
ALTER TABLE issues ADD COLUMN due_date DATE NULL;
ALTER TABLE issues ADD COLUMN labels TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE issues ADD COLUMN sprint_id BIGINT NULL REFERENCES sprints(id);
ALTER TABLE issues ADD COLUMN parent_id BIGINT NULL REFERENCES issues(id);
ALTER TABLE issues ADD COLUMN reopened_at TIMESTAMPTZ NULL;
ALTER TABLE issues ADD COLUMN review_note TEXT NULL;
ALTER TABLE issues ADD COLUMN side_column VARCHAR(64) NULL;
ALTER TABLE issues ADD COLUMN deleted_at TIMESTAMPTZ NULL;

UPDATE issues i
SET key = p.key || '-' || i.number
FROM projects p
WHERE p.id = i.project_id;

ALTER TABLE issues ALTER COLUMN key SET NOT NULL;
CREATE UNIQUE INDEX issues_key ON issues (key);

DROP TABLE issue_links;

CREATE TABLE issue_links (
    id         BIGSERIAL PRIMARY KEY,
    from_id    BIGINT      NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    to_id      BIGINT      NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    kind       link_kind   NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (from_id, to_id)
);

CREATE INDEX issue_links_to ON issue_links (to_id);

CREATE TABLE checklist_items (
    id         BIGSERIAL PRIMARY KEY,
    issue_id   BIGINT       NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    text       VARCHAR(255) NOT NULL CHECK (length(trim(text)) > 0),
    done       BOOLEAN      NOT NULL DEFAULT false,
    position   INTEGER      NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX checklist_items_issue ON checklist_items (issue_id);

CREATE TABLE attachments (
    id          BIGSERIAL PRIMARY KEY,
    issue_id    BIGINT       NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    uploader_id BIGINT       NOT NULL REFERENCES users(id),
    name        VARCHAR(255) NOT NULL,
    mime_type   VARCHAR(120) NOT NULL DEFAULT 'application/octet-stream',
    size        INTEGER      NOT NULL CHECK (size >= 0),
    data        BYTEA        NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX attachments_issue ON attachments (issue_id);

CREATE TABLE time_logs (
    id         BIGSERIAL PRIMARY KEY,
    issue_id   BIGINT      NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    user_id    BIGINT      NOT NULL REFERENCES users(id),
    minutes    INTEGER     NOT NULL CHECK (minutes > 0),
    spent_on   DATE        NOT NULL,
    note       TEXT        NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX time_logs_issue ON time_logs (issue_id);

ALTER TABLE comments DROP CONSTRAINT IF EXISTS comments_issue_id_fkey;
ALTER TABLE comments
    ADD CONSTRAINT comments_issue_id_fkey
    FOREIGN KEY (issue_id) REFERENCES issues(id) ON DELETE CASCADE;

CREATE TABLE chat_messages (
    id          BIGSERIAL PRIMARY KEY,
    project_id  BIGINT      NOT NULL REFERENCES projects(id),
    author_id   BIGINT      NOT NULL REFERENCES users(id),
    parent_id   BIGINT      NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    body        TEXT        NOT NULL CHECK (length(trim(body)) > 0),
    mention_ids BIGINT[]    NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    edited_at   TIMESTAMPTZ NULL
);

CREATE INDEX chat_messages_project ON chat_messages (project_id, created_at);
CREATE INDEX chat_messages_parent ON chat_messages (parent_id);

CREATE TABLE feedback (
    id         BIGSERIAL PRIMARY KEY,
    project_id BIGINT        NOT NULL REFERENCES projects(id),
    author_id  BIGINT        NOT NULL REFERENCES users(id),
    kind       feedback_kind NOT NULL DEFAULT 'IDEA',
    body       TEXT          NOT NULL CHECK (length(trim(body)) > 0),
    created_at TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX feedback_project ON feedback (project_id, created_at);

CREATE TABLE problems (
    id             BIGSERIAL PRIMARY KEY,
    project_id     BIGINT         NOT NULL REFERENCES projects(id),
    title          VARCHAR(200)   NOT NULL CHECK (length(trim(title)) > 0),
    details        TEXT           NOT NULL DEFAULT '',
    reporter_id    BIGINT         NOT NULL REFERENCES users(id),
    assignee_id    BIGINT         NOT NULL REFERENCES users(id),
    issue_id       BIGINT         NULL REFERENCES issues(id),
    status         problem_status NOT NULL DEFAULT 'OPEN',
    resolution     TEXT           NOT NULL DEFAULT '',
    resolved_at    TIMESTAMPTZ    NULL,
    resolved_by_id BIGINT         NULL REFERENCES users(id),
    created_at     TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX problems_project ON problems (project_id, status);
CREATE INDEX problems_assignee ON problems (assignee_id, status);

CREATE TABLE notifications (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT            NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type       notification_type NOT NULL,
    issue_id   BIGINT            NULL REFERENCES issues(id) ON DELETE CASCADE,
    actor_id   BIGINT            NULL REFERENCES users(id),
    message    TEXT              NOT NULL,
    link       TEXT              NULL,
    project_id BIGINT            NULL REFERENCES projects(id) ON DELETE CASCADE,
    read_at    TIMESTAMPTZ       NULL,
    created_at TIMESTAMPTZ       NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user ON notifications (user_id, read_at, created_at);
CREATE INDEX notifications_user_project ON notifications (user_id, project_id, created_at);

ALTER TABLE activities ADD COLUMN issue_id BIGINT NULL;

-- Comment-scoped history folds into the issue's own timeline.
DELETE FROM activities WHERE entity_type = 'COMMENT';

UPDATE activities SET issue_id = entity_id WHERE entity_type = 'ISSUE';

ALTER TABLE activities
    ADD CONSTRAINT activities_issue_fk
    FOREIGN KEY (issue_id) REFERENCES issues(id) ON DELETE RESTRICT;

CREATE INDEX activities_issue ON activities (issue_id, created_at);
CREATE INDEX activities_project ON activities (project_id, created_at);

ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_entity_type_check;
ALTER TABLE activities
    ADD CONSTRAINT activities_entity_type_check
    CHECK (entity_type IN ('ISSUE', 'SPRINT', 'PROJECT', 'EPIC'));

ALTER TABLE users ADD COLUMN avatar BYTEA NULL;
ALTER TABLE users ADD COLUMN avatar_type VARCHAR(120) NULL;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stacklist_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON
            organizations, organization_members, invitations, checklist_items,
            attachments, time_logs, chat_messages, feedback, problems, notifications
        TO stacklist_app;

        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO stacklist_app;
    END IF;
END
$$;
