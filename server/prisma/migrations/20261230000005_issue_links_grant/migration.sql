-- The ScrumMind rewrite dropped and recreated issue_links after the grant
-- block had already run, so the runtime role lost access to it.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stacklist_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON issue_links TO stacklist_app;
        GRANT USAGE, SELECT ON SEQUENCE issue_links_id_seq TO stacklist_app;
    END IF;
END
$$;
