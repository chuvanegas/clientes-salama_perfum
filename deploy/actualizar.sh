#!/usr/bin/env bash
# Actualiza "Clientes · Perfumería Salma" sin hacer preguntas: baja la última versión de main,
# reconstruye solo el contenedor de la app y comprueba que responde.
# Lo usa la actualización automática desde GitHub; también se puede correr a mano:
#   bash /opt/clientes-salama/deploy/actualizar.sh
# No toca otros contenedores, ni nginx, ni los certificados, ni la configuración (.env).
set -euo pipefail

DIR="${CLIENTES_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
PROYECTO="clientes-salama"
INTENTOS="${INTENTOS_SALUD:-30}"

# Una actualización a la vez.
exec 9>"${CANDADO:-/tmp/clientes-salama-actualizar.lock}"
flock -w 900 9 || { echo "ERROR: otra actualización sigue en curso." >&2; exit 1; }

cd "$DIR"
echo "==> Bajando la última versión"
git pull --ff-only origin main

echo "==> Reconstruyendo la app (solo el proyecto $PROYECTO)"
compose=(docker compose -p "$PROYECTO" -f "$DIR/deploy/docker-compose.yml" --env-file "$DIR/deploy/.env")
if [ "$(docker inspect -f '{{.State.Running}}' clientes-salama-caddy 2>/dev/null || true)" = "true" ]; then
  "${compose[@]}" --profile caddy up -d --build
else
  "${compose[@]}" up -d --build app
fi

# shellcheck disable=SC1091
APP_PORT="$(. "$DIR/deploy/.env"; echo "${APP_PORT:-3210}")"
for _ in $(seq 1 "$INTENTOS"); do
  if curl -fsS "http://127.0.0.1:$APP_PORT/api/salud" >/dev/null 2>&1; then
    echo "==> Listo: la app responde (versión $(git rev-parse --short HEAD))"
    exit 0
  fi
  sleep 2
done
echo "ERROR: la app no respondió. Revisa: docker logs clientes-salama-app" >&2
exit 1
