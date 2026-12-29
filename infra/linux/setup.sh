#!/usr/bin/env bash
# Usage: sudo SERVER_NAME=tasks.example.com ./infra/linux/setup.sh
set -euo pipefail

readonly APP_USER=taskflow
readonly APP_DIR=/opt/taskflow
readonly BACKUP_DIR=/var/backups/taskflow
readonly SERVER_NAME="${SERVER_NAME:-_}"
SOURCE_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
readonly SOURCE_DIR

log() { printf '\n==> %s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

check_requirements() {
  [[ $EUID -eq 0 ]] || fail 'run this script with sudo'
  # shellcheck disable=SC1091
  . /etc/os-release
  [[ "$ID" == ubuntu ]] || fail "only Ubuntu is supported, this is $ID"
  [[ "$SERVER_NAME" =~ ^[A-Za-z0-9._-]+$ ]] || fail "invalid SERVER_NAME: $SERVER_NAME"
}

install_packages() {
  log 'Installing packages'
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
    curl docker.io docker-buildx docker-compose-v2 nginx >/dev/null
  systemctl enable --now docker nginx
}

create_user() {
  log "Preparing the user $APP_USER"
  if ! id "$APP_USER" &>/dev/null; then
    useradd --system --user-group --no-create-home --home-dir "$APP_DIR" \
      --shell /usr/sbin/nologin "$APP_USER"
  fi
  usermod --append --groups docker "$APP_USER"
}

install_application() {
  log "Installing the application in $APP_DIR"
  install -d -o root -g root -m 755 "$APP_DIR"
  if [[ "$SOURCE_DIR" != "$APP_DIR" ]]; then
    tar -C "$SOURCE_DIR" --exclude=node_modules --exclude=.git --exclude=.env --exclude=dist -cf - . |
      tar -C "$APP_DIR" -xf - --no-same-owner
  fi
  chown -R root:root "$APP_DIR"
  chmod -R u=rwX,go=rX "$APP_DIR"
  install -d -o "$APP_USER" -g "$APP_USER" -m 700 "$BACKUP_DIR"
}

install_units() {
  log 'Installing the systemd units'
  install -o root -g root -m 644 "$APP_DIR"/infra/linux/systemd/* /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable taskflow.service
  systemctl restart taskflow.service
  systemctl enable --now taskflow-backup.timer
}

configure_nginx() {
  log 'Configuring Nginx'
  sed "s/__SERVER_NAME__/$SERVER_NAME/" "$APP_DIR/infra/linux/nginx-site.conf" \
    >/etc/nginx/sites-available/taskflow
  ln -sfn /etc/nginx/sites-available/taskflow /etc/nginx/sites-enabled/taskflow
  if [[ -L /etc/nginx/sites-enabled/default ]]; then
    unlink /etc/nginx/sites-enabled/default
  fi
  nginx -t
  systemctl reload nginx
}

verify() {
  log 'Checking the application'
  curl --silent --show-error --fail --retry 10 --retry-delay 2 --retry-all-errors \
    -H "Host: $SERVER_NAME" http://127.0.0.1/api/health
  log 'TaskFlow is running'
}

check_requirements
install_packages
create_user
install_application
install_units
configure_nginx
verify
