"""Synthetic provisioning, plus an explicitly requested fixed A/B password sync."""
import os
from pathlib import Path
import subprocess
import tempfile
import sys
from configure import public_origin, secret, write_env


def main():
    """Seed the synthetic A/B accounts, or sync one test password when explicitly requested."""
    public_origin()  # refuse all non-Codespaces environments
    label = {"sync-test-a-password": "A", "sync-test-b-password": "B"}.get(sys.argv[1] if len(sys.argv) == 2 else "")
    synchronize = label is not None
    if sys.argv[1:] and not synchronize:
        raise ValueError("Operación sintética desconocida.")
    runtime = Path.home() / ".local/share/progress-staging/runtime"
    settings = ({f"SyntheticAccounts__SyncTest{label}PasswordConfirmed": "true"} if synchronize
                else {"SyntheticAccounts__PrivacyAcknowledged": "true"})
    for account in ((label,) if synchronize else ("A", "B")):
        settings[f"SyntheticAccounts__{account}__Email"] = f"progress-test-{account.lower()}@example.test"
        settings[f"SyntheticAccounts__{account}__Password"] = secret(f"PROGRESS_TEST_{account}_PASSWORD")
    if synchronize:
        password = settings[f"SyntheticAccounts__{label}__Password"]
        if not 16 <= len(password) <= 256 or any(c in password for c in "\r\n"):
            raise ValueError(f"El secret de Test {label} requiere entre 16 y 256 caracteres en una sola línea.")
    root = Path(__file__).resolve().parents[2]
    # The extra Compose override carries only a filename. The file is private and removed afterwards.
    with tempfile.TemporaryDirectory(prefix="seed-", dir=runtime) as folder:
        folder = Path(folder)
        write_env(folder / "seed.env", settings)
        (folder / "seed.yml").write_text('services:\n  api:\n    env_file:\n      - path: ' + str(folder / "seed.env") + '\n        format: raw\n', encoding="utf-8")
        command = ["docker", "compose", "-f", str(root / "infra/codespaces/compose.yml"),
                   "-f", str(folder / "seed.yml"), "run", "--rm", "--no-deps", "api",
                   f"--sync-synthetic-test-{label.lower()}-password" if synchronize else "--seed-synthetic-staging"]
        result = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode:
            raise ValueError("La operación sintética no se completó; no se imprimieron credenciales. Revisa permisos y política de contraseña.")
    print(f"Contraseña de Test {label} sincronizada. Datos conservados y la otra cuenta intacta." if synchronize
          else "Cuentas sintéticas A/B preparadas. Ninguna contraseña existente fue restablecida.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as error:
        print(str(error) if isinstance(error, ValueError) else "Error preparando las cuentas sintéticas.", file=sys.stderr)
        sys.exit(1)
