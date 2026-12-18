"""Security-focused preparation checks. No remote credentials or database access."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("codespaces_configure", ROOT / "infra/codespaces/configure.py")
config = importlib.util.module_from_spec(spec)
spec.loader.exec_module(config)


class CodespacesPreparationTests(unittest.TestCase):
    def test_refuses_local_or_production_invocation(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(ValueError):
                config.public_origin()

    def test_rejects_injected_codespace_host(self):
        for name in ["../production", "safe;command", "evil.example", ""]:
            with patch.dict(os.environ, {"CODESPACES": "true", "CODESPACE_NAME": name}, clear=True):
                with self.assertRaises(ValueError):
                    config.public_origin()

    def test_rejects_other_forwarding_domain(self):
        with patch.dict(os.environ, {"CODESPACES": "true", "CODESPACE_NAME": "synthetic",
                                    "GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN": "evil.example"}, clear=True):
            with self.assertRaises(ValueError):
                config.public_origin()

    def test_connection_quotes_password_without_changing_special_characters(self):
        value = config.connection("progress_api", 'dollar$hash#quote"back\\slash;')
        self.assertIn('Password="dollar$hash#quote""back\\slash;";', value)
        self.assertIn("Username=progress_api.mwpnhippwihxdkggdlko;", value)
        self.assertIn("SSL Mode=VerifyFull;", value)
        self.assertIn("Port=5432;", value)

    def test_raw_env_preserves_password_and_multiline_pem(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "synthetic.env"
            config.write_env(path, {"DB": 'quotes"$#\\literal', "PEM": "line1\nline2"})
            self.assertEqual(path.read_text(), 'DB=quotes"$#\\literal\nPEM=line1\\nline2\n')

    def test_private_configuration_separates_roles_and_never_prints_credentials(self):
        certificate = b"synthetic-public-certificate"
        values = {key: "synthetic-" + key for key in [
            "PROGRESS_DB_API_PASSWORD", "PROGRESS_DB_WORKER_PASSWORD", "PROGRESS_OPENAI_API_KEY",
            "PROGRESS_GITHUB_APP_ID", "PROGRESS_GITHUB_APP_SLUG", "PROGRESS_GITHUB_PRIVATE_KEY_PEM",
            "PROGRESS_GITHUB_CLIENT_ID", "PROGRESS_GITHUB_CLIENT_SECRET"]}
        values.update(CODESPACES="true", CODESPACE_NAME="synthetic", PROGRESS_SUPABASE_SECRET_KEY="sb_secret_synthetic")
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, values, clear=True), \
                patch.object(Path, "home", return_value=Path(folder)), \
                patch.object(config.urllib.request, "urlopen", return_value=io.BytesIO(certificate)), \
                patch.object(config, "CA_HASH", hashlib.sha256(certificate).hexdigest()):
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                config.configure()
            runtime = Path(folder) / ".local/share/progress-staging/runtime"
            api = (runtime / "api.env").read_text()
            worker = (runtime / "worker.env").read_text()
            self.assertIn(values["PROGRESS_DB_API_PASSWORD"], api)
            self.assertNotIn(values["PROGRESS_DB_API_PASSWORD"], worker)
            self.assertNotIn(values["PROGRESS_DB_WORKER_PASSWORD"], api)
            self.assertNotIn("GitHub__ClientSecret", worker)
            self.assertIn("Analysis__ProcessingEnabled=false", worker)
            self.assertIn("Auth__RegistrationEnabled=false", api)
            self.assertIn("OpenAI__RealDataProcessingApproved=false", api)
            for key in values:
                if key.startswith("PROGRESS_"):
                    self.assertNotIn(values[key], output.getvalue())
            self.assertIn("proxy_set_header X-Forwarded-For $remote_addr", (runtime / "nginx.conf").read_text())

    def test_no_automatic_start_or_other_forwarded_ports(self):
        value = json.loads((ROOT / ".devcontainer/devcontainer.json").read_text())
        self.assertEqual(value["forwardPorts"], [8080])
        self.assertEqual(value["portsAttributes"]["8080"]["visibility"], "private")
        self.assertNotIn("postStartCommand", value)
        self.assertTrue(value["postCreateCommand"].endswith(" help"))


if __name__ == "__main__":
    unittest.main()
