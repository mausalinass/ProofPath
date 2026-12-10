"""One-off synthetic staging account provisioner; no existing passwords are reset."""
import os
from pathlib import Path
import subprocess
import tempfile
import sys
from configure import public_origin, secret, write_env


def main():
    public_origin()  # refuse all non-Codespaces environments
    runtime = Path.home() / ".local/share/progress-staging/runtime"
    settings = {"SyntheticAccounts__PrivacyAcknowledged": "true"}
    for label in ("A", "B"):
        settings[f"SyntheticAccounts__{label}__Email"] = f"progress-test-{label.lower()}@example.test"
        settings[f"SyntheticAccounts__{label}__Password"] = secret(f"PROGRESS_TEST_{label}_PASSWORD")
    root = Path(__file__).resolve().parents[2]
    # The extra Compose override carries only a filename. The file is private and removed afterwards.
    with tempfile.TemporaryDirectory(prefix="seed-", dir=runtime) as folder:
        folder = Path(folder)
        write_env(folder / "seed.env", settings)
        (folder / "seed.yml").write_text('services:\n  api:\n    env_file:\n      - path: ' + str(folder / "seed.env") + '\n        format: raw\n', encoding="utf-8")
        command = ["docker", "compose", "--project-directory", str(root), "-f", str(root / "infra/codespaces/compose.yml"),
                   "-f", str(folder / "seed.yml"), "run", "--rm", "--no-deps", "api", "--seed-synthetic-staging"]
        result = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode:
            raise ValueError("No se pudieron crear las cuentas sintéticas; no se imprimieron credenciales. Revisa permisos y política de contraseña.")
    print("Cuentas sintéticas A/B preparadas. Ninguna contraseña existente fue restablecida.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as error:
        print(str(error) if isinstance(error, ValueError) else "Error preparando las cuentas sintéticas.", file=sys.stderr)
        sys.exit(1)
