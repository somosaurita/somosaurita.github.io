#!/bin/bash
# Deja Ollama instalado en un servidor Ubuntu ARM (Oracle Always Free: 2 nucleos y 12 GB) y encendido siempre.
# Uso: sudo CLAVE=... [MODELO=gemma4:e2b] [SITIO=midireccion] bash instalar.sh
# Ollama solo escucha adentro. Hacia afuera hay HTTPS, una sola ruta (/api/chat) y hace falta la clave.
set -euo pipefail
: "${CLAVE:?Falta CLAVE}"; [ "${#CLAVE}" -ge 32 ] || { echo 'La clave debe tener 32 letras o mas'; exit 1; }
MODELO=${MODELO:-gemma4:e2b}
SITIO=${SITIO:-$(curl -fsS -m 10 https://checkip.amazonaws.com | tr . -).sslip.io}
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get install -yq curl zstd caddy unattended-upgrades

curl -fsSL https://ollama.com/install.sh | sh
mkdir -p /etc/systemd/system/ollama.service.d
cat > /etc/systemd/system/ollama.service.d/aurita.conf <<'C'
[Service]
Environment=OLLAMA_HOST=127.0.0.1:11434
Environment=OLLAMA_KEEP_ALIVE=-1
Environment=OLLAMA_NUM_PARALLEL=1
Environment=OLLAMA_MAX_LOADED_MODELS=1
Environment=OLLAMA_MAX_QUEUE=8
Environment=OLLAMA_CONTEXT_LENGTH=4096
Restart=always
C
# Al encender el servidor el modelo se carga solo, para que la primera pregunta no espere.
cat > /etc/systemd/system/aurita-modelo.service <<C
[Unit]
After=ollama.service
Requires=ollama.service
[Service]
Type=oneshot
ExecStartPre=/bin/bash -c 'for i in {1..60}; do curl -sf http://127.0.0.1:11434/api/version && exit 0; sleep 1; done; exit 1'
ExecStart=/usr/bin/curl -fsS -m 280 http://127.0.0.1:11434/api/generate -d '{"model":"$MODELO","keep_alive":-1}'
[Install]
WantedBy=multi-user.target
C
systemctl daemon-reload && systemctl enable ollama && systemctl restart ollama
for i in {1..60}; do curl -sf http://127.0.0.1:11434/api/version && break; sleep 1; done
HOME=/root ollama pull "$MODELO"
systemctl enable --now aurita-modelo

cat > /etc/caddy/Caddyfile <<C
$SITIO {
	@bien {
		method POST
		path /api/chat
		header Authorization "Bearer $CLAVE"
	}
	handle @bien {
		request_body {
			max_size 64KB
		}
		reverse_proxy 127.0.0.1:11434 {
			header_up Host localhost:11434
			header_up -Authorization
		}
	}
	handle {
		respond 404
	}
}
C
chown root:caddy /etc/caddy/Caddyfile && chmod 640 /etc/caddy/Caddyfile
# Las imagenes de Oracle traen los puertos cerrados por dentro.
if iptables -S INPUT | grep -q REJECT; then
  for p in 80 443; do iptables -C INPUT -p tcp --dport $p -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport $p -j ACCEPT; done
  if command -v netfilter-persistent >/dev/null; then netfilter-persistent save; fi
fi
systemctl enable caddy && systemctl restart caddy
echo "LISTO https://${SITIO#http://}"
