#!/usr/bin/env bash
set -euo pipefail
# Do not enable shell tracing: runtime credentials must never reach logs.
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
export PROGRESS_RUNTIME_DIR="$HOME/.local/share/progress-staging/runtime"
COMPOSE=(docker compose -f "$ROOT/infra/codespaces/compose.yml")
KEY_OVERRIDE="$HOME/.local/share/progress-staging/key-protection/compose-key-protection.json"
if [[ -f "$KEY_OVERRIDE" ]]; then COMPOSE+=(-f "$KEY_OVERRIDE"); fi
case "${1:-help}" in
  help)
    printf '%s\n' 'Progress staging: configure | build | start | enable-synthetic-processing | seed-accounts | sync-test-a-password | sync-test-b-password | check | stop' \
      'No autoarranque, migraciones ni puertos públicos. Lee docs/Codespaces_Staging.md.' ;;
  configure)
    python3 "$ROOT/infra/codespaces/configure.py" ;;
  build)
    test "${CODESPACES:-}" = true || { echo 'Solo Codespaces.'; exit 1; }
    test -f "$PROGRESS_RUNTIME_DIR/api.env" || { echo 'Ejecuta configure primero.'; exit 1; }
    # Sequential builds reduce peak RAM. The final services fit an 8 GiB host; measure after startup.
    for service in api worker web; do "${COMPOSE[@]}" build --pull "$service"; done ;;
  start|enable-synthetic-processing)
    test "${CODESPACES:-}" = true || { echo 'Solo Codespaces.'; exit 1; }
    test -f "$PROGRESS_RUNTIME_DIR/api.env" || { echo 'Ejecuta configure primero.'; exit 1; }
    if [[ "$1" = enable-synthetic-processing ]]; then export PROGRESS_PROCESSING_ENABLED=true; fi
    "${COMPOSE[@]}" up -d --no-build
    echo 'Worker pausado salvo enable-synthetic-processing. Comprueba readiness y luego los recorridos A/B.' ;;
  seed-accounts|sync-test-a-password|sync-test-b-password)
    test "${CODESPACES:-}" = true || { echo 'Solo Codespaces.'; exit 1; }
    # Hidden input or Codespaces secrets, never command arguments or Compose output.
    if [[ "$1" = sync-test-*-password ]]; then
      python3 "$ROOT/infra/codespaces/seed.py" "$1"
    else
      python3 "$ROOT/infra/codespaces/seed.py"
    fi ;;
  check)
    "${COMPOSE[@]}" ps
    host="${CODESPACE_NAME:?}-8080.app.github.dev"
    curl --fail --silent --show-error -H "Host: $host" http://127.0.0.1:8080/health/ready
    printf '\n'
    docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}'
    df -h "$ROOT" ;;
  stop)
    "${COMPOSE[@]}" stop
    echo 'Contenedores detenidos sin borrar volúmenes ni datos. Detén TAMBIÉN el Codespace en GitHub para parar su cómputo.' ;;
  *) echo 'Comando desconocido. Usa help.'; exit 2 ;;
esac
