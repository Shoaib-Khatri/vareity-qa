#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${1:-https://github.com/Shoaib-Khatri/vareity-qa.git}"
APP_DIR="${2:-$HOME/verity-qa}"

echo "==> Updating Ubuntu packages"
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg git

# Add 2 GB swap if none exists (prevents OOM on 1 GB t2.micro/t3.micro during Next.js Docker build)
if ! swapon --show | grep -q '/swapfile'; then
  echo "==> Creating 2 GB swapfile"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  fi
fi

# Install Docker Engine + Compose plugin
if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installing Docker Engine & Docker Compose plugin"
  sudo install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  sudo chmod a+r /etc/apt/keyrings/docker.gpg
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  sudo usermod -aG docker "$USER"
fi

echo "==> Cloning or updating repository at $APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  cd "$APP_DIR"
  git fetch origin main
  git reset --hard origin/main
else
  git clone "$REPO_URL" "$APP_DIR"
  cd "$APP_DIR"
fi

echo "==> Setup complete!"
echo "Next: create $APP_DIR/.env and run: sg docker -c 'docker compose up -d --build'"
