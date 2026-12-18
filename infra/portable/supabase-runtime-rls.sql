-- Apply after EF migrations, postgres-runtime-security.sql and supabase-lockdown.sql.
-- Supabase may enable RLS automatically on all new tables. Keep it enabled and add
-- policies only for the server roles; their existing SQL grants still limit operations.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $policies$
DECLARE table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        '__EFMigrationsHistory','AspNetUsers','AspNetUserClaims','AspNetUserLogins',
        'AspNetUserRoles','AspNetUserTokens','AspNetRoles','AspNetRoleClaims',
        'DataProtectionKeys','Skills','SkillAliases','MatchingScoringVersions','PrivateFileDeletions'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    END LOOP;
    -- Identity authenticates before a candidate context exists. Only the API server
    -- receives this policy, never anon/authenticated/service_role or the Worker.
    FOREACH table_name IN ARRAY ARRAY[
        'AspNetUsers','AspNetUserClaims','AspNetUserLogins','AspNetUserRoles',
        'AspNetUserTokens','AspNetRoles','AspNetRoleClaims','DataProtectionKeys'
    ] LOOP
        EXECUTE format('DROP POLICY IF EXISTS api_server_only ON public.%I', table_name);
        EXECUTE format('CREATE POLICY api_server_only ON public.%I TO proofpath_api_runtime USING (true) WITH CHECK (true)', table_name);
    END LOOP;
    FOREACH table_name IN ARRAY ARRAY['Skills','SkillAliases'] LOOP
        EXECUTE format('DROP POLICY IF EXISTS runtime_catalog_read ON public.%I', table_name);
        EXECUTE format('CREATE POLICY runtime_catalog_read ON public.%I FOR SELECT TO proofpath_api_runtime,proofpath_worker_runtime USING (true)', table_name);
    END LOOP;
    DROP POLICY IF EXISTS api_scoring_read ON public."MatchingScoringVersions";
    CREATE POLICY api_scoring_read ON public."MatchingScoringVersions" FOR SELECT TO proofpath_api_runtime USING (true);
    DROP POLICY IF EXISTS api_cleanup_enqueue ON public."PrivateFileDeletions";
    CREATE POLICY api_cleanup_enqueue ON public."PrivateFileDeletions" FOR INSERT TO proofpath_api_runtime WITH CHECK (true);
    DROP POLICY IF EXISTS worker_cleanup_process ON public."PrivateFileDeletions";
    CREATE POLICY worker_cleanup_process ON public."PrivateFileDeletions" TO proofpath_worker_runtime USING (true) WITH CHECK (true);
END $policies$;
COMMIT;
