#!/usr/bin/env bash
# Instalador de "Clientes · Perfumería Salma" para el servidor (VPS).
#
#   Solo revisar (no cambia nada):  bash install.sh --revisar
#   Instalar o actualizar:          bash install.sh
#   Olvidé la clave del admin:      bash install.sh --nueva-clave
#   Actualización automática:       bash install.sh --automatico
#
# Reglas: todo queda en /opt/clientes-salama y en el proyecto Docker
# "clientes-salama". Nunca detiene, reinicia ni borra otros contenedores,
# no corre "docker system prune" y no reinicia Docker.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/chuvanegas/clientes-salama_perfum.git}"
RAMA="${RAMA:-main}"
DIR="${DIR:-/opt/clientes-salama}"
DOMINIO_PREDETERMINADO="207-180-243-127.sslip.io"
PROYECTO="clientes-salama"

verde() { printf '\033[32m%s\033[0m\n' "$*"; }
amarillo() { printf '\033[33m%s\033[0m\n' "$*"; }
info() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
morir() { printf '\033[31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

preguntar_si() { # preguntar_si "texto" -> 0 si responde s/S
  local r
  read -r -p "$1 (s/N): " r </dev/tty || true
  [[ "$r" =~ ^[sS]$ ]]
}

puerto_en_uso() {
  command -v ss >/dev/null 2>&1 || morir "Falta el comando 'ss' (paquete iproute2): no se pueden revisar los puertos."
  [ -n "$(ss -ltnH "sport = :$1")" ]
}
quien_usa() { ss -ltnpH "sport = :$1" 2>/dev/null | sed -n 's/.*users:(("\([^"]*\)".*/\1/p' | head -1; }

nuestro_caddy_activo() {
  command -v docker >/dev/null 2>&1 &&
    [ "$(docker inspect -f '{{.State.Running}}' clientes-salama-caddy 2>/dev/null || true)" = "true" ]
}

compose() { docker compose -p "$PROYECTO" -f "$DIR/deploy/docker-compose.yml" --env-file "$DIR/deploy/.env" "$@"; }

revisar() {
  info "Puertos web (80 y 443)"
  command -v ss >/dev/null 2>&1 || morir "Falta el comando 'ss' (paquete iproute2). Instálalo con: apt-get install iproute2"
  for p in 80 443; do
    if puerto_en_uso "$p"; then echo "  Puerto $p: en uso por '$(quien_usa "$p")'"; else echo "  Puerto $p: libre"; fi
  done
  info "Servidores web instalados"
  for s in nginx apache2 httpd caddy traefik; do
    if systemctl list-unit-files "$s.service" >/dev/null 2>&1 && systemctl is-active --quiet "$s" 2>/dev/null; then echo "  $s: activo"; fi
  done
  info "Contenedores Docker"
  if command -v docker >/dev/null 2>&1; then
    docker ps --format '  {{.Names}}  ({{.Image}})  {{.Ports}}' || true
  else
    echo "  Docker no está instalado."
  fi
  info "Clientes Salma"
  if [ -f "$DIR/deploy/.env" ]; then echo "  Ya instalado en $DIR"; else echo "  No instalado todavía."; fi
  echo
  verde "Revisión terminada. No se cambió nada."
}

[ "${1:-}" = "--revisar" ] && { revisar; exit 0; }
[ "$(id -u)" -eq 0 ] || morir "Ejecuta este instalador como root."

nueva_clave() {
  [ "$(docker ps --filter name=^clientes-salama-app$ --format '{{.Names}}')" = clientes-salama-app ] ||
    morir "La app no está corriendo. Instálala primero con: bash install.sh"
  while true; do
    read -r -s -p "Nueva contraseña del usuario admin (mínimo 8 caracteres): " P1 </dev/tty; echo
    read -r -s -p "Repite la contraseña: " P2 </dev/tty; echo
    if [ "$P1" != "$P2" ]; then amarillo "No coinciden. Intenta de nuevo."; continue; fi
    if [ ${#P1} -lt 8 ]; then amarillo "Muy corta. Usa al menos 8 caracteres."; continue; fi
    break
  done
  printf '%s\n' "$P1" | docker exec -i clientes-salama-app \
    node --disable-warning=ExperimentalWarning server/src/clave-admin.js
  unset P1 P2
}
[ "${1:-}" = "--nueva-clave" ] && { nueva_clave; exit 0; }

# Crea la llave para que GitHub actualice la app sola. La llave queda LIMITADA: con ella solo se
# puede correr deploy/actualizar.sh (ni consola, ni otros comandos, ni túneles). La parte privada
# se muestra una sola vez para pegarla en GitHub y no queda guardada en el servidor.
automatico() {
  local env_file="$DIR/deploy/.env"
  local auth="${AUTH_KEYS:-/root/.ssh/authorized_keys}"
  local host_pub="${HOST_KEY_PUB:-/etc/ssh/ssh_host_ed25519_key.pub}"
  [ -f "$env_file" ] || morir "La app no está instalada. Instálala primero con: bash install.sh"
  [ -f "$DIR/deploy/actualizar.sh" ] || morir "Falta $DIR/deploy/actualizar.sh. Actualiza primero con: bash install.sh"
  [ -f "$host_pub" ] || morir "No se encontró la llave del servidor ($host_pub)."
  command -v ssh-keygen >/dev/null 2>&1 || morir "Falta ssh-keygen (paquete openssh-client)."

  local dominio puerto host_known tmp secreto
  # shellcheck disable=SC1090
  dominio="$(. "$env_file"; echo "${DOMINIO:-$DOMINIO_PREDETERMINADO}")"
  # "sshd -T" falla en Ubuntu con ssh.socket; entonces se usa el puerto 22.
  puerto="${PUERTO_SSH:-$( (sshd -T 2>/dev/null || true) | awk '$1 == "port" { print $2; exit }')}"
  puerto="${puerto:-22}"
  if [ "$puerto" = 22 ]; then host_known="$dominio"; else host_known="[$dominio]:$puerto"; fi

  tmp="$(mktemp -d)"
  # La llave privada temporal se borra aunque el instalador se corte a la mitad.
  # shellcheck disable=SC2064 # $tmp se fija ahora: es local y ya no existe al salir
  trap "rm -rf '$tmp'" EXIT
  ssh-keygen -q -t ed25519 -N '' -C clientes-salama-github -f "$tmp/llave"
  mkdir -p "$(dirname "$auth")"
  touch "$auth"
  chmod 600 "$auth"
  # Reemplaza la llave de GitHub anterior (si había); las demás llaves no se tocan.
  grep -v 'clientes-salama-github$' "$auth" >"$tmp/auth" || true
  echo "restrict,command=\"/bin/bash $DIR/deploy/actualizar.sh\" $(cat "$tmp/llave.pub")" >>"$tmp/auth"
  cat "$tmp/auth" >"$auth"
  secreto="$(printf '%s %s\n%s %s\n%s\n' "$dominio" "$puerto" "$host_known" "$(cut -d' ' -f1,2 "$host_pub")" "$(cat "$tmp/llave")" | base64 -w0)"
  rm -rf "$tmp"

  info "Actualización automática"
  verde "Se agregó una llave que SOLO puede actualizar esta app (en $auth)."
  echo "Último paso, en GitHub:"
  echo "  1. Abre https://github.com/chuvanegas/clientes-salama_perfum/settings/secrets/actions/new"
  echo "  2. En 'Name' escribe:  DESPLIEGUE_SERVIDOR"
  echo "  3. En 'Secret' pega la línea que está entre las marcas (es larga, cópiala completa):"
  echo
  echo "----- copia desde aquí -----"
  echo "$secreto"
  echo "----- hasta aquí -----"
  echo
  echo "  4. Pulsa 'Add secret'."
  amarillo "No la pegues en ningún chat ni la compartas: con ella se puede actualizar tu app."
  echo "Para cambiar la llave, vuelve a correr: bash $DIR/deploy/install.sh --automatico"
}
[ "${1:-}" = "--automatico" ] && { automatico; exit 0; }

# ---------------------------------------------------------------- herramientas
info "Revisando herramientas"
faltan=()
for c in git curl openssl ss; do command -v "$c" >/dev/null 2>&1 || faltan+=("$c"); done
if [ ${#faltan[@]} -gt 0 ]; then
  command -v apt-get >/dev/null 2>&1 || morir "Faltan: ${faltan[*]}. Instálalas y vuelve a correr el script."
  paquetes=()
  for c in "${faltan[@]}"; do case "$c" in ss) paquetes+=(iproute2) ;; *) paquetes+=("$c") ;; esac; done
  echo "Instalando: ${paquetes[*]} (no se actualiza nada más)"
  apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-upgrade "${paquetes[@]}"
fi

if ! command -v docker >/dev/null 2>&1; then
  amarillo "Docker no está instalado."
  preguntar_si "¿Instalar Docker con el instalador oficial (get.docker.com)?" || morir "Se necesita Docker para continuar."
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || morir "Falta 'docker compose'. Instala el paquete docker-compose-plugin y vuelve a correr el script."

# ---------------------------------------------------------------- código
info "Descargando la app en $DIR"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only origin "$RAMA"
else
  git clone --branch "$RAMA" "$REPO_URL" "$DIR" ||
    morir "No se pudo descargar el repositorio. Si es privado, corre: REPO_URL=https://USUARIO:TOKEN@github.com/chuvanegas/clientes-salama_perfum.git bash install.sh"
fi

# ---------------------------------------------------------------- configuración
ENV_FILE="$DIR/deploy/.env"
if [ ! -f "$ENV_FILE" ]; then
  info "Configuración inicial"
  while true; do
    read -r -s -p "Contraseña para entrar a la app (mínimo 8 caracteres): " P1 </dev/tty; echo
    read -r -s -p "Repite la contraseña: " P2 </dev/tty; echo
    if [ "$P1" != "$P2" ]; then amarillo "No coinciden. Intenta de nuevo."; continue; fi
    if [ ${#P1} -lt 8 ]; then amarillo "Muy corta. Usa al menos 8 caracteres."; continue; fi
    if [[ "$P1" == *"'"* ]]; then amarillo "No uses comillas simples (')."; continue; fi
    break
  done
  APP_PORT=3210
  while puerto_en_uso "$APP_PORT"; do APP_PORT=$((APP_PORT + 1)); done
  umask 077
  cat >"$ENV_FILE" <<EOF
# Configuración de Clientes Salma (no subir a GitHub)
APP_PASSWORD='$P1'
APP_SECRET='$(openssl rand -hex 32)'
APP_PORT=$APP_PORT
APP_BIND=127.0.0.1
DOMINIO=$DOMINIO_PREDETERMINADO
ALLOWED_ORIGINS=https://clientes-salama*.vercel.app,https://$DOMINIO_PREDETERMINADO
EOF
  chmod 600 "$ENV_FILE"
  unset P1 P2
  verde "Configuración guardada en $ENV_FILE (puerto interno $APP_PORT)."
else
  verde "Se conserva la configuración existente ($ENV_FILE)."
fi
# shellcheck disable=SC1090
APP_PORT="$(. "$ENV_FILE"; echo "${APP_PORT:-3210}")"
# shellcheck disable=SC1090
DOMINIO="$(. "$ENV_FILE"; echo "${DOMINIO:-$DOMINIO_PREDETERMINADO}")"

# ---------------------------------------------------------------- puertos web
info "Revisando los puertos web 80 y 443"
MODO=caddy
if nuestro_caddy_activo; then
  echo "  Ya los usa el HTTPS de esta misma app. Se mantiene."
elif puerto_en_uso 80 || puerto_en_uso 443; then
  MODO=proxy
  DUENO="$(quien_usa 443)"; [ -n "$DUENO" ] || DUENO="$(quien_usa 80)"
  amarillo "  Los puertos web ya los usa '$DUENO'. No se tocan: la app se conectará a través de él."
else
  echo "  Están libres: la app tendrá su propio HTTPS (Caddy)."
fi

# ---------------------------------------------------------------- arranque
info "Construyendo y arrancando la app (solo el proyecto $PROYECTO)"
if [ "$MODO" = caddy ]; then
  compose --profile caddy up -d --build
  if command -v ufw >/dev/null 2>&1 && [[ "$(ufw status 2>/dev/null)" == *"Status: active"* ]]; then
    ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null && echo "  Firewall: se permitieron los puertos 80 y 443."
  fi
else
  compose up -d --build app
fi

echo -n "  Esperando a que la app responda"
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$APP_PORT/api/salud" >/dev/null 2>&1; then echo; verde "  La app está funcionando en el puerto interno $APP_PORT."; break; fi
  echo -n "."; sleep 2
done
curl -fsS "http://127.0.0.1:$APP_PORT/api/salud" >/dev/null 2>&1 || morir "La app no respondió. Mira los registros con: docker logs clientes-salama-app"

# ---------------------------------------------------------------- proxy existente
if [ "$MODO" = proxy ]; then
  info "Conectar la app al servidor web que ya tienes ($DUENO)"
  CONF="$(sed -e "s/__DOMINIO__/$DOMINIO/" -e "s/__APP_PORT__/$APP_PORT/" "$DIR/deploy/nginx-clientes-salama.conf.example")"
  if [ "$DUENO" = nginx ] && [ -d /etc/nginx/conf.d ]; then
    DESTINO=/etc/nginx/conf.d/clientes-salama.conf
    echo "Se crearía este archivo NUEVO y separado: $DESTINO"
    echo "-----"; echo "$CONF"; echo "-----"
    if [ -f "$DESTINO" ] && ! grep -q "clientes-salama: archivo creado por deploy/install.sh" "$DESTINO"; then
      amarillo "Ya existe $DESTINO y no lo creó este instalador. No se toca."
    elif preguntar_si "¿Agregarlo a nginx? (se valida con 'nginx -t' antes de aplicar)"; then
      RESPALDO=""
      [ -f "$DESTINO" ] && RESPALDO="$(mktemp)" && cp "$DESTINO" "$RESPALDO"
      echo "$CONF" >"$DESTINO"
      if nginx -t; then
        systemctl reload nginx && verde "nginx recargado. Tus otras apps siguen igual."
        if command -v certbot >/dev/null 2>&1; then
          if preguntar_si "¿Sacar el certificado HTTPS gratis con certbot para $DOMINIO?"; then
            certbot --nginx -d "$DOMINIO" --non-interactive --agree-tos --register-unsafely-without-email --redirect ||
              amarillo "certbot falló. Puedes intentarlo luego con: certbot --nginx -d $DOMINIO"
          fi
        else
          amarillo "Para HTTPS instala certbot (apt-get install certbot python3-certbot-nginx) y corre: certbot --nginx -d $DOMINIO"
        fi
      else
        if [ -n "$RESPALDO" ]; then mv "$RESPALDO" "$DESTINO"; else rm -f "$DESTINO"; fi
        amarillo "nginx -t falló: se deshizo el cambio y NO se recargó nginx. Nada cambió para tus otras apps."
      fi
    else
      echo "No se cambió nginx. Puedes agregar el bloque de arriba cuando quieras."
    fi
  elif [ "$DUENO" = docker-proxy ]; then
    amarillo "Los puertos los usa un contenedor (por ejemplo Nginx Proxy Manager o Traefik)."
    echo "Para que ese contenedor llegue a la app:"
    echo "  1. En $ENV_FILE cambia APP_BIND=127.0.0.1 por APP_BIND=172.17.0.1 y vuelve a correr este script."
    echo "  2. En tu proxy crea un sitio para $DOMINIO que apunte a http://172.17.0.1:$APP_PORT con certificado SSL."
  else
    amarillo "Configura en '$DUENO' un sitio para $DOMINIO que reenvíe a http://127.0.0.1:$APP_PORT con HTTPS."
    echo "Ejemplo para nginx:"; echo "$CONF"
  fi
fi

# ---------------------------------------------------------------- resumen
info "Listo"
verde "  Dirección de la app:  https://$DOMINIO"
echo "  Datos y respaldos:    volumen Docker ${PROYECTO}_datos (respaldo diario, se guardan 14 días)"
echo "  Ver respaldos:        docker exec clientes-salama-app ls /data/backups"
echo "  Registros:            docker logs clientes-salama-app"
echo "  Actualizar la app:    bash $DIR/deploy/install.sh"
