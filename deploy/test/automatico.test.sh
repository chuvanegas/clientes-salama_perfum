#!/usr/bin/env bash
# shellcheck disable=SC2016 # los printf escriben scripts: el $ debe quedar literal
# Prueba de la actualización automática, con un servidor SSH local de verdad:
#   - deploy/actualizar.sh baja main y reconstruye solo la app;
#   - install.sh --automatico crea una llave que solo puede actualizar;
#   - deploy/desde-github.sh (lo que corre GitHub) entra con esa llave y rechaza un servidor impostor.
# Uso (como root, necesita ssh-keygen y sshd): bash deploy/test/automatico.test.sh
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
T="$(mktemp -d)"
trap 'kill "$(cat "$T/sshd.pid" 2>/dev/null)" 2>/dev/null || true; rm -rf "$T"' EXIT
falla() { echo "FALLA: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
commit() { git -c user.email=prueba@local -c user.name=prueba commit -qam "$1"; }

# ---------- 1. actualizar.sh ----------
git init -q --bare -b main "$T/origen.git"
git clone -q "$T/origen.git" "$T/trabajo" 2>/dev/null
(cd "$T/trabajo" && mkdir deploy && cp "$RAIZ/deploy/actualizar.sh" deploy/ && echo v1 >version &&
  git add . && commit v1 && git push -q origin main)
git clone -q "$T/origen.git" "$T/app"
printf "APP_PASSWORD='x'\nAPP_PORT=3210\nDOMINIO=localhost\n" >"$T/app/deploy/.env"
(cd "$T/trabajo" && echo v2 >version && commit v2 && git push -q origin main)

mkdir "$T/bin"
printf '#!/usr/bin/env bash\necho "docker $*" >>"$LLAMADAS"\n' >"$T/bin/docker"
printf '#!/usr/bin/env bash\necho "curl $*" >>"$LLAMADAS"\n[ -z "${FALLA_SALUD:-}" ]\n' >"$T/bin/curl"
chmod +x "$T/bin/docker" "$T/bin/curl"
export LLAMADAS="$T/llamadas"

PATH="$T/bin:$PATH" CANDADO="$T/candado" bash "$T/app/deploy/actualizar.sh" >"$T/salida1"
[ "$(cat "$T/app/version")" = v2 ] || falla "actualizar.sh no bajó la versión nueva"
grep -qx "docker compose -p clientes-salama -f $T/app/deploy/docker-compose.yml --env-file $T/app/deploy/.env up -d --build app" "$LLAMADAS" ||
  falla "actualizar.sh no reconstruyó solo la app: $(cat "$LLAMADAS")"
grep -q "curl -fsS http://127.0.0.1:3210/api/salud" "$LLAMADAS" || falla "actualizar.sh no comprobó que la app responde"
grep -q "Listo: la app responde" "$T/salida1" || falla "actualizar.sh no avisó que terminó"
ok "actualizar.sh baja main, reconstruye solo la app y comprueba que responde"

if PATH="$T/bin:$PATH" CANDADO="$T/candado" FALLA_SALUD=1 INTENTOS_SALUD=2 bash "$T/app/deploy/actualizar.sh" >/dev/null 2>"$T/error1"; then
  falla "actualizar.sh terminó bien aunque la app no responde"
fi
grep -q "la app no respondió" "$T/error1" || falla "actualizar.sh no explicó el error"
ok "actualizar.sh falla si la app no responde"

# ---------- 2. install.sh --automatico ----------
mkdir -p "$T/ssh"
ssh-keygen -q -t ed25519 -N '' -f "$T/ssh/host" -C host
echo "ssh-ed25519 AAAAotraLlaveDelDueno dueno@mac" >"$T/ssh/authorized_keys"
automatico() {
  DIR="$T/app" AUTH_KEYS="$T/ssh/authorized_keys" HOST_KEY_PUB="$T/ssh/host.pub" PUERTO_SSH=2222 \
    bash "$RAIZ/deploy/install.sh" --automatico
}
automatico >"$T/salida2"
SECRETO="$(sed -n '/^----- copia desde aquí -----$/,/^----- hasta aquí -----$/p' "$T/salida2" | sed '1d;$d')"
[ -n "$SECRETO" ] || falla "--automatico no mostró el valor para GitHub"
[ "$(printf '%s\n' "$SECRETO" | wc -l)" -eq 1 ] || falla "el valor para GitHub debe ser una sola línea"
grep -qx "ssh-ed25519 AAAAotraLlaveDelDueno dueno@mac" "$T/ssh/authorized_keys" || falla "--automatico borró otra llave del dueño"
[ "$(grep -c 'clientes-salama-github$' "$T/ssh/authorized_keys")" -eq 1 ] || falla "debe quedar exactamente una llave de GitHub"
grep -q "^restrict,command=\"/bin/bash $T/app/deploy/actualizar.sh\" ssh-ed25519 " "$T/ssh/authorized_keys" ||
  falla "la llave de GitHub no está limitada a actualizar: $(cat "$T/ssh/authorized_keys")"
[ "$(find "$T/ssh" -mindepth 1 -printf '%f\n' | sort | paste -sd' ')" = "authorized_keys host host.pub" ] || falla "--automatico dejó archivos en .ssh: $(find "$T/ssh" -mindepth 1 -printf '%f ')"
[ "$(git -C "$T/app" status --porcelain)" = "?? deploy/.env" ] || falla "--automatico dejó archivos en la app: $(git -C "$T/app" status --porcelain)"
ok "--automatico agrega una llave limitada, conserva las otras y no guarda la privada"

automatico >"$T/salida3"
[ "$(grep -c 'clientes-salama-github$' "$T/ssh/authorized_keys")" -eq 1 ] || falla "correrlo dos veces dejó dos llaves de GitHub"
grep -qx "ssh-ed25519 AAAAotraLlaveDelDueno dueno@mac" "$T/ssh/authorized_keys" || falla "la segunda vez borró otra llave"
ok "--automatico se puede repetir: cambia la llave sin duplicarla"
SECRETO="$(sed -n '/^----- copia desde aquí -----$/,/^----- hasta aquí -----$/p' "$T/salida3" | sed '1d;$d')"

# En Ubuntu con ssh.socket, "sshd -T" falla (no existe /run/sshd): debe seguir con el puerto 22.
mkdir -p "$T/ssh2" "$T/sinsshd"
printf '#!/bin/sh\necho "Missing privilege separation directory: /run/sshd" >&2\nexit 255\n' >"$T/sinsshd/sshd"
chmod +x "$T/sinsshd/sshd"
PATH="$T/sinsshd:$PATH" DIR="$T/app" AUTH_KEYS="$T/ssh2/authorized_keys" HOST_KEY_PUB="$T/ssh/host.pub" \
  bash "$RAIZ/deploy/install.sh" --automatico >"$T/salida4" 2>&1 || true
SECRETO4="$(sed -n '/^----- copia desde aquí -----$/,/^----- hasta aquí -----$/p' "$T/salida4" | sed '1d;$d')"
[ -n "$SECRETO4" ] || falla "--automatico se cortó cuando sshd -T falla: $(cat "$T/salida4")"
[ "$(printf '%s' "$SECRETO4" | base64 -d | head -1 | cut -d' ' -f2)" = 22 ] || falla "sin sshd -T debe usar el puerto 22"
ok "--automatico funciona aunque sshd -T falle (Ubuntu con ssh.socket)"

# ---------- 3. desde-github.sh contra un sshd real ----------
# En la prueba la llave dispara una sonda en lugar de la actualización real.
printf '#!/usr/bin/env bash\necho "sonda: actualizar pedido=[${SSH_ORIGINAL_COMMAND:-}]"\n' >"$T/sonda.sh"
sed -i "s|/bin/bash $T/app/deploy/actualizar.sh|/bin/bash $T/sonda.sh|" "$T/ssh/authorized_keys"
mkdir -p /run/sshd
/usr/sbin/sshd -f /dev/null -o Port=2222 -o ListenAddress=127.0.0.1 -o HostKey="$T/ssh/host" \
  -o AuthorizedKeysFile="$T/ssh/authorized_keys" -o PermitRootLogin=prohibit-password -o PasswordAuthentication=no \
  -o KbdInteractiveAuthentication=no -o StrictModes=no -o UsePAM=no -o PidFile="$T/sshd.pid"
sleep 1

DESPLIEGUE="$SECRETO" bash "$RAIZ/deploy/desde-github.sh" >"$T/salida4" 2>&1 || falla "desde-github.sh no pudo entrar: $(cat "$T/salida4")"
grep -q "sonda: actualizar pedido=\[actualizar\]" "$T/salida4" || falla "no se ejecutó la actualización: $(cat "$T/salida4")"
ok "GitHub entra con la llave y dispara la actualización"

# La llave no sirve para otra cosa: aunque pida otro comando, corre la actualización.
D="$T/manual"; mkdir "$D"
printf '%s' "$SECRETO" | base64 -d >"$D/datos"
sed -n '3,$p' "$D/datos" >"$D/llave"; chmod 600 "$D/llave"
sed -n 2p "$D/datos" >"$D/known_hosts"
ssh -i "$D/llave" -p 2222 -o BatchMode=yes -o IdentitiesOnly=yes -o UserKnownHostsFile="$D/known_hosts" \
  root@localhost 'echo HACKEADO' >"$T/salida5" 2>&1 || true
if grep -q "^HACKEADO" "$T/salida5"; then falla "la llave permitió correr otro comando"; fi
grep -q "sonda: actualizar" "$T/salida5" || falla "la llave no quedó forzada a actualizar: $(cat "$T/salida5")"
ok "la llave solo puede actualizar la app"

# Servidor impostor: otra llave de servidor en el valor guardado → no se conecta.
ssh-keygen -q -t ed25519 -N '' -f "$T/ssh/otro" -C otro
{ sed -n 1p "$D/datos"; echo "[localhost]:2222 $(cut -d' ' -f1,2 "$T/ssh/otro.pub")"; sed -n '3,$p' "$D/datos"; } | base64 -w0 >"$T/impostor"
if DESPLIEGUE="$(cat "$T/impostor")" bash "$RAIZ/deploy/desde-github.sh" >"$T/salida6" 2>&1; then
  falla "desde-github.sh se conectó a un servidor con otra llave"
fi
grep -q "sonda" "$T/salida6" && falla "se ejecutó algo en el servidor impostor"
ok "rechaza un servidor que no es el tuyo"

# Sin el secreto: avisa y no falla (aún no se activa la actualización automática).
DESPLIEGUE="" bash "$RAIZ/deploy/desde-github.sh" >"$T/salida7"
grep -q "DESPLIEGUE_SERVIDOR" "$T/salida7" || falla "sin secreto no explicó qué falta"
ok "sin el secreto solo avisa"

echo "TODO OK"
