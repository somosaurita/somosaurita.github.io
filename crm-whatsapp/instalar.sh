#!/usr/bin/env bash
# Instala el servidor de WhatsApp del CRM en un Ubuntu en la nube. Se puede repetir sin perder los números.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
[ "$(id -u)" = 0 ] || exec sudo bash "$PWD/instalar.sh"

command -v docker >/dev/null || { apt-get update; apt-get install -y docker.io docker-compose-v2; }

# Ubuntu en Oracle trae cerradas estas puertas por dentro.
for p in 80 443; do
  iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport "$p" -j ACCEPT
done
if command -v netfilter-persistent >/dev/null; then netfilter-persistent save; fi

if [ ! -f .env ]; then
  ip=$(curl -4 -fsS https://api.ipify.org)
  case "$(uname -m)" in aarch64|arm64) imagen=gows-arm ;; *) imagen=gows ;; esac
  umask 077
  printf 'DOMINIO=%s.sslip.io\nWAHA_CLAVE=%s\nWAHA_IMAGEN=%s\n' "${ip//./-}" "$(openssl rand -hex 32)" "$imagen" > .env
fi
docker compose pull
docker compose up -d
. ./.env
echo
echo "Listo. Guarda estos dos valores como secretos en GitHub:"
echo "  WAHA_URL    https://$DOMINIO"
echo "  WAHA_CLAVE  $WAHA_CLAVE"
