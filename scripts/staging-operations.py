"""Operator-only controls for the existing synthetic Codespace. No production mode.

Backups stay outside Git. PostgreSQL credentials are read with getpass, never CLI
arguments. The source database is read-only; restores use a network-isolated,
disposable local container. A copy outside this VM is still required for disaster
recovery. No email delivery is claimed without a configured, verified sender.
"""
import argparse
import getpass
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import shutil
import subprocess
import tarfile
import tempfile
import time
import urllib.request
from datetime import datetime, timezone

PROJECT = 'mwpnhippwihxdkggdlko'
PG_HOST = 'aws-0-us-west-2.pooler.supabase.com'
BUCKET = 'progress-staging-resumes'
MAGIC = 'PROGRESS-STAGING-OPS-1'
MAX_BYTES = 256 * 1024 * 1024


def safe_failure(error):
    """Identify our guard without exposing provider errors or private input."""
    guards = {
        'Invalid private input': 'PRIVATE_INPUT_EMPTY_OR_MULTILINE',
        'Certificate differs': 'CERTIFICATE_MISMATCH',
        'Source must be the owner in read-only mode': 'OWNER_READ_ONLY_CHECK_FAILED',
        'Non-synthetic users; no export authorized': 'NON_SYNTHETIC_USERS',
        'Wait for in-flight analysis before maintenance': 'ANALYSIS_IN_PROGRESS',
        'Unexpected schema': 'SCHEMA_REVIEW_REQUIRED',
        'Unexpected policy role': 'POLICY_ROLE_REVIEW_REQUIRED',
        'A database file reference cannot be restored intact': 'FILE_REFERENCE_MISMATCH',
        'Source, restored rows or identity/keyring hashes differ': 'RESTORED_DATA_MISMATCH',
        'Sequence positions or RLS policies differ': 'RESTORED_POLICY_OR_SEQUENCE_MISMATCH',
    }
    code = guards.get(error.args[0], 'UNCLASSIFIED') if type(error) is ValueError and error.args and isinstance(error.args[0], str) else 'UNCLASSIFIED'
    line = None
    trace = error.__traceback__
    while trace:
        if Path(trace.tb_frame.f_code.co_filename).resolve() == Path(__file__).resolve():
            line = trace.tb_lineno
        trace = trace.tb_next
    return {'errorType': type(error).__name__, 'code': code, 'scriptLine': line}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        """Refuse to follow any HTTP redirect."""
        return None


def private_write(path, data):
    """Create a new owner-only file, never overwriting an existing one."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with path.open('xb') as stream:
        os.chmod(path, 0o600)
        stream.write(data)


def run(args, **kwargs):
    """Run a command, raising on failure, and return its standard output."""
    return subprocess.run(args, check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, **kwargs).stdout


def read_only_source(client, sql):
    """Run SQL against the source inside a read-only transaction."""
    # Poolers can ignore startup PGOPTIONS. Enforce protection in the SQL
    # transaction itself; psql stops before COMMIT if any statement fails.
    statement = 'BEGIN READ ONLY; SET LOCAL statement_timeout=120000;\n' + sql + '\nCOMMIT;'
    return run(client + ['psql', '-XAtq', '-v', 'ON_ERROR_STOP=1'],
               input=statement.encode()).decode().strip()


def digest(path):
    """Return the SHA-256 hex digest of a file."""
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def crypt(mode, source, target, key):
    """Seal or open an archive with AES-256-GCM into a new file."""
    source, target, key = map(lambda p: Path(p).resolve(), (source, target, key))
    if target.exists() or source.stat().st_size > MAX_BYTES or key.stat().st_size != 32:
        raise ValueError('Invalid archive destination or size')
    script = r"""
const fs=require('node:fs'),c=require('node:crypto');
const [mode,src,dst,k]=process.argv.slice(1),magic=Buffer.from('PROGRESS-STAGING-OPS-1');
const key=fs.readFileSync(k),input=fs.readFileSync(src);let output;
if(mode==='seal'){
 const nonce=c.randomBytes(12),cipher=c.createCipheriv('aes-256-gcm',key,nonce);cipher.setAAD(magic);
 output=Buffer.concat([magic,nonce,cipher.update(input),cipher.final(),cipher.getAuthTag()]);
}else{
 if(input.length<magic.length+28||!input.subarray(0,magic.length).equals(magic))throw Error('Invalid archive');
 const d=c.createDecipheriv('aes-256-gcm',key,input.subarray(magic.length,magic.length+12));d.setAAD(magic);
 d.setAuthTag(input.subarray(-16));output=Buffer.concat([d.update(input.subarray(magic.length+12,-16)),d.final()]);
}
fs.writeFileSync(dst,output,{flag:'wx',mode:0o600});key.fill(0);
"""
    if shutil.which('node'):
        run(['node', '-e', script, mode, str(source), str(target), str(key)])
    else:
        # Official image already used by the frontend; no network or runtime secrets.
        common = Path(os.path.commonpath([source.parent, target.parent, key.parent]))
        if common == Path('/'):
            raise ValueError('Archive paths must share a private directory')
        args = ['docker', 'run', '--rm', '--network', 'none', '--user', f'{os.getuid()}:{os.getgid()}',
                '-v', str(common) + ':/private', 'node:22-alpine', 'node', '-e', script, mode]
        args += ['/private/' + str(p.relative_to(common)) for p in (source, target, key)]
        run(args)


def extract_verified(archive, target, key):
    """Decrypt and extract an archive into a new folder, verifying every file, and return its inventory."""
    target = Path(target)
    if target.exists():
        raise ValueError('Never overwrite a restoration')
    plaintext = target.parent / (target.name + '.verified.tar')
    crypt('open', archive, plaintext, key)
    try:
        with tarfile.open(plaintext) as bundle:
            for item in bundle.getmembers():
                if not item.isfile() or not re.fullmatch(r'(database\.dump|inventory\.json|objects/[a-f0-9]{32})', item.name):
                    raise ValueError('Unexpected archive member')
            target.mkdir(mode=0o700)
            bundle.extractall(target, filter='data')
        inventory = json.loads((target / 'inventory.json').read_text())
        for name, expected in inventory['files'].items():
            if not re.fullmatch(r'(database\.dump|objects/[a-f0-9]{32})', name) or digest(target / name) != expected:
                raise ValueError('Restored file differs')
        return inventory
    finally:
        plaintext.unlink(missing_ok=True)


def transition(state, healthy, now):
    """Three failures trigger one incident; recovery emits once. No spam loop."""
    state = dict(state)
    state['checkedAt'] = now
    if healthy:
        event = 'recovered' if state.get('incident') else None
        state.update(failures=0, incident=False)
    else:
        state['failures'] = state.get('failures', 0) + 1
        event = 'unhealthy' if state['failures'] >= 3 and not state.get('incident') else None
        if event:
            state['incident'] = True
    return state, event


class Operations:
    def __init__(self):
        """Load staging settings, refusing anything but the reviewed synthetic environment."""
        self.repo = Path(__file__).resolve().parent.parent
        self.root = Path.home() / '.local/share/progress-staging'
        self.runtime = self.root / 'runtime'
        self.settings = dict(line.split('=', 1) for line in (self.runtime / 'api.env').read_text().splitlines() if '=' in line)
        if (os.environ.get('CODESPACES') != 'true' or
                self.settings.get('Deployment__EnvironmentName') != 'staging' or
                self.settings.get('Deployment__SyntheticDataOnly') != 'true' or
                self.settings.get('Storage__SupabaseUrl') != f'https://{PROJECT}.supabase.co' or
                self.settings.get('Storage__Bucket') != BUCKET):
            raise ValueError('Only the reviewed synthetic staging environment is allowed')
        self.ops = self.root / 'ops95'
        self.ops.mkdir(mode=0o700, exist_ok=True)
        self.ops.chmod(0o700)
        self.host = os.environ['CODESPACE_NAME'] + '-8080.app.github.dev'

    def compose(self, *args):
        """Run a Docker Compose command for the staging stack."""
        env = dict(os.environ, PROGRESS_RUNTIME_DIR=str(self.runtime), PROGRESS_PROCESSING_ENABLED='true')
        command = ['docker', 'compose', '-f', str(self.repo / 'infra/codespaces/compose.yml')]
        protected_keys = self.root / 'key-protection/compose-key-protection.json'
        if protected_keys.is_file():
            command += ['-f', str(protected_keys)]
        return run(command + list(args), env=env)

    def ready(self):
        """Report whether the gateway and all staging containers are healthy."""
        try:
            c = http.client.HTTPConnection('127.0.0.1', 8080, timeout=10)
            c.request('GET', '/health/ready', headers={'Host': self.host})
            r = c.getresponse()
            healthy = r.status == 200
            r.read()
            c.close()
            ids = self.compose('ps', '-aq').decode().split()
            containers = json.loads(run(['docker', 'inspect', *ids]))
            return healthy and len(containers) == 4 and all(
                x['State']['Running'] and not x['State'].get('OOMKilled') and
                (x['Config']['Labels']['com.docker.compose.service'] != 'clamav' or
                 x['State'].get('Health', {}).get('Status') == 'healthy') for x in containers)
        except (OSError, subprocess.CalledProcessError):
            return False

    def monitor(self):
        """Check readiness once, journal incident changes and return the health result."""
        path = self.ops / 'monitor-state.json'
        state = json.loads(path.read_text()) if path.exists() else {}
        healthy = self.ready()
        state, event = transition(state, healthy, time.time())
        temp = path.with_suffix('.tmp')
        temp.write_text(json.dumps(state))
        temp.chmod(0o600)
        temp.replace(path)
        if event:
            with (self.ops / 'alerts.jsonl').open('a') as stream:
                os.chmod(self.ops / 'alerts.jsonl', 0o600)
                stream.write(json.dumps({'event': event, 'at': state['checkedAt'], 'emailDelivered': False}) + '\n')
        print(json.dumps({'healthy': healthy, 'event': event, 'externalDelivery': 'not_configured',
                          'scope': 'runs only while Codespace is running'}), flush=True)
        return healthy

    def alert_check(self):
        """Rehearse a web outage and verify detection, recovery and deduplication."""
        if not self.ready():
            raise ValueError('Start from healthy staging')
        web = self.compose('ps', '-q', 'web').decode().strip()
        original_ops = self.ops
        self.ops = self.ops / ('alert-rehearsal-' + secrets.token_hex(6))
        self.ops.mkdir(mode=0o700)
        try:
            self.monitor()
            try:
                run(['docker', 'stop', '-t', '10', web])
                for _ in range(3):
                    if self.monitor():
                        raise ValueError('Fault was not detected')
            finally:
                run(['docker', 'start', web])
            for _ in range(30):
                if self.ready():
                    break
                time.sleep(2)
            if not self.monitor() or not self.monitor():
                raise ValueError('Recovery not detected')
            events = [json.loads(line) for line in (self.ops / 'alerts.jsonl').read_text().splitlines()]
            if [x['event'] for x in events] != ['unhealthy', 'recovered']:
                raise ValueError('Incident/recovery/dedup differs')
            result = {'realWebOutageDetected': True, 'recoveryDetected': True, 'deduplicated': True,
                      'externalEmailDelivered': False, 'databaseOrWorkerStopped': False,
                      'scope': 'local incident journal only; independent external delivery pending'}
            private_write(self.ops / 'result.json', json.dumps(result, indent=2).encode())
            print(json.dumps(result), flush=True)
        finally:
            self.ops = original_ops

    def storage(self, folder):
        """Download the private resume objects into a folder and return their digests."""
        objects = folder / 'objects'
        objects.mkdir(mode=0o700)
        files, offset, total = {}, 0, 0
        base = f'https://{PROJECT}.supabase.co/storage/v1/object/'
        secret = self.settings['Storage__SupabaseServiceKey']
        headers = {'apikey': secret, 'Content-Type': 'application/json'}
        if not secret.startswith('sb_secret_'):
            headers['Authorization'] = 'Bearer ' + secret
        opener = urllib.request.build_opener(NoRedirect)
        with opener.open(urllib.request.Request(f'https://{PROJECT}.supabase.co/storage/v1/bucket/{BUCKET}', headers=headers), timeout=30) as response:
            if json.load(response).get('public') is not False:
                raise ValueError('Bucket must remain private')
        while True:
            req = urllib.request.Request(base + 'list/' + BUCKET,
                json.dumps({'prefix': 'resumes', 'limit': 1000, 'offset': offset, 'sortBy': {'column': 'name', 'order': 'asc'}}).encode(), headers)
            with opener.open(req, timeout=45) as response:
                page = json.load(response)
            if not isinstance(page, list):
                raise ValueError('Invalid storage listing')
            for item in page:
                name = item['name']
                if not re.fullmatch('[a-f0-9]{32}', name) or len(files) >= 10000:
                    raise ValueError('Unexpected object name or quota')
                req = urllib.request.Request(base + BUCKET + '/resumes/' + name, headers=headers)
                with opener.open(req, timeout=45) as response:
                    body = response.read(MAX_BYTES + 1)
                total += len(body)
                if total > MAX_BYTES:
                    raise ValueError('Reviewed backup size exceeded')
                private_write(objects / name, body)
                files['objects/' + name] = hashlib.sha256(body).hexdigest()
            if len(page) < 1000:
                break
            offset += len(page)
        return files

    def seal(self, folder, inventory):
        """Encrypt a backup folder and verify it restores to the same inventory."""
        private_write(folder / 'inventory.json', json.dumps(inventory, sort_keys=True).encode())
        plaintext = folder.parent / (folder.name + '.tar')
        with tarfile.open(plaintext, 'x') as bundle:
            plaintext.chmod(0o600)
            for file in sorted(folder.rglob('*')):
                if file.is_file():
                    bundle.add(file, arcname=str(file.relative_to(folder)), recursive=False)
        key = self.ops / 'keys' / (folder.name + '.key')
        private_write(key, secrets.token_bytes(32))
        archive = folder.parent / (folder.name + '.aesgcm')
        crypt('seal', plaintext, archive, key)
        plaintext.unlink()
        restored = folder.parent / (folder.name + '-verified')
        if extract_verified(archive, restored, key) != inventory:
            raise ValueError('Archive verification failed')
        return archive, key, restored

    def storage_backup(self):
        """Create a verified encrypted backup of stored files only."""
        folder = self.ops / ('storage-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S') + '-' + secrets.token_hex(3))
        folder.mkdir(mode=0o700)
        files = self.storage(folder)
        inventory = {'scope': 'storage-only-not-a-database-backup', 'project': PROJECT, 'files': files}
        archive, key, _ = self.seal(folder, inventory)
        result = {'storageObjects': len(files), 'filesRestoredAndVerified': True,
                  'archiveSha256': digest(archive), 'databaseIncluded': False,
                  'offsiteCopyVerified': False, 'archive': str(archive), 'key': str(key)}
        private_write(self.ops / ('storage-result-' + folder.name + '.json'), json.dumps(result, indent=2).encode())
        shutil.rmtree(folder)
        shutil.rmtree(folder.parent / (folder.name + '-verified'))
        print(json.dumps({k: v for k, v in result.items() if k not in ['archive', 'key']}), flush=True)

    def database_backup(self):
        """Existing owner password; no source SQL write and no cloud restore."""
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S') + '-' + secrets.token_hex(6)
        folder = self.ops / ('full-' + stamp)
        folder.mkdir(mode=0o700)
        credential = self.ops / ('postgres-' + stamp + '.env')
        certificate = self.runtime / 'supabase-ca.crt'
        if digest(certificate) != '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7':
            raise ValueError('Certificate differs')
        password = getpass.getpass('Contraseña EXISTENTE de postgres de progress-staging (oculta): ')
        if not password or any(c in password for c in '\r\n\x00'):
            raise ValueError('Invalid private input')
        private_write(credential, ('PGHOST=' + PG_HOST + '\nPGPORT=5432\nPGDATABASE=postgres\nPGUSER=postgres.' + PROJECT +
            '\nPGPASSWORD=' + password + '\nPGCONNECT_TIMEOUT=15\nPGSSLMODE=verify-full\nPGSSLROOTCERT=/run/supabase-ca.crt\n'
            'PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=120000\n').encode())
        del password
        client = ['docker', 'run', '--rm', '-i', '--env-file', str(credential),
                  '-v', str(certificate) + ':/run/supabase-ca.crt:ro',
                  '-v', str(folder) + ':/private', 'postgres:18-alpine']

        def source(sql):
            """Run read-only SQL against the source database."""
            return read_only_source(client, sql)

        stopped = False
        target = 'progress-restore-' + secrets.token_hex(6)
        target_created = False
        try:
            if source("SELECT current_user='postgres' AND current_setting('transaction_read_only')='on';") != 't':
                raise ValueError('Source must be the owner in read-only mode')
            if source("SELECT count(*) FROM public.\"AspNetUsers\" WHERE \"Email\" NOT LIKE '%@example.test';") != '0':
                raise ValueError('Non-synthetic users; no export authorized')
            if source('SELECT count(*) FROM public."AnalysisJobs" WHERE "State" IN (\'Pending\',\'Processing\');') != '0':
                raise ValueError('Wait for in-flight analysis before maintenance')
            tables = json.loads(source("SELECT json_agg(tablename ORDER BY tablename) FROM pg_tables WHERE schemaname='public';"))
            if not 25 <= len(tables) <= 100 or any(not re.fullmatch('[A-Za-z_][A-Za-z0-9_]*', t) for t in tables):
                raise ValueError('Unexpected schema')
            roles = json.loads(source("SELECT coalesce(json_agg(DISTINCT r.rolname),'[]') FROM pg_policy p CROSS JOIN LATERAL unnest(p.polroles) x(id) JOIN pg_roles r ON r.oid=x.id JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public';"))
            if any(not re.fullmatch('[A-Za-z_][A-Za-z0-9_]*', role) or role.startswith('pg_') for role in roles):
                raise ValueError('Unexpected policy role')
            parts = [f"SELECT '{t}' AS name,count(*) AS n,encode(sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),'' ORDER BY to_jsonb(t)::text COLLATE \"C\"),''),'UTF8')),'hex') AS digest FROM public.\"{t}\" t" for t in tables]
            snapshot_sql = "SET TIME ZONE 'UTC'; SELECT jsonb_object_agg(name,jsonb_build_object('rows',n,'sha256',digest)) FROM (" + ' UNION ALL '.join(parts) + ') audit;'
            # Graceful staging-only maintenance: no writes can race the DB + object copy.
            stopped = True
            self.compose('stop', '-t', '60', 'api', 'worker')
            before = json.loads(source(snapshot_sql))
            sequences_sql = "SELECT coalesce(jsonb_object_agg(sequencename,jsonb_build_object('last',last_value,'increment',increment_by,'min',min_value,'max',max_value)),'{}') FROM pg_sequences WHERE schemaname='public';"
            policies_sql = "SELECT coalesce(json_agg(x ORDER BY tablename,policyname),'[]') FROM (SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='public') x;"
            sequences, policies = json.loads(source(sequences_sql)), json.loads(source(policies_sql))
            references = json.loads(source('SELECT coalesce(json_agg(json_build_object(\'key\',"StorageKey",\'bytes\',"Length",\'sha256\',"Sha256")),\'[]\') FROM public."Resumes";'))
            run(client + ['pg_dump', '--serializable-deferrable', '--format=custom', '--no-owner', '--no-privileges', '--schema=public', '--file=/private/database.dump'])
            # The official PostgreSQL client writes as root; keep files private for this operator.
            run(['sudo', 'chown', f'{os.getuid()}:{os.getgid()}', str(folder / 'database.dump')])
            (folder / 'database.dump').chmod(0o600)
            files = self.storage(folder)
            for ref in references:
                if (not re.fullmatch('[a-f0-9]{32}', ref['key']) or
                        files.get('objects/' + ref['key']) != ref['sha256'].lower() or
                        (folder / 'objects' / ref['key']).stat().st_size != ref['bytes']):
                    raise ValueError('A database file reference cannot be restored intact')
            files['database.dump'] = digest(folder / 'database.dump')
            inventory = {'scope': 'application-public-schema-and-private-resumes', 'project': PROJECT,
                         'tables': before, 'files': files, 'policyRoles': roles}
            archive, key, restored = self.seal(folder, inventory)
            run(['docker', 'run', '-d', '--name', target, '--network', 'none', '--memory', '384m',
                 '--label', 'progress.disposable=ops95-restore', '-e', 'POSTGRES_USER=progress_restore',
                 '-e', 'POSTGRES_DB=progress_restore', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
                 '-v', str(restored) + ':/restore:ro', 'postgres:18-alpine'])
            target_created = True
            for _ in range(30):
                try:
                    run(['docker', 'exec', target, 'pg_isready', '-U', 'progress_restore', '-d', 'progress_restore'])
                    break
                except subprocess.CalledProcessError:
                    time.sleep(1)
            def restored_sql(sql):
                """Run SQL against the disposable restored database."""
                return run(['docker', 'exec', '-i', target, 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1',
                            '-U', 'progress_restore', '-d', 'progress_restore'], input=sql.encode()).decode().strip()
            for role in roles:
                restored_sql(f'CREATE ROLE "{role}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;')
            toc = run(['docker', 'exec', target, 'pg_restore', '--list', '/restore/database.dump']).decode()
            (restored / 'restore.list').write_text('\n'.join(line for line in toc.splitlines() if not re.match(r'^\d+; \d+ \d+ SCHEMA - public ', line)) + '\n')
            run(['docker', 'exec', target, 'pg_restore', '--exit-on-error', '--single-transaction',
                 '--no-owner', '--no-privileges', '--use-list=/restore/restore.list',
                 '-U', 'progress_restore', '-d', 'progress_restore', '/restore/database.dump'])
            if json.loads(restored_sql(snapshot_sql)) != before or json.loads(source(snapshot_sql)) != before:
                raise ValueError('Source, restored rows or identity/keyring hashes differ')
            if (json.loads(restored_sql(sequences_sql)) != sequences or json.loads(source(sequences_sql)) != sequences or
                    json.loads(restored_sql(policies_sql)) != policies or json.loads(source(policies_sql)) != policies):
                raise ValueError('Sequence positions or RLS policies differ')
            result = {'databaseRestored': True, 'fullRowDigestsMatch': True, 'sourceUnchanged': True,
                      'sequenceValuesMatch': True, 'rlsPolicyDefinitionsMatch': True,
                      'tables': len(before), 'rows': sum(x['rows'] for x in before.values()),
                      'referencedFilesVerified': len(references), 'archiveSha256': digest(archive),
                      'offsiteCopyVerified': False, 'supabaseManagedSchemasIncluded': False,
                      'archive': str(archive), 'key': str(key)}
            private_write(self.ops / ('database-result-' + stamp + '.json'), json.dumps(result, indent=2).encode())
            shutil.rmtree(folder)
            shutil.rmtree(restored)
            print(json.dumps({k: v for k, v in result.items() if k not in ['archive', 'key']}), flush=True)
        finally:
            credential.unlink(missing_ok=True)
            try:
                if target_created:
                    run(['docker', 'rm', '-f', target])
            finally:
                if stopped:
                    self.compose('up', '-d', '--no-build', 'api', 'worker', 'web')

    def rollback_check(self):
        """Rehearse a frontend-only rollback and restore the current image."""
        if not self.ready():
            raise ValueError('Staging must be healthy before rollback rehearsal')
        module = runpy.run_path(str(self.repo / 'scripts/validate-codespaces-staging.py'), run_name='ops95_rollback')
        sessions = {label: module['Session'](label) for label in ['A', 'B']}
        for session in sessions.values():
            session.login()

        def fingerprints():
            """Return digests of both synthetic users' API resources."""
            result = {}
            for label, session in sessions.items():
                for path in ['/api/v1/profile', '/api/v1/github/repositories', '/api/v1/github/evidence',
                             '/api/v1/profile/history/evaluations', '/api/v1/profile/history/matches',
                             '/api/v1/resumes/', '/api/v1/jobs/']:
                    status, body, _ = session.request('GET', path)
                    if status != 200:
                        raise ValueError('Baseline resource unavailable')
                    result[label + path] = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
            return result

        before = fingerprints()
        ids = self.compose('ps', '-aq').decode().split()
        containers = json.loads(run(['docker', 'inspect', *ids]))
        original = {item['Config']['Labels']['com.docker.compose.service']: item['Image'] for item in containers}
        expected = '10f95fa2bebe9f7bb7789d4e795befb6c1d300a7860008e8b410b37b3ed330f9'
        asset = '/usr/share/nginx/html/assets/index-BgoIZJen.js'
        candidates = set(run(['docker', 'image', 'ls', '-q', '--filter', 'dangling=true']).decode().split())
        try:
            candidates.add(run(['docker', 'image', 'inspect', 'progress-staging-rollback:12c63a1', '--format', '{{.Id}}']).decode().strip())
        except subprocess.CalledProcessError:
            pass
        baseline = None
        for image in candidates:
            info = json.loads(run(['docker', 'image', 'inspect', image]))[0]
            if info['Config'].get('Cmd') != ['nginx', '-g', 'daemon off;']:
                continue
            try:
                hashed = run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'sha256sum', image, asset]).decode().split()[0]
                if hashed == expected:
                    baseline = info['Id']
                    break
            except subprocess.CalledProcessError:
                continue
        if baseline is None:
            raise ValueError('The previously verified 12c63a1 image is not retained; no substitution made')
        override = self.ops / ('rollback-' + secrets.token_hex(6) + '.json')

        def activate(image):
            """Switch the web service to an image and wait until staging is ready."""
            override.write_text(json.dumps({'services': {'web': {'image': image, 'pull_policy': 'never'}}}))
            override.chmod(0o600)
            self.compose('-f', str(override), 'up', '-d', '--no-build', '--no-deps', 'web')
            for _ in range(30):
                if self.ready():
                    return
                time.sleep(2)
            raise ValueError('Staging readiness did not recover')

        try:
            activate(baseline)
            conn = http.client.HTTPConnection('127.0.0.1', 8080, timeout=20)
            conn.request('GET', '/assets/index-BgoIZJen.js', headers={'Host': self.host})
            response = conn.getresponse()
            if response.status != 200 or hashlib.sha256(response.read()).hexdigest() != expected:
                raise ValueError('Rollback did not serve the verified artifact')
            conn.close()
        finally:
            try:
                activate(original['web'])
            finally:
                override.unlink(missing_ok=True)
        ids = self.compose('ps', '-aq').decode().split()
        current = {x['Config']['Labels']['com.docker.compose.service']: x['Image'] for x in json.loads(run(['docker', 'inspect', *ids]))}
        result = {'priorArtifactVerified': True, 'finalImagesRestored': current == original,
                  'candidateDataUnchanged': before == fingerprints(), 'ready': self.ready(),
                  'databaseRollbackPerformed': False, 'scope': 'frontend-only, compatible backend unchanged'}
        private_write(self.ops / ('rollback-result-' + secrets.token_hex(6) + '.json'), json.dumps(result, indent=2).encode())
        if not all(result[k] for k in ['finalImagesRestored', 'candidateDataUnchanged', 'ready']):
            raise ValueError('Rollback verification differs')
        print(json.dumps(result), flush=True)


def main():
    """Run the selected operator command."""
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['storage-backup', 'database-backup', 'rollback-check', 'alert-check', 'monitor', 'watch'])
    args = parser.parse_args()
    ops = Operations()
    if args.command == 'storage-backup':
        ops.storage_backup()
    elif args.command == 'database-backup':
        ops.database_backup()
    elif args.command == 'rollback-check':
        ops.rollback_check()
    elif args.command == 'alert-check':
        ops.alert_check()
    elif args.command == 'watch':
        while True:
            ops.monitor()
            time.sleep(60)
    else:
        ops.monitor()


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('OPERATION_FAILED', json.dumps(safe_failure(error)), 'No credentials or response bodies printed.', flush=True)
        raise SystemExit(1)
