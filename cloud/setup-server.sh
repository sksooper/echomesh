#!/usr/bin/env bash
# Jednorazowe przygotowanie świeżej maszyny AWS EC2 z Ubuntu 24.04 (najpierw pobrać, potem uruchomić z pliku):
#   curl -fsSL https://raw.githubusercontent.com/sksooper/echomesh/main/cloud/setup-server.sh -o setup-server.sh
#   bash setup-server.sh
# Skrypt można uruchomić ponownie — kroki już wykonane są pomijane albo powtarzane bez szkody.
# Instaluje Dockera z Compose, dodaje plik wymiany (swap), ogranicza rozmiar logów i tworzy katalog ~/echomesh.
set -euo pipefail

# 1) swap 2 GB — przy 1 GB RAM (t3.micro) PostgreSQL + Node bez niego mogłyby zostać zabite przez brak pamięci
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf >/dev/null
  sudo sysctl -q -p /etc/sysctl.d/99-swappiness.conf
fi

# 2) Docker + Compose z repozytorium Ubuntu.
# </dev/null: apt nie czyta wejścia — przy "curl … | bash" zjadłby resztę skryptu (bash czyta go ze stdin)
export DEBIAN_FRONTEND=noninteractive
sudo -E apt-get update -q </dev/null
sudo -E apt-get install -y -q docker.io docker-compose-v2 </dev/null
# logi kontenerów: maks. 3 × 10 MB na kontener (dysk ma tylko kilkanaście GB)
echo '{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }' | sudo tee /etc/docker/daemon.json >/dev/null
sudo systemctl enable docker
sudo systemctl restart docker
sudo usermod -aG docker "$USER"

# 3) codzienne odświeżanie rozkładu jazdy (04:15): import pobiera nowe archiwum tylko wtedy, gdy zmieniło się obowiązujące
CRON='15 4 * * * cd $HOME/echomesh && docker compose -f docker-compose.prod.yml exec -T backend npm run import:gtfs >> $HOME/echomesh/gtfs-import.log 2>&1'
# "|| true": przy pustym crontabie grep nic nie znajduje i zwraca kod 1, co przy set -e przerwałoby skrypt
{ crontab -l 2>/dev/null | grep -v 'import:gtfs' || true; echo "$CRON"; } | crontab -

# 4) katalog aplikacji (pliki wgrywa workflow CD; .env tworzymy ręcznie z cloud/production.env.example)
mkdir -p ~/echomesh

echo
echo "Gotowe. Wyloguj się i zaloguj ponownie (grupa docker), potem utwórz ~/echomesh/.env."
docker --version
docker compose version
