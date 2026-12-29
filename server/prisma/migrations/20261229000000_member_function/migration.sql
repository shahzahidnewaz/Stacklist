CREATE TYPE member_function AS ENUM ('DEVELOPER', 'QA');

ALTER TABLE project_members
    ADD COLUMN member_function member_function NOT NULL DEFAULT 'DEVELOPER';
