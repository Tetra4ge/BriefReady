#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 24.04 VM. Run as a normal user with sudo:
#   curl -fsSL <raw url of this file> | bash      (or copy it over and run it)
set -euo pipefail

sudo apt-get update
sudo apt-get install -y ca-certificates curl git jq ufw

# Docker Engine and the Compose plugin from Docker's own repository.
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

# 4 GiB of swap: a safety net, so a memory spike slows things down instead of killing a container.
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo 'vm.swappiness=20' | sudo tee /etc/sysctl.d/99-swappiness.conf >/dev/null
  sudo sysctl --system >/dev/null
fi

# Only SSH, HTTP and HTTPS in. (Azure's network security group should say the same.)
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

echo "Ready. Log out and back in so the docker group applies, then clone the repository."
