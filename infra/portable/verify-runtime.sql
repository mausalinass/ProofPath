-- Read-only. Connect once as the API login and again as the Worker login (not the owner).
\set ON_ERROR_STOP on
SELECT current_user, rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
FROM pg_roles WHERE rolname = current_user;
SELECT table_name, privilege_type FROM information_schema.role_table_grants
WHERE grantee = current_user AND table_schema = 'public' ORDER BY table_name, privilege_type;
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'
AND tablename IN ('CandidateProfiles','Resumes','Jobs','Repositories','MatchResults');
-- API connection without authenticated context must see zero candidate rows.
-- Worker must be unable to SELECT AspNetUsers/DataProtectionKeys. Run those negative checks separately.
