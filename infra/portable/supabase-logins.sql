-- Dedicated staging project, schema owner, AFTER migrations and runtime policies.
-- Passwords are intentionally absent. New users stay NOLOGIN until the owner sets each privately
-- with psql \password (interactive, not in SQL files/history), then explicitly enables LOGIN.
\set ON_ERROR_STOP on
BEGIN;
DO $logins$ BEGIN
    IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='progress_api') THEN
        CREATE ROLE progress_api NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
    IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='progress_worker') THEN
        CREATE ROLE progress_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
    IF EXISTS(SELECT FROM pg_roles WHERE rolname IN ('progress_api','progress_worker')
        AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)) THEN
        RAISE EXCEPTION 'Unsafe existing runtime login';
    END IF;
END $logins$;
GRANT proofpath_api_runtime TO progress_api;
GRANT proofpath_worker_runtime TO progress_worker;
COMMIT;
