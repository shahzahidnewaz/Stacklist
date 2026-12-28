
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stacklist_app') THEN
        CREATE ROLE stacklist_app LOGIN PASSWORD 'stacklist_app'
            NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO stacklist_app;
