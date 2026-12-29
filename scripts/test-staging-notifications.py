import importlib.util
import io
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch, MagicMock

spec = importlib.util.spec_from_file_location('notifications', Path(__file__).with_name('staging-notifications.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
URL = 'https://hc-ping.com/123e4567-e89b-42d3-a456-426614174000'


class NotificationsTests(unittest.TestCase):
    def test_rejected_mail_key_cannot_change_runtime_or_expose_response(self):
        connection = MagicMock()
        response = connection.getresponse.return_value
        response.status = 401
        response.read.return_value = b'{"message":"synthetic private provider response"}'
        with patch.object(module.http.client, 'HTTPSConnection', return_value=connection):
            with self.assertRaisesRegex(ValueError, '^RESEND_KEY_REJECTED_401$'):
                module.validate_mail_delivery('synthetic-key', 'owner@example.test')
        connection.close.assert_called_once()

    def test_mail_configuration_is_not_written_when_send_is_rejected(self):
        ops = SimpleNamespace(settings={'Deployment__Platform':'Codespaces',
            'Frontend__PublicUrl':'https://synthetic-staging.example.test'},host='synthetic-staging.example.test')
        with patch.object(module, 'private_setting', side_effect=['re_synthetic_valid_format', 'owner@example.test']), \
             patch.object(module, 'validate_mail_delivery', side_effect=ValueError('RESEND_KEY_REJECTED_401')), \
             patch.object(module, 'replace_settings') as write:
            with self.assertRaises(ValueError):
                module.configure_email(ops)
            write.assert_not_called()

    def test_heartbeat_rejects_other_destinations_before_any_request(self):
        for value in ['http://hc-ping.com/123e4567-e89b-42d3-a456-426614174000',
                      'https://attacker.example/secret', URL + '?secret=value', URL + '/extra',
                      'https://hc-ping.com@attacker.example/test']:
            with self.assertRaises(ValueError):
                module.ping_url(value)

    def test_failure_signal_is_debounced_and_healthy_ping_recovers(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / 'healthchecks.json').write_text('{"pingUrl":"' + URL + '"}')
            outcomes = iter([True, False, False, False, False, True])
            ops = SimpleNamespace(runtime=folder, ready=lambda: next(outcomes))
            with patch.object(module, 'send_ping') as send, patch('sys.stdout', new_callable=io.StringIO) as out:
                failures = 0
                for _ in range(6):
                    failures = module.heartbeat(ops, failures)
                self.assertEqual(send.call_args_list, [unittest.mock.call(URL, failed=False),
                                                      unittest.mock.call(URL, failed=True),
                                                      unittest.mock.call(URL, failed=False)])
                self.assertNotIn(URL, out.getvalue())

    def test_provider_failures_do_not_print_credentials(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / 'healthchecks.json').write_text('{"pingUrl":"' + URL + '"}')
            ops = SimpleNamespace(runtime=folder, ready=lambda: True)
            with patch.object(module, 'send_ping', side_effect=RuntimeError(URL)), patch('sys.stdout', new_callable=io.StringIO) as out:
                self.assertEqual(module.heartbeat(ops, 0), 0)
                self.assertNotIn(URL, out.getvalue())
                self.assertIn('"heartbeatAcknowledged": false', out.getvalue())

    def test_private_configuration_preserves_other_settings_and_replaces_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'api.env'
            path.write_text('Database=keep-private\nEmail__ApiKey=old\nEmail__Enabled=false\n')
            module.replace_settings(path, {'Email__ApiKey': 'synthetic-test-key', 'Email__Enabled': 'true'})
            self.assertEqual(path.read_text(), 'Database=keep-private\nEmail__ApiKey=synthetic-test-key\nEmail__Enabled=true\n')


if __name__ == '__main__':
    unittest.main()
