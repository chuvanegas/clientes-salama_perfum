#!/usr/bin/env bash
# Lo corre GitHub Actions: entra al servidor con la llave limitada y dispara la actualización.
# El secreto DESPLIEGUE_SERVIDOR lo crea en el servidor: bash /opt/clientes-salama/deploy/install.sh --automatico
# (una línea con: servidor y puerto, la llave pública del servidor y la llave privada limitada).
set -euo pipefail

if [ -z "${DESPLIEGUE:-}" ]; then
  echo "::notice::Falta el secreto DESPLIEGUE_SERVIDOR: el servidor no se actualizó solo. Ver README, 'Actualización automática'."
  exit 0
fi

D="$(mktemp -d)"
trap 'rm -rf "$D"' EXIT
if ! printf '%s' "$DESPLIEGUE" | base64 -d >"$D/datos" 2>/dev/null || [ "$(wc -l <"$D/datos")" -lt 3 ]; then
  echo "::error::El secreto DESPLIEGUE_SERVIDOR no es válido. Créalo de nuevo en el servidor con: bash /opt/clientes-salama/deploy/install.sh --automatico"
  exit 1
fi
read -r HOST PUERTO <"$D/datos"
sed -n 2p "$D/datos" >"$D/known_hosts"
sed -n '3,$p' "$D/datos" >"$D/llave"
chmod 600 "$D/llave"

# StrictHostKeyChecking: solo se conecta si el servidor es el tuyo (su llave está en el secreto).
ssh -i "$D/llave" -p "$PUERTO" \
  -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$D/known_hosts" -o ConnectTimeout=20 \
  "root@$HOST" actualizar
