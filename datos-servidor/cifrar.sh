#!/bin/sh
# Cifra marcas/ para guardarlo en el repositorio público. Uso: CODIGO_DATOS=… sh cifrar.sh
set -e
tar -cz marcas/aura.js marcas/italiana.js | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:CODIGO_DATOS -out marcas.cifrado
