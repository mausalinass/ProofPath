"""Private staging-only setup for free test mail and external dead-man alerts."""
import argparse
import getpass
import http.client
import json
import os
from pathlib import Path
import re
import runpy
import time
import urllib.request

OPS = runpy.run_path(str(Path(__file__).with_name('staging-operations.py')), run_name='notification_operations')


def ping_url(value):
    """Return the value only if it is a valid Healthchecks.io ping URL."""
    if not re.fullmatch(r'https://hc-ping\.com/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', value):
        raise ValueError('Use the HTTPS UUID ping URL from Healthchecks.io')
    return value


def send_ping(url, failed=False):
    """Send a success or failure heartbeat and require acknowledgement."""
    # No logs, account data, credentials or request bodies leave Progress.
    url = ping_url(url) + ('/fail' if failed else '')
    request = urllib.request.Request(url, data=b'', method='POST',
                                     headers={'User-Agent': 'Progress-staging-heartbeat/1'})
    with urllib.request.build_opener(OPS['NoRedirect']).open(request, timeout=10) as response:
        if response.status != 200 or response.read(32).strip() != b'OK':
            raise RuntimeError('Heartbeat was not acknowledged')


def private_setting(label):
    """Prompt for a hidden, non-empty, single-line value."""
    value = getpass.getpass(label + ' (oculto): ').strip()
    if not value or any(c in value for c in '\r\n\x00'):
        raise ValueError('Empty or multiline private input')
    return value


def replace_settings(path, values):
    """Atomically replace the given keys in a private env file."""
    # Atomic replacement in the existing private directory; no previous key printed.
    text = path.read_text()
    lines = [line for line in text.splitlines() if line.split('=', 1)[0] not in values]
    lines.extend(key + '=' + value for key, value in values.items())
    temp = path.with_name(path.name + '.notifications-' + OPS['secrets'].token_hex(4))
    OPS['private_write'](temp, ('\n'.join(lines) + '\n').encode())
    temp.replace(path)


def configure_email(ops):
    """Enable staging mail only after a real test send is accepted."""
    key = private_setting('API key de Resend con permiso solo Sending access')
    recipient = private_setting('Correo de TU cuenta verificada de Resend')
    if not key.startswith('re_') or len(key) < 16 or not re.fullmatch(r'[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+', recipient):
        raise ValueError('Invalid private mail configuration')
    if ops.settings.get('Deployment__Platform') != 'Codespaces':
        raise ValueError('Only the reviewed Codespaces staging platform is allowed')
    expected_origin = 'https://' + ops.host
    if ops.settings.get('Frontend__PublicUrl') != expected_origin:
        raise ValueError('Review the staging recovery-link origin before enabling mail')
    # Validate the saved key against a real send before changing the runtime.
    # The provider's response can contain private values; only fixed codes escape.
    validate_mail_delivery(key, recipient)
    replace_settings(ops.runtime / 'api.env', {
        'Email__Enabled': 'true', 'Email__Provider': 'Resend', 'Email__ApiKey': key,
        'Email__SenderAddress': 'Progress staging <onboarding@resend.dev>',
        'Email__StagingRecipient': recipient})
    # Existing identities, passwords, Worker and database settings are untouched.
    ops.compose('up', '-d', '--no-build', '--no-deps', 'api')
    print('MAIL_CONFIGURED; inbox delivery and recovery link verification still pending', flush=True)


def validate_mail_delivery(key, recipient):
    """Require the mail provider to accept a test message, raising only fixed error codes."""
    connection = http.client.HTTPSConnection('api.resend.com', timeout=20)
    try:
        connection.request('POST', '/emails', json.dumps({
            'from': 'Progress staging <onboarding@resend.dev>', 'to': [recipient],
            'subject': 'Progress staging - prueba de configuracion',
            'text': 'Prueba de correo de staging. No contiene claves ni enlaces de acceso.'}),
            {'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json',
             'User-Agent': 'Progress-staging/1.0'})
        response = connection.getresponse()
        status = response.status
        body = response.read(65536)
    finally:
        connection.close()
    if status == 401:
        raise ValueError('RESEND_KEY_REJECTED_401')
    if status == 403:
        raise ValueError('RESEND_SEND_POLICY_REJECTED_403')
    if status != 200:
        raise ValueError('RESEND_SEND_NOT_ACCEPTED')
    try:
        accepted = bool(json.loads(body).get('id'))
    except (ValueError, AttributeError):
        accepted = False
    if not accepted:
        raise ValueError('RESEND_SEND_NOT_ACCEPTED')


def configure_alerts(ops):
    """Save the private heartbeat ping URL."""
    url = ping_url(private_setting('Ping URL del check gratuito Progress staging'))
    target = ops.runtime / 'healthchecks.json'
    temp = target.with_name(target.name + '.' + OPS['secrets'].token_hex(4))
    OPS['private_write'](temp, json.dumps({'pingUrl': url}).encode())
    temp.replace(target)
    print('HEARTBEAT_CONFIGURED; email integration and missed-heartbeat rehearsal still pending', flush=True)


def heartbeat(ops, failures):
    """Report readiness externally and return the consecutive failure count."""
    healthy = ops.ready()
    failures = 0 if healthy else failures + 1
    url = json.loads((ops.runtime / 'healthchecks.json').read_text())['pingUrl']
    delivered = False
    if healthy or failures == 3:
        try:
            send_ping(url, failed=not healthy)
            delivered = True
        except Exception:
            # Provider error text/URL can contain the secret. Never print it.
            pass
    print(json.dumps({'healthy': healthy, 'heartbeatAcknowledged': delivered,
                      'emailReceived': 'not_verified', 'failedChecks': failures}), flush=True)
    return failures


def request_recovery(ops):
    """Request password recovery for a known and an unknown account and compare the responses."""
    if ops.settings.get('Email__Enabled') != 'true' or ops.settings.get('Email__Provider') != 'Resend':
        raise ValueError('Configure staging mail first')
    module = runpy.run_path(str(ops.repo / 'scripts/validate-codespaces-staging.py'), run_name='recovery_request')
    session = module['Session']('A')
    session.token()
    statuses = []
    bodies = []
    for email in ['progress-test-a@example.test', 'progress-no-such-recovery@example.test']:
        status, body, _ = session.request('POST', '/api/v1/auth/forgot-password', {'email': email})
        statuses.append(status)
        bodies.append(body)
    print(json.dumps({'requestAccepted': statuses == [202, 202],
                      'nonEnumerationResponse': bodies[0] == bodies[1],
                      'emailReceived': 'requires_owner_inbox_confirmation',
                      'passwordsChanged': False}), flush=True)


def main():
    """Run the selected notification command."""
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['configure-email', 'configure-alerts', 'heartbeat', 'watch', 'request-recovery'])
    command = parser.parse_args().command
    ops = OPS['Operations']()  # Fixed project, synthetic data and staging guards.
    if command == 'configure-email':
        configure_email(ops)
    elif command == 'configure-alerts':
        configure_alerts(ops)
    elif command == 'request-recovery':
        request_recovery(ops)
    elif command == 'heartbeat':
        heartbeat(ops, 0)
    else:
        import fcntl
        # One sender only, even if the operator launches the watcher twice.
        with (ops.ops / 'external-heartbeat.lock').open('a') as lock:
            os.chmod(lock.name, 0o600)
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            failures = 0
            while True:
                failures = heartbeat(ops, failures)
                time.sleep(60)


if __name__ == '__main__':
    try:
        main()
    except (Exception, KeyboardInterrupt) as error:
        allowed = {'RESEND_KEY_REJECTED_401', 'RESEND_SEND_POLICY_REJECTED_403', 'RESEND_SEND_NOT_ACCEPTED'}
        code = str(error) if type(error) is ValueError and str(error) in allowed else 'CHECK_PRIVATE_CONFIGURATION'
        print('NOTIFICATIONS_STOPPED', type(error).__name__, code, 'No private values printed.', flush=True)
        raise SystemExit(1)
