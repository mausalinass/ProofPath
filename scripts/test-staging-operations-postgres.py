"""Manual integration check in a disposable, network-isolated local database."""
import importlib.util
from pathlib import Path
import subprocess
import time
import uuid

spec = importlib.util.spec_from_file_location('ops', Path(__file__).with_name('staging-operations.py'))
ops = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)
name = 'progress-readonly-probe-' + uuid.uuid4().hex[:10]
try:
    ops.run(['docker', 'run', '-d', '--name', name, '--network', 'none', '--memory', '384m',
             '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:18-alpine'])
    # TCP readiness avoids the temporary socket-only server used during init.
    client = ['docker', 'exec', '-i', '-e', 'PGUSER=postgres', '-e', 'PGHOST=127.0.0.1', name]
    for attempt in range(60):
        try:
            default = ops.run(client + ['psql', '-XAtqc', "SELECT current_setting('transaction_read_only');"]).decode().strip()
            break
        except subprocess.CalledProcessError:
            if attempt == 59:
                raise
            time.sleep(.5)
    assert default == 'off'
    assert ops.read_only_source(client, "SELECT current_setting('transaction_read_only');") == 'on'
    try:
        ops.read_only_source(client, 'CREATE TABLE must_never_exist(id int);')
    except subprocess.CalledProcessError:
        pass
    else:
        raise AssertionError('Write was accepted')
    assert ops.run(client + ['psql', '-XAtqc', "SELECT to_regclass('public.must_never_exist') IS NULL;"]).decode().strip() == 't'
    assert b'--serializable-deferrable' in ops.run(client + ['pg_dump', '--help'])
    print('PASS: writable default overridden; writes rejected; no table created; dump option supported')
finally:
    subprocess.run(['docker', 'rm', '-f', name], capture_output=True)
