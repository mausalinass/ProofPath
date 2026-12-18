import importlib.util
import json
from pathlib import Path
import secrets
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('ops', Path(__file__).with_name('staging-operations.py'))
ops = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)


class OperationsTests(unittest.TestCase):
    def test_failure_diagnostics_never_echo_private_values_or_provider_output(self):
        for error in [ValueError('synthetic-private-password'), RuntimeError('provider response with synthetic secret')]:
            diagnostic = ops.safe_failure(error)
            self.assertEqual(diagnostic['code'], 'UNCLASSIFIED')
            self.assertNotIn('synthetic', json.dumps(diagnostic))
        self.assertEqual(ops.safe_failure(ValueError('Invalid private input'))['code'], 'PRIVATE_INPUT_EMPTY_OR_MULTILINE')
        self.assertEqual(ops.safe_failure(ValueError('Unexpected schema'))['code'], 'SCHEMA_REVIEW_REQUIRED')

    def test_incidents_are_debounced_and_recovery_is_emitted_once(self):
        state = {}
        events = []
        for now, healthy in enumerate([True, False, False, False, False, True, True]):
            state, event = ops.transition(state, healthy, now)
            events.append(event)
        self.assertEqual(events, [None, None, None, 'unhealthy', None, 'recovered', None])
        self.assertFalse(state['incident'])
        self.assertEqual(state['failures'], 0)

    def test_archive_authentication_and_full_file_restoration(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / 'source'
            source.mkdir()
            (source / 'objects').mkdir()
            obj = source / 'objects' / ('a' * 32)
            obj.write_bytes(b'synthetic private resume')
            inventory = {'files': {'objects/' + obj.name: ops.digest(obj)}}
            (source / 'inventory.json').write_text(json.dumps(inventory))
            raw = root / 'source.tar'
            with tarfile.open(raw, 'w') as bundle:
                for file in source.rglob('*'):
                    if file.is_file():
                        bundle.add(file, arcname=str(file.relative_to(source)).replace('\\', '/'))
            key = root / 'key'
            key.write_bytes(secrets.token_bytes(32))
            archive = root / 'encrypted'
            ops.crypt('seal', raw, archive, key)
            self.assertNotIn(b'synthetic private resume', archive.read_bytes())
            restored = root / 'restored'
            self.assertEqual(ops.extract_verified(archive, restored, key), inventory)
            self.assertEqual((restored / 'objects' / obj.name).read_bytes(), obj.read_bytes())
            wrong = root / 'wrong'
            wrong.write_bytes(secrets.token_bytes(32))
            with self.assertRaises(Exception):
                ops.extract_verified(archive, root / 'wrong-target', wrong)
            self.assertFalse((root / 'wrong-target').exists())
            modified = root / 'tampered'
            data = bytearray(archive.read_bytes())
            data[-20] ^= 1
            modified.write_bytes(data)
            with self.assertRaises(Exception):
                ops.extract_verified(modified, root / 'tampered-target', key)
            self.assertFalse((root / 'tampered-target').exists())
            with self.assertRaises(ValueError):
                ops.extract_verified(archive, restored, key)

    def test_alert_state_does_not_include_secrets(self):
        state, _ = ops.transition({}, False, 123)
        self.assertEqual(set(state), {'checkedAt', 'failures'})


if __name__ == '__main__':
    unittest.main()
