[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$repositoryRoot=Split-Path -Parent $PSScriptRoot
$projectFile=Join-Path $repositoryRoot 'tools/Progress.StagingDbProbe/Progress.StagingDbProbe.csproj'
$probeDll=Join-Path $repositoryRoot 'tools/Progress.StagingDbProbe/bin/Debug/net10.0/Progress.StagingDbProbe.dll'
$privateDirectory=Join-Path $env:LOCALAPPDATA 'Progress/StagingAccess'
$certificateFile=Join-Path $privateDirectory 'prod-ca-2021.crt'
if(-not (Test-Path -LiteralPath $certificateFile)) {throw 'Falta el certificado oficial revisado de Supabase.'}
if((Get-FileHash -LiteralPath $certificateFile).Hash -ne '700723581420DD1AC98FD7E9AC529F0EF210EADCAF87FC868A3AD7D114C2F3B7') {throw 'El certificado cambió: revisar antes de introducir contraseñas.'}
Write-Host 'Comprobación de solo lectura: Supabase progress-staging. No guarda contraseñas ni modifica datos.'
# Compile before asking for credentials; no secret is present during build/restore.
dotnet build $projectFile --nologo --verbosity quiet
if($LASTEXITCODE -ne 0){throw 'No se pudo preparar la comprobación. No se solicitaron contraseñas.'}
$roleSecrets=@{}
$process=$null
try {
    foreach($roleName in @('progress_api','progress_worker')) {
        $hiddenSecret=Read-Host "Contraseña existente de $roleName (entrada oculta)" -AsSecureString
        try {
            $privateCredential=[pscredential]::new($roleName,$hiddenSecret)
            $roleSecrets[$roleName]=$privateCredential.GetNetworkCredential().Password
        } finally { $hiddenSecret.Dispose(); $privateCredential=$null }
    }
    $startInfo=[System.Diagnostics.ProcessStartInfo]::new('dotnet')
    $startInfo.ArgumentList.Add($probeDll)
    $startInfo.ArgumentList.Add($certificateFile)
    $startInfo.UseShellExecute=$false
    $startInfo.CreateNoWindow=$true
    $startInfo.RedirectStandardInput=$true
    $startInfo.RedirectStandardOutput=$true
    $startInfo.RedirectStandardError=$true
    $process=[System.Diagnostics.Process]::Start($startInfo)
    $process.StandardInput.WriteLine(($roleSecrets | ConvertTo-Json -Compress))
    $process.StandardInput.Close()
    $roleSecrets.Clear()
    $outputTask=$process.StandardOutput.ReadToEndAsync()
    $errorTask=$process.StandardError.ReadToEndAsync()
    if(-not $process.WaitForExit(120000)) {$process.Kill($true); throw 'La comprobación excedió el tiempo permitido.'}
    $resultText=$outputTask.GetAwaiter().GetResult()
    $null=$errorTask.GetAwaiter().GetResult()
    $result=$resultText | ConvertFrom-Json
    # Only the known sanitized report is persisted; raw stderr/input are discarded.
    if($result.project -ne 'mwpnhippwihxdkggdlko' -or $result.environment -ne 'staging') {throw 'Informe inesperado: no se guardó.'}
    $reportPath=Join-Path $privateDirectory 'backend-verification.json'
    $result | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $reportPath -Encoding utf8
    if($result.result -eq 'passed') {Write-Host 'Conexión autenticada y permisos: APROBADOS.'}
    else {Write-Host ('Comprobación pendiente/fallida en: '+$result.failedStage+' ('+$result.errorType+').')}
    Write-Host ('Informe sin contraseñas: '+$reportPath)
} finally {
    $roleSecrets.Clear()
    if($process){$process.Dispose()}
}
