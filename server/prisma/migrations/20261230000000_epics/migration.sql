CREATE TABLE epics (
    id          BIGSERIAL PRIMARY KEY,
    project_id  BIGINT       NOT NULL REFERENCES projects(id),
    number      INTEGER      NOT NULL,
    name        VARCHAR(120) NOT NULL CHECK (length(trim(name)) > 0),
    description TEXT         NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (project_id, number)
);

CREATE INDEX epics_project ON epics (project_id, number);

ALTER TABLE issues
    ADD COLUMN epic_id BIGINT NULL REFERENCES epics(id);

CREATE INDEX issues_epic ON issues (epic_id) WHERE epic_id IS NOT NULL;

ALTER TABLE projects
    ADD COLUMN next_epic_number INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
    ALTER TABLE activities DROP CONSTRAINT activities_entity_type_check;
EXCEPTION
    WHEN undefined_object THEN NULL;
END
$$;

ALTER TABLE activities
    ADD CONSTRAINT activities_entity_type_check
    CHECK (entity_type IN ('ISSUE','SPRINT','PROJECT','COMMENT','EPIC'));

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stacklist_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON epics TO stacklist_app;
    END IF;
END
$$;
