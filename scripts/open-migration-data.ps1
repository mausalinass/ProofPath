[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Archive,
    [Parameter(Mandatory=$true)][string]$ProtectedKey,
    [Parameter(Mandatory=$true)][string]$NewDirectory
)
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'The protected recovery key requires the original Windows user profile.'}
if(Test-Path -LiteralPath $NewDirectory){throw 'Choose a new private directory. Existing data is never replaced.'}
$previous=$env:PROGRESS_MIGRATION_PASSPHRASE
try {
    $secure=Get-Content -LiteralPath $ProtectedKey -Raw | ConvertTo-SecureString
    $env:PROGRESS_MIGRATION_PASSPHRASE=[Net.NetworkCredential]::new('',$secure).Password
    & node (Join-Path $PSScriptRoot 'migration-data.mjs') unpack $Archive $NewDirectory
    if($LASTEXITCODE -ne 0){throw 'Recovery failed. No imported data was accepted.'}
} finally {$env:PROGRESS_MIGRATION_PASSPHRASE=$previous;$secure=$null}
