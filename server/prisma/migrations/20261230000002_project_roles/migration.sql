CREATE TABLE roles (
    id          BIGSERIAL PRIMARY KEY,
    key         VARCHAR(50)  NOT NULL UNIQUE,
    name        VARCHAR(80)  NOT NULL,
    description TEXT         NOT NULL DEFAULT '',
    permissions TEXT[]       NOT NULL DEFAULT '{}',
    is_system   BOOLEAN      NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT roles_key_format CHECK (key ~ '^[A-Z][A-Z0-9_]{1,49}$'),
    CONSTRAINT roles_name_not_blank CHECK (length(trim(name)) > 0)
);

CREATE TABLE project_role_grants (
    project_id  BIGINT      NOT NULL REFERENCES projects(id),
    role_id     BIGINT      NOT NULL REFERENCES roles(id),
    permissions TEXT[]      NOT NULL DEFAULT '{}',
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, role_id)
);

CREATE INDEX project_role_grants_role ON project_role_grants (role_id);

INSERT INTO roles (key, name, description, permissions, is_system) VALUES
(
    'ADMINISTRATOR',
    'Administrators',
    'Full control over the project, its members and its permission scheme.',
    ARRAY[
        'PROJECT_BROWSE', 'PROJECT_EDIT', 'MEMBER_MANAGE', 'PERMISSION_MANAGE',
        'ISSUE_CREATE', 'ISSUE_EDIT', 'ISSUE_ASSIGN', 'ISSUE_TRANSITION',
        'ISSUE_VERIFY', 'ISSUE_REOPEN', 'ISSUE_RANK', 'ISSUE_LINK',
        'COMMENT_CREATE', 'EPIC_MANAGE', 'SPRINT_MANAGE', 'REPORT_VIEW', 'DASHBOARD_VIEW'
    ]::text[],
    true
),
(
    'PROJECT_MANAGER',
    'Project Managers',
    'Plans sprints, manages members and reads the reports.',
    ARRAY[
        'PROJECT_BROWSE', 'PROJECT_EDIT', 'MEMBER_MANAGE', 'PERMISSION_MANAGE',
        'ISSUE_CREATE', 'ISSUE_EDIT', 'ISSUE_ASSIGN', 'ISSUE_TRANSITION',
        'ISSUE_VERIFY', 'ISSUE_REOPEN', 'ISSUE_RANK', 'ISSUE_LINK',
        'COMMENT_CREATE', 'EPIC_MANAGE', 'SPRINT_MANAGE', 'REPORT_VIEW', 'DASHBOARD_VIEW'
    ]::text[],
    true
),
(
    'DEVELOPER',
    'Developers',
    'Creates and edits issues and moves work through the workflow.',
    ARRAY[
        'PROJECT_BROWSE', 'ISSUE_CREATE', 'ISSUE_EDIT', 'ISSUE_TRANSITION',
        'ISSUE_LINK', 'COMMENT_CREATE', 'REPORT_VIEW'
    ]::text[],
    true
),
(
    'QA',
    'Quality Assurance',
    'Developers who may also verify work in review or send it back.',
    ARRAY[
        'PROJECT_BROWSE', 'ISSUE_CREATE', 'ISSUE_EDIT', 'ISSUE_TRANSITION',
        'ISSUE_VERIFY', 'ISSUE_LINK', 'COMMENT_CREATE', 'REPORT_VIEW'
    ]::text[],
    true
),
(
    'USER',
    'Users',
    'Browses the project, raises issues and comments on them.',
    ARRAY['PROJECT_BROWSE', 'ISSUE_CREATE', 'COMMENT_CREATE', 'REPORT_VIEW']::text[],
    true
);

ALTER TABLE project_members ADD COLUMN role_id BIGINT NULL REFERENCES roles(id);

UPDATE project_members pm
SET role_id = r.id
FROM roles r
WHERE r.key = CASE WHEN pm.member_function = 'QA' THEN 'QA' ELSE 'DEVELOPER' END;

UPDATE project_members pm
SET role_id = r.id
FROM users u, roles r
WHERE u.id = pm.user_id AND u.role = 'PROJECT_MANAGER' AND r.key = 'PROJECT_MANAGER';

UPDATE project_members pm
SET role_id = r.id
FROM users u, roles r
WHERE u.id = pm.user_id AND u.role = 'ADMIN' AND r.key = 'ADMINISTRATOR';

UPDATE project_members pm
SET role_id = r.id
FROM projects p, roles r
WHERE p.id = pm.project_id AND p.manager_id = pm.user_id AND r.key = 'PROJECT_MANAGER';

ALTER TABLE project_members ALTER COLUMN role_id SET NOT NULL;

ALTER TABLE project_members DROP COLUMN member_function;

DROP TYPE member_function;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stacklist_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON roles TO stacklist_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON project_role_grants TO stacklist_app;
        GRANT USAGE, SELECT ON SEQUENCE roles_id_seq TO stacklist_app;
    END IF;
END
$$;
