-- Reconcile the database with the Prisma datamodel after the model rewrite.

ALTER TABLE sprints ADD COLUMN created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DROP INDEX IF EXISTS issues_filter;
DROP INDEX IF EXISTS issues_epic;

CREATE INDEX issues_filter ON issues (project_id, deleted_at, sprint_id);
CREATE INDEX issues_assignee ON issues (assignee_id);
CREATE INDEX issues_epic ON issues (epic_id);
CREATE INDEX issues_parent ON issues (parent_id);
CREATE INDEX comments_issue ON comments (issue_id);
CREATE INDEX project_members_user ON project_members (user_id);
CREATE INDEX sprint_issues_issue ON sprint_issues (issue_id);
CREATE INDEX sprints_project ON sprints (project_id);

ALTER TABLE activities RENAME CONSTRAINT activities_issue_fk TO activities_issue_id_fkey;
ALTER TABLE projects RENAME CONSTRAINT projects_organization_fk TO projects_organization_id_fkey;
ALTER INDEX issues_key RENAME TO issues_key_key;
