[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
if(-not $IsWindows) {throw 'This rehearsal uses CurrentUser DPAPI on Windows.'}
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$ctx=Get-Content (Join-Path ([IO.Path]::GetTempPath()) 'progress-real-context.json') -Raw | ConvertFrom-Json
$source=[string]$ctx.container
if($source -notmatch '^progress-real-[a-f0-9]{10}$') {throw 'Only the known disposable local synthetic source is permitted.'}
$id=[guid]::NewGuid().ToString('N').Substring(0,12)
$target="progress-migration-audit-$id"
$privateRoot=Join-Path $env:LOCALAPPDATA "Progress\Migration\$id"
$data=Join-Path $privateRoot 'source'
$restored=Join-Path $privateRoot 'verified-copy'
$archive=Join-Path $privateRoot 'local-synthetic.progressbundle'
$keyFile=Join-Path $privateRoot 'recovery-key.current-user.dpapi'
$dumpInSource="/tmp/progress-export-$id.dump"
$storage=[IO.Path]::GetFullPath([string]$ctx.storage)
if(-not (Test-Path -LiteralPath $storage) -or $privateRoot.StartsWith($repo,[StringComparison]::OrdinalIgnoreCase)) {throw 'Invalid private storage location.'}
# Throws the given message if the last native command failed.
function Check-Exit([string]$message) {if($LASTEXITCODE -ne 0){throw $message}}
$settings=@{}
foreach($piece in ([string]$ctx.connection).Split(';')) {if($piece.Contains('=')){$k,$v=$piece.Split('=',2);$settings[$k.Trim()]=$v}}
if($settings['Host'] -ne '127.0.0.1' -or $settings['Port'] -ne [string]$ctx.port) {throw 'Only the recorded loopback database is permitted.'}
$user=$settings['Username'];$database=$settings['Database']
if($user -notmatch '^[a-z0-9_]+$' -or $database -notmatch '^[a-z0-9_]+$') {throw 'Unexpected local database identity.'}
New-Item -ItemType Directory -Path (Join-Path $data 'objects\resumes') | Out-Null
$originalPass=$env:PROGRESS_MIGRATION_PASSPHRASE
$created=$false;$dumpCreated=$false
try {
    $foreign=(& docker exec $source psql -Atq -v ON_ERROR_STOP=1 -U $user -d $database -c 'SELECT count(*) FROM "AspNetUsers" WHERE "Email" NOT LIKE ''%@example.test'';').Trim()
    Check-Exit 'Could not establish synthetic source provenance.'
    if($foreign -ne '0'){throw 'Source contains accounts outside the synthetic test namespace; export stopped.'}
    & docker exec $source pg_dump -U $user -d $database --format=custom --no-owner --no-privileges --schema=public "--file=$dumpInSource"
    Check-Exit 'Read-only database export failed.';$dumpCreated=$true
    & docker cp "${source}:$dumpInSource" (Join-Path $data 'database.dump') *> $null
    Check-Exit 'Could not copy the synthetic export.'
    & docker run --detach --name $target --network none --label progress.disposable=migration-audit -e POSTGRES_USER=progress_audit -e POSTGRES_DB=progress_audit -e POSTGRES_PASSWORD=synthetic-local-audit-only postgres:18-alpine *> $null
    Check-Exit 'Could not create the isolated audit database.';$created=$true
    for($i=0;$i -lt 30;$i++){& docker exec $target pg_isready -U progress_audit -d progress_audit *> $null;if($LASTEXITCODE -eq 0){break};Start-Sleep -Seconds 1}
    Check-Exit 'Audit database did not become ready.'
    & docker exec $target psql -q -v ON_ERROR_STOP=1 -U progress_audit -d progress_audit -c 'CREATE ROLE proofpath_api_runtime NOLOGIN; CREATE ROLE proofpath_worker_runtime NOLOGIN;' *> $null
    Check-Exit 'Could not prepare policy identities in the disposable restore.'
    & docker cp (Join-Path $data 'database.dump') "${target}:/tmp/database.dump" *> $null
    Check-Exit 'Could not transfer the dump to the audit container.'
    $toc=& docker exec $target pg_restore --list /tmp/database.dump
    Check-Exit 'Could not read the dump table of contents.'
    # Supabase and fresh PostgreSQL already contain public. Skip ONLY its CREATE SCHEMA record.
    $listFile=Join-Path $privateRoot 'restore.list'
    $toc | Where-Object {$_ -notmatch '^\d+; \d+ \d+ SCHEMA - public '} | Set-Content $listFile
    & docker cp $listFile "${target}:/tmp/restore.list" *> $null
    Check-Exit 'Could not prepare the non-destructive restore list.'
    & docker exec $target pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --use-list=/tmp/restore.list -U progress_audit -d progress_audit /tmp/database.dump *> (Join-Path $privateRoot 'restore-diagnostic.txt')
    Check-Exit 'Restore failed; the source was not modified.'
    & docker cp (Join-Path $repo 'infra\portable\data-inventory.sql') "${target}:/tmp/audit.sql" *> $null
    Check-Exit 'Could not transfer the read-only audit.'
    $inventory=& docker exec $target psql -Atq -v ON_ERROR_STOP=1 -U progress_audit -d progress_audit -f /tmp/audit.sql
    Check-Exit 'Restored database audit failed.'
    $counts=($inventory -join "`n") | ConvertFrom-Json
    [IO.File]::WriteAllText((Join-Path $data 'data-counts.json'),($counts|ConvertTo-Json -Depth 20))
    foreach($file in $counts.resumeFiles) {
        if($file.key -notmatch '^[a-f0-9]{32}$'){throw 'Invalid private object key.'}
        $from=Join-Path $storage $file.key
        if(-not(Test-Path -LiteralPath $from)){throw 'A database-referenced file is missing. No complete archive will be declared.'}
        Copy-Item -LiteralPath $from -Destination (Join-Path $data "objects\resumes\$($file.key)")
    }
    $pass=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $secure=ConvertTo-SecureString $pass -AsPlainText -Force
    [IO.File]::WriteAllText($keyFile,($secure|ConvertFrom-SecureString))
    $env:PROGRESS_MIGRATION_PASSPHRASE=$pass
    $packed=& node (Join-Path $PSScriptRoot 'migration-data.mjs') pack $data $archive local-synthetic
    Check-Exit 'Encryption or file integrity validation failed.'
    $verified=& node (Join-Path $PSScriptRoot 'migration-data.mjs') unpack $archive $restored
    Check-Exit 'Encrypted archive could not be recovered.'
    # Recovery proof: restore the DECRYPTED database dump to a second new database in the isolated container.
    & docker exec $target createdb -U progress_audit progress_recovered
    Check-Exit 'Could not create a second isolated recovery target.'
    & docker cp (Join-Path $restored 'database.dump') "${target}:/tmp/recovered.dump" *> $null
    Check-Exit 'Could not transfer the verified dump.'
    & docker exec $target pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --use-list=/tmp/restore.list -U progress_audit -d progress_recovered /tmp/recovered.dump *> (Join-Path $privateRoot 'recovery-diagnostic.txt')
    Check-Exit 'Decrypted database restore failed.'
    $recovered=& docker exec $target psql -Atq -v ON_ERROR_STOP=1 -U progress_audit -d progress_recovered -f /tmp/audit.sql
    Check-Exit 'Recovered database audit failed.'
    if((($recovered -join "`n")|ConvertFrom-Json|ConvertTo-Json -Depth 20 -Compress) -ne ($counts|ConvertTo-Json -Depth 20 -Compress)) {throw 'Source-snapshot and recovered database audits differ.'}
    $report=[ordered]@{date=[DateTime]::UtcNow.ToString('o');origin='local-synthetic';awsRecovered=$false;encryptedArchive=$archive;keyFile=$keyFile;archiveSha256=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash;tableCounts=$counts.tableCounts;objects=@($counts.resumeFiles).Count;ownership=$counts.ownership;pendingAnalyses=$counts.pendingAnalyses;pendingDeletes=$counts.pendingDeletes;databaseRestored=$true;filesVerified=$true;remoteImported=$false}
    $report|ConvertTo-Json -Depth 20 | Set-Content (Join-Path $privateRoot 'result.json')
    Write-Output "Synthetic data rehearsal complete. Private report: $(Join-Path $privateRoot 'result.json')"
    Write-Output 'AWS was not accessed. Source rows/files were not changed. No hosted database or paid service was created.'
} finally {
    $env:PROGRESS_MIGRATION_PASSPHRASE=$originalPass;$pass=$null
    if($created -and $target -match '^progress-migration-audit-[a-f0-9]{12}$'){& docker rm --force $target *> $null}
    if($dumpCreated -and $dumpInSource -match '^/tmp/progress-export-[a-f0-9]{12}\.dump$'){& docker exec $source rm -- $dumpInSource *> $null}
    # Keep the private source copy, verified copy, encrypted archive and DPAPI key for review/recovery.
}
