"""Private, staging-only runtime configuration. Never prints secret values."""
import getpass
import hashlib
import os
from pathlib import Path
import re
import sys
import urllib.request

PROJECT = "mwpnhippwihxdkggdlko"
CA_URL = "https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt"
CA_HASH = "700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7"


def public_origin():
    """Return the Codespace public HTTPS origin, refusing any environment outside a GitHub Codespace."""
    name = os.environ.get("CODESPACE_NAME", "")
    domain = os.environ.get("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", "app.github.dev")
    if os.environ.get("CODESPACES") != "true" or not re.fullmatch(r"[a-z0-9-]+", name) or domain != "app.github.dev":
        raise ValueError("Ejecuta configure dentro de un GitHub Codespace, nunca en producción.")
    return f"https://{name}-8080.{domain}"


def secret(name):
    """Return a required private value from the environment or hidden input, rejecting missing or placeholder values."""
    value = os.environ.get(name, "")
    if not value and sys.stdin.isatty():
        value = getpass.getpass(f"{name} (entrada oculta): ")
    if not value or value == "REPLACE" or "\x00" in value:
        raise ValueError(f"Falta {name}. Configúralo en Codespaces Secrets o en la entrada privada.")
    return value


def connection(role, password):
    """Build the TLS-verified pooler connection string for a database role."""
    # Npgsql quoted value: quotes escaped by doubling, never concatenate raw passwords.
    escaped = password.replace('"', '""')
    return (f'Host=aws-0-us-west-2.pooler.supabase.com;Port=5432;Database=postgres;'
            f'Username={role}.{PROJECT};Password="{escaped}";SSL Mode=VerifyFull;'
            'Root Certificate=/run/progress/supabase-ca.crt;Maximum Pool Size=5;Timeout=15')


def write_env(path, settings):
    """Write settings as an owner-only Compose env file with newlines escaped."""
    # Compose format:raw keeps passwords containing $, #, quotes and backslashes unchanged.
    # GitHubAppProvider explicitly converts literal \n in a PEM back into newlines.
    text = "".join(key + "=" + str(value).replace("\r\n", "\n").replace("\n", "\\n") + "\n"
                   for key, value in settings.items())
    path.write_text(text, encoding="utf-8")
    path.chmod(0o600)


def configure():
    """Provision the private staging runtime files without overwriting a protected key-ring setup."""
    origin = public_origin()
    folder = Path.home() / ".local/share/progress-staging/runtime"
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    folder.chmod(0o700)
    # Never overwrite an active encrypted key-ring or enabled mail configuration
    # through initial provisioning. Deliberate updates use private atomic setters.
    if (folder / 'api.env').exists() and 'DataProtection__RequireEncryptedKeyRing=true' in (folder / 'api.env').read_text():
        raise ValueError("El staging ya tiene llavero protegido. Conserva la configuración privada y usa el procedimiento de actualización.")
    api_password = secret("PROGRESS_DB_API_PASSWORD")
    worker_password = secret("PROGRESS_DB_WORKER_PASSWORD")
    if any(c in api_password + worker_password for c in "\r\n"):
        raise ValueError("Esta configuración requiere contraseñas de base de datos sin saltos de línea.")
    if api_password == worker_password:
        raise ValueError("Usa las contraseñas distintas de API y Worker ya configuradas en Supabase.")
    common = {
        "Deployment__Platform": "Codespaces", "Deployment__EnvironmentName": "staging",
        "Deployment__SyntheticDataOnly": "true", "ASPNETCORE_ENVIRONMENT": "Staging",
        "DOTNET_ENVIRONMENT": "Staging", "Frontend__Origins__0": origin,
        "Frontend__PublicUrl": origin, "Storage__Provider": "Supabase",
        "Storage__SupabaseUrl": f"https://{PROJECT}.supabase.co",
        "Storage__Bucket": "progress-staging-resumes",
        "Storage__SupabaseServiceKey": secret("PROGRESS_SUPABASE_SECRET_KEY"),
        "Storage__FileSecurityReviewed": "true", "FileSecurity__Provider": "ClamAV",
        "FileSecurity__ClamAvHost": "clamav", "FileSecurity__ClamAvPort": "3310",
        "OpenAI__ApiKey": secret("PROGRESS_OPENAI_API_KEY"),
        "OpenAI__Model": os.environ.get("PROGRESS_OPENAI_MODEL", "gpt-6-luna"),
        "OpenAI__ReasoningEffort": "medium", "OpenAI__PrivacyReviewed": "true",
        "OpenAI__RealDataProcessingApproved": "false", "Auth__RegistrationEnabled": "false",
        "Auth__RequireConfirmedEmail": "false", "Auth__RequirePrivacyConsent": "true",
        "Privacy__CurrentVersion": "2026-10-30", "Email__Enabled": "false",
        "Observability__OtlpEnabled": "false", "Analysis__ProcessingEnabled": "false",
        "GitHub__AppId": secret("PROGRESS_GITHUB_APP_ID"),
        "GitHub__AppSlug": secret("PROGRESS_GITHUB_APP_SLUG"),
        "GitHub__PrivateKeyPem": secret("PROGRESS_GITHUB_PRIVATE_KEY_PEM").replace("\\n", "\n"),
        "Logging__LogLevel__Default": "Warning", "Logging__LogLevel__Microsoft": "Warning",
    }
    storage_key = common["Storage__SupabaseServiceKey"]
    if not storage_key.startswith("sb_secret_") and storage_key.count(".") != 2:
        raise ValueError("Supabase requiere una clave secreta del servidor, nunca publishable/anon.")
    api = dict(common, ConnectionStrings__DefaultConnection=connection("progress_api", api_password))
    api.update({"GitHub__ClientId": secret("PROGRESS_GITHUB_CLIENT_ID"),
                "GitHub__ClientSecret": secret("PROGRESS_GITHUB_CLIENT_SECRET"),
                "GitHub__CallbackUrl": origin + "/api/v1/github/callback",
                "Frontend__GitHubReturnUrl": origin + "/onboarding/github?github=connected"})
    worker = dict(common, ConnectionStrings__DefaultConnection=connection("progress_worker", worker_password))
    request = urllib.request.Request(CA_URL)
    with urllib.request.urlopen(request, timeout=30) as response:
        certificate = response.read(32768)
    if hashlib.sha256(certificate).hexdigest() != CA_HASH:
        raise ValueError("El certificado de Supabase no coincide; revisa antes de continuar.")
    ca = folder / "supabase-ca.crt"
    ca.write_bytes(certificate)
    ca.chmod(0o644)  # public CA, readable by unprivileged containers
    template = Path(__file__).with_name("nginx.conf.template").read_text(encoding="utf-8")
    (folder / "nginx.conf").write_text(template.replace("__PROGRESS_HOST__", origin[8:]), encoding="utf-8")
    (folder / "nginx.conf").chmod(0o644)
    write_env(folder / "api.env", api)
    write_env(folder / "worker.env", worker)
    print("Configuración privada guardada fuera de Git. Worker pausado. No se ha conectado ni modificado Supabase.")
    print(f"Web privada: {origin}")
    print(f"OAuth callback de la App de STAGING: {origin}/api/v1/github/callback")
    print("La entrada privada autoriza únicamente documentos y cuentas sintéticos; no datos reales.")


if __name__ == "__main__":
    try:
        configure()
    except (ValueError, OSError) as error:
        # Do not emit raw networking errors or configuration values.
        print(str(error) if isinstance(error, ValueError) else "No se pudo preparar la configuración privada.", file=sys.stderr)
        sys.exit(1)
