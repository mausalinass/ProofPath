-- Dedicated synthetic staging project only. Run AFTER EF migrations and postgres-runtime-security.sql.
-- Do not grant any browser role access to Identity, DataProtection or application tables.
\set ON_ERROR_STOP on
BEGIN;
DO $lockdown$
DECLARE t record; role_name text;
BEGIN
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY(ARRAY[
        '__EFMigrationsHistory','AspNetUsers','AspNetRoles','AspNetUserRoles','AspNetUserClaims','AspNetRoleClaims',
        'AspNetUserLogins','AspNetUserTokens','DataProtectionKeys','CandidateProfiles','AnalysisJobs','BehavioralEvidenceItems',
        'ConnectedAccounts','Credentials','Educations','EvidenceItems','Experiences','GitHubConnectionAttempts',
        'GitHubInstallations','Jobs','JobRequirementExtractions','JobRequirements','JobTrackings','MatchRecommendations',
        'MatchResults','Projects','Repositories','RepositoryAnalyses','RequirementMatchEvidenceRecords','RequirementMatchRecords',
        'RequirementSets','Resumes','ResumeExtractions','Skills','SkillAliases','MatchingScoringVersions','PrivateFileDeletions'
    ]) LOOP
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t.tablename);
        FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
            IF EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', t.tablename, role_name);
            END IF;
        END LOOP;
    END LOOP;
    -- Dedicated project's owner defaults; re-run after every migration to verify existing objects.
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', role_name);
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', role_name);
        END IF;
    END LOOP;
END $lockdown$;
COMMIT;
