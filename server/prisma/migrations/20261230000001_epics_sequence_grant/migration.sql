DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stacklist_app') THEN
        GRANT USAGE, SELECT ON SEQUENCE epics_id_seq TO stacklist_app;
    END IF;
END
$$;
