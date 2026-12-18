[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$BaseUrl)
$ErrorActionPreference='Stop'
$uri=[uri]$BaseUrl
if($uri.Scheme -ne 'https' -or -not $uri.Host.EndsWith('.vercel.app') -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/') {
    throw 'Supply the exact HTTPS staging Vercel origin without paths or credentials.'
}
$origin=$uri.GetLeftPart([UriPartial]::Authority)
foreach($path in @('/','/login','/jobs','/settings')) {
    $response=Invoke-WebRequest "$origin$path" -MaximumRedirection 0
    if($response.StatusCode -ne 200 -or -not $response.Content.Contains('Progress')) {throw "Frontend check failed: $path"}
    foreach($header in @('Content-Security-Policy','Strict-Transport-Security','X-Content-Type-Options','Permissions-Policy')) {
        if(-not $response.Headers[$header]) {throw "Required frontend header absent: $header"}
    }
}
$ready=Invoke-RestMethod "$origin/health/ready"
if($ready.status -ne 'healthy') {throw 'Staging readiness failed.'}
foreach($path in @('/api/v1/profile','/api/v1/profile/history/matches','/api/v1/resumes/')) {
    $response=Invoke-WebRequest "$origin$path" -SkipHttpErrorCheck -MaximumRedirection 0
    if($response.StatusCode -ne 401) {throw "Anonymous API denial failed: $path"}
    if(($response.Headers['Cache-Control'] -join ';') -notmatch 'no-store') {throw 'Private API caching is unsafe.'}
}
$csrf=Invoke-WebRequest "$origin/api/v1/auth/csrf" -MaximumRedirection 0
$cookies=$csrf.Headers['Set-Cookie'] -join ';'
foreach($required in @('__Host-ProofPath-Csrf','HttpOnly','Secure','SameSite=Lax')) {
    if($cookies -notmatch [regex]::Escape($required)) {throw "CSRF cookie protection missing: $required"}
}
# Do not print response bodies, cookies, token values or credentials.
Write-Output 'Anonymous staging checks passed: SPA routes, readiness, protected API, security headers and CSRF cookie flags.'
Write-Output 'Authenticated A/B, uploads, OAuth, Worker, languages, motion and proxy-spoof checks remain required.'
