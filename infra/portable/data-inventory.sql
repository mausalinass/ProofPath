-- Run in an isolated restoration, never while writing to the source. No personal values are printed.
\set ON_ERROR_STOP on
CREATE OR REPLACE FUNCTION pg_temp.progress_data_inventory() RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE t record; counts jsonb := '{}'::jsonb; n bigint;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',t.tablename) INTO n;
    counts := counts || jsonb_build_object(t.tablename,n);
  END LOOP;
  RETURN jsonb_build_object(
    'format','progress-data-audit-v1','tableCounts',counts,
    'resumeFiles',(SELECT coalesce(jsonb_agg(jsonb_build_object('key',"StorageKey",'bytes',"Length",'sha256',"Sha256") ORDER BY "StorageKey"),'[]'::jsonb) FROM "Resumes"),
    'ownership',jsonb_build_object(
      'profilesWithoutUser',(SELECT count(*) FROM "CandidateProfiles" p LEFT JOIN "AspNetUsers" u ON p."UserId"=u."Id" WHERE u."Id" IS NULL),
      'resumesWithoutProfile',(SELECT count(*) FROM "Resumes" r LEFT JOIN "CandidateProfiles" p ON r."CandidateProfileId"=p."Id" WHERE p."Id" IS NULL),
      'jobsWithoutProfile',(SELECT count(*) FROM "Jobs" j LEFT JOIN "CandidateProfiles" p ON j."CandidateProfileId"=p."Id" WHERE p."Id" IS NULL),
      'matchOwnerMismatch',(SELECT count(*) FROM "MatchResults" m JOIN "Jobs" j ON m."JobId"=j."Id" WHERE m."CandidateProfileId"<>j."CandidateProfileId")
    ),
    'pendingAnalyses',(SELECT count(*) FROM "AnalysisJobs" WHERE "State" IN ('Pending','Processing')),
    'pendingDeletes',(SELECT count(*) FROM "PrivateFileDeletions")
  );
END $$;
SELECT pg_temp.progress_data_inventory();
