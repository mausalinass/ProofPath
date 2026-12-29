"""Install only the private staging gateway's Vercel cookie boundary."""
import os
from pathlib import Path
import shutil
import subprocess

if os.environ.get('CODESPACES') != 'true':
    raise SystemExit('Only the staging Codespace is allowed')
runtime = Path.home() / '.local/share/progress-staging/runtime'
settings = (runtime / 'api.env').read_text()
if 'Deployment__SyntheticDataOnly=true\n' not in settings:
    raise SystemExit('Synthetic staging guard failed')
token = os.environ.get('GITHUB_TOKEN', '')
if len(token) < 32 or any(c in token for c in '\r\n"\\'):
    raise SystemExit('A valid private Codespaces token is required')
target = runtime / 'nginx.conf'
backup = runtime / 'nginx.before-cookie-bridge.conf'
if not backup.exists():
    shutil.copy2(target, backup)
    backup.chmod(0o600)
source = backup.read_text()
maps = ('map $http_x_progress_proxy_key $progress_cookie_header {\n'
        '  default "";\n  "" $http_cookie;\n  "' + token + '" $http_x_progress_cookie;\n}\n'
        'map $http_x_progress_proxy_key $progress_proxy_allowed {\n'
        '  default 0;\n  "" 1;\n  "' + token + '" 1;\n}\n')
source = source.replace('  root /usr/share/nginx/html;',
                        '  if ($progress_proxy_allowed = 0) { return 403; }\n  root /usr/share/nginx/html;')
source = source.replace('    proxy_http_version 1.1;',
                        '    proxy_http_version 1.1;\n    proxy_set_header Cookie $progress_cookie_header;\n'
                        '    proxy_set_header X-Progress-Cookie "";\n    proxy_set_header X-Progress-Proxy-Key "";')
lines = source.splitlines()
first = [line for line in lines if line.strip().startswith('map_hash_bucket_size ')][:1]
rest = [line for line in lines if not line.strip().startswith('map_hash_bucket_size ')]
target.write_text('\n'.join(first) + '\n' + maps + '\n'.join(rest) + '\n')
group = subprocess.check_output(['docker', 'exec', 'progress-codespaces-staging-web-1', 'id', '-g'], text=True).strip()
if not group.isdigit():
    raise SystemExit('Gateway group could not be verified')
subprocess.run(['sudo', 'chgrp', group, str(target)], check=True)
target.chmod(0o640)
print('PRIVATE_STAGING_COOKIE_BRIDGE_PREPARED')
