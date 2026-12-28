-- Runs once, on first container boot, as the POSTGRES_USER superuser.
--
-- The application connects as stacklist_app, which owns nothing. That is what makes
-- FR-ACT-02 enforceable: PostgreSQL refuses UPDATE and DELETE on activities for a
-- non-owner, whereas a REVOKE against the table owner is a no-op.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stacklist_app') THEN
        CREATE ROLE stacklist_app LOGIN PASSWORD 'stacklist_app'
            NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO stacklist_app;
