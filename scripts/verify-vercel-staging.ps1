[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$origin='https://progress-staging.vercel.app'
$bridgeDir=Join-Path $env:LOCALAPPDATA 'Progress/StagingBridge'
$qaDir=Join-Path $bridgeDir 'qa'
# Reads and decrypts a current-user protected file from the bridge folder.
function Read-Private([string]$name) {
  [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $bridgeDir $name)),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))
}
$credentials=Read-Private 'runtime.dpapi'|ConvertFrom-Json
$bypass=Read-Private 'vercel-bypass.dpapi'
$resourceReport=Get-Content (Join-Path $qaDir 'vercel-acceptance.json') -Raw|ConvertFrom-Json -AsHashtable
$checks=[Collections.Generic.List[object]]::new()
$sessions=@{};$csrf=@{}
# Records and prints one pass or fail result.
function Check([string]$name,[bool]$passed) {$checks.Add(@{name=$name;passed=$passed});Write-Output "$(if($passed){'PASS'}else{'FAIL'}) $name"}
# Sends a staging request in a labeled session and returns status, body, bytes and headers.
function Request([string]$label,[string]$method,[string]$path,$body=$null,[bool]$withCsrf=$true,[string]$file='') {
  $headers=@{'x-vercel-protection-bypass'=$bypass;Origin=$origin}
  if($withCsrf -and $csrf[$label]){$headers['X-CSRF-TOKEN']=$csrf[$label]}
  $args=@{Uri=$origin+$path;Method=$method;Headers=$headers;WebSession=$sessions[$label];SkipHttpErrorCheck=$true;TimeoutSec=60}
  if($file){$args.Form=@{file=Get-Item -LiteralPath $file}}
  elseif($null -ne $body){$args.ContentType='application/json';$args.Body=$body|ConvertTo-Json -Depth 20 -Compress}
  $r=Invoke-WebRequest @args
  $bytes=[IO.MemoryStream]::new();$r.RawContentStream.CopyTo($bytes)
  $data=$null;try{$data=[Text.Encoding]::UTF8.GetString($bytes.ToArray())|ConvertFrom-Json -AsHashtable}catch{}
  @{status=[int]$r.StatusCode;body=$data;bytes=$bytes.ToArray();headers=$r.Headers}
}
try {
 foreach($label in @('A','B')) {
  $sessions[$label]=New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $token=Request $label GET '/api/v1/auth/csrf';$csrf[$label]=$token.body.token
  $pass=if($label -eq 'A'){$credentials.a}else{$credentials.b}
  $r=Request $label POST '/api/v1/auth/login' @{email="progress-test-$($label.ToLower())@example.test";password=$pass}
  Check "$label authenticated login" ($r.status -eq 200)
  if($r.status -ne 200){Write-Output "LOGIN_STATUS $label $($r.status) $($r.body.code)";throw 'Synthetic login failed'}
  $token=Request $label GET '/api/v1/auth/csrf';$csrf[$label]=$token.body.token
 }
 foreach($label in @('A','B')) {
  $other=if($label -eq 'A'){'B'}else{'A'}
  $item=$resourceReport.resources[$label]
  foreach($path in @('/api/v1/profile','/api/v1/github/status','/api/v1/github/repositories','/api/v1/github/evidence','/api/v1/jobs/','/api/v1/resumes/','/api/v1/profile/history/evaluations?limit=100','/api/v1/profile/history/matches?limit=100')){
   $r=Request $label GET $path;Check "$label protected read $path" ($r.status -eq 200)
  }
  foreach($kind in @('pdf','docx')) {
   $record=@($item.resumes|Where-Object kind -eq $kind)|Select-Object -First 1
   if(-not $record){$r=Request $label POST '/api/v1/resumes/' $null $true (Join-Path $qaDir "synthetic-$label.$kind");Check "$label valid $kind upload" ($r.status -eq 202);if($r.status -ne 202){Write-Output "UPLOAD_STATUS $label $kind $($r.status) $($r.body.code)";continue};$record=$r.body;$record.kind=$kind;$item.resumes+=,$record}
   foreach($suffix in @('','/download','/extraction')) {$r=Request $other GET ("/api/v1/resumes/"+$record.id+$suffix);Check "$label $kind foreign denied $suffix" ($r.status -eq 404)}
   $r=Request $label GET ("/api/v1/resumes/"+$record.id+'/download')
   $expected=[IO.File]::ReadAllBytes((Join-Path $qaDir "synthetic-$label.$kind"))
   Check "$label $kind download unchanged" ($r.status -eq 200 -and [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($r.bytes)) -eq [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($expected)))
  }
  $r=Request $other GET ('/api/v1/jobs/'+$item.job);Check "$label foreign job denied" ($r.status -eq 404)
  $analysisIds=@($item.jobAnalysis)+@($item.resumes|ForEach-Object analysisJobId)
  $completed=$true
  foreach($id in $analysisIds) {
   $r=Request $label GET ('/api/v1/analysis-jobs/'+$id);$ok=$r.status -eq 200 -and $r.body.state -in @('Completed','PartiallyCompleted');Check "$label Worker completed" $ok;$completed=$completed -and $ok;Write-Output "ANALYSIS_STATE $label $($r.body.state) $($r.body.errorCode)"
   $r=Request $other GET ('/api/v1/analysis-jobs/'+$id);Check "$label foreign analysis denied" ($r.status -eq 404)
  }
  if($completed) {
   foreach($record in $item.resumes){$path='/api/v1/resumes/'+$record.id;$r=Request $label GET ($path+'/extraction');Check "$label $($record.kind) extraction grounded" ($r.status -eq 200 -and $r.body.machine.source.blocks.Count -gt 0);if(-not $r.body.confirmedAt){$saved=Request $label POST ($path+'/confirm') @{revision=$r.body.revision};Check "$label $($record.kind) confirmed" ($saved.status -eq 204)}}
   $path='/api/v1/jobs/'+$item.job;$r=Request $label GET ($path+'/requirements');Check "$label job requirements extracted" ($r.status -eq 200 -and $r.body.draft.requirements.Count -gt 0)
   if(-not $r.body.confirmedAt){$saved=Request $label POST ($path+'/confirm') @{revision=$r.body.revision};Check "$label job requirements confirmed" ($saved.status -eq 204)}
   if(-not $item.match){$r=Request $label POST ($path+'/matches/');Check "$label match created" ($r.status -eq 201);if($r.status -eq 201){$item.match=$r.body.id}}
   if($item.match){$r=Request $other GET ($path+'/matches/'+$item.match);Check "$label foreign match denied" ($r.status -eq 404)}
  }
 }
 foreach($label in @('A','B')) {
  $other=if($label -eq 'A'){'B'}else{'A'};$own=$resourceReport.resources[$label];$foreign=$resourceReport.resources[$other]
  $r=Request $label GET '/api/v1/profile/history/evaluations?limit=100';$ids=@($r.body.items|ForEach-Object id)
  $ownIds=@($own.jobAnalysis)+@($own.resumes|ForEach-Object analysisJobId);$foreignIds=@($foreign.jobAnalysis)+@($foreign.resumes|ForEach-Object analysisJobId)
  Check "$label evaluation history ownership" (@($ownIds|Where-Object {$_ -notin $ids}).Count -eq 0 -and @($foreignIds|Where-Object {$_ -in $ids}).Count -eq 0)
  $r=Request $label GET '/api/v1/profile/history/matches?limit=100';$ids=@($r.body.items|ForEach-Object id)
  Check "$label match history ownership" ($own.match -and $own.match -in $ids -and $foreign.match -notin $ids)
  $r=Request $label POST '/api/v1/auth/logout';Check "$label logout" ($r.status -in @(200,204));$r=Request $label GET '/api/v1/profile';Check "$label session closed" ($r.status -eq 401)
 }
}catch {Write-Output "QA_ABORTED $($_.Exception.GetType().Name). No credentials or response bodies printed."; $checks.Add(@{name='Run completed';passed=$false})}
finally {
 $resourceReport|ConvertTo-Json -Depth 30|Set-Content (Join-Path $qaDir 'vercel-acceptance.json')
 @{checkedAt=(Get-Date -Format o);checks=$checks}|ConvertTo-Json -Depth 20|Set-Content (Join-Path $qaDir 'vercel-dotnet-acceptance.json')
}
$passed=@($checks|Where-Object passed).Count
Write-Output "SUMMARY $passed / $($checks.Count)"
if($passed -ne $checks.Count){exit 1}
