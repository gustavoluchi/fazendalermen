#!/usr/bin/env bash
set -euo pipefail

# Fazenda Lermen — Daily encrypted PostgreSQL + media backup
# Required env: AGE_PUBLIC_KEY, and either DATABASE_URL or PG_CONTAINER
# Optional env: MEDIA_DIR (default ./public/media), BACKUP_DIR (default ./backups),
#               BACKUP_RETENTION_DAYS (default 14), BACKUP_RCLONE_REMOTE,
#               BACKUP_ALERT_WEBHOOK_URL,
#               PG_CONTAINER (run pg_dump inside this running Postgres container to match server version),
#               PG_CONTAINER_DATABASE_URL (override URL used inside PG_CONTAINER),
#               PG_CONTAINER_PORT (default 5432; rewrites 127.0.0.1/localhost:<port> in DATABASE_URL)

MEDIA_DIR="${MEDIA_DIR:-./public/media}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
PG_CONTAINER="${PG_CONTAINER:-}"
PG_CONTAINER_PORT="${PG_CONTAINER_PORT:-5432}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORKDIR="$(mktemp -d)"
ARCHIVE_NAME="fazendalermen-backup-${TIMESTAMP}.tar.gz.age"
ARCHIVE_PATH="${BACKUP_DIR}/${ARCHIVE_NAME}"

rewrite_localhost_port() {
  local url="$1"
  local port="$2"
  printf '%s' "${url}" | sed -E "s#@(127\.0\.0\.1|localhost):[0-9]+/#@\1:${port}/#"
}

notify_failure() {
  local exit_code=$?
  echo "[backup] ERROR: backup failed with exit code ${exit_code}" >&2
  if [[ -n "${BACKUP_ALERT_WEBHOOK_URL:-}" ]]; then
    curl -fsS -X POST "${BACKUP_ALERT_WEBHOOK_URL}" \
      -H 'Content-Type: application/json' \
      -d "{\"text\":\"Fazenda Lermen backup FAILED at ${TIMESTAMP} (exit ${exit_code})\"}" \
      >/dev/null 2>&1 || true
  fi
  rm -rf "${WORKDIR}"
  exit "${exit_code}"
}

trap notify_failure ERR
trap 'rm -rf "${WORKDIR}"' EXIT

if [[ -z "${AGE_PUBLIC_KEY:-}" ]]; then
  echo "[backup] AGE_PUBLIC_KEY is required" >&2
  exit 1
fi

command -v age >/dev/null 2>&1 || { echo "[backup] age not found" >&2; exit 1; }

if [[ -n "${PG_CONTAINER}" ]]; then
  command -v docker >/dev/null 2>&1 || { echo "[backup] docker not found (required when PG_CONTAINER is set)" >&2; exit 1; }
else
  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "[backup] DATABASE_URL is required (or set PG_CONTAINER)" >&2
    exit 1
  fi
  command -v pg_dump >/dev/null 2>&1 || { echo "[backup] pg_dump not found" >&2; exit 1; }
fi

mkdir -p "${BACKUP_DIR}"

if [[ -n "${PG_CONTAINER}" ]]; then
  echo "[backup] Dumping PostgreSQL database via container '${PG_CONTAINER}'..."
  if [[ -n "${PG_CONTAINER_DATABASE_URL:-}" ]]; then
    CONTAINER_DB_URL="${PG_CONTAINER_DATABASE_URL}"
  elif [[ -n "${DATABASE_URL:-}" ]]; then
    CONTAINER_DB_URL="$(rewrite_localhost_port "${DATABASE_URL}" "${PG_CONTAINER_PORT}")"
  else
    CONTAINER_DB_URL=""
  fi

  if [[ -n "${CONTAINER_DB_URL}" ]]; then
    docker exec -i -e PG_DUMP_URL="${CONTAINER_DB_URL}" "${PG_CONTAINER}" \
      sh -c 'exec pg_dump --format=custom --no-owner --no-acl "$PG_DUMP_URL"' \
      > "${WORKDIR}/database.dump"
  else
    docker exec -i "${PG_CONTAINER}" \
      sh -c 'exec pg_dump --format=custom --no-owner --no-acl -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-postgres}"' \
      > "${WORKDIR}/database.dump"
  fi
else
  echo "[backup] Dumping PostgreSQL database..."
  pg_dump --format=custom --no-owner --no-acl "${DATABASE_URL}" -f "${WORKDIR}/database.dump"
fi

if [[ -d "${MEDIA_DIR}" ]]; then
  echo "[backup] Archiving media directory (${MEDIA_DIR})..."
  tar -czf "${WORKDIR}/media.tar.gz" -C "$(dirname "${MEDIA_DIR}")" "$(basename "${MEDIA_DIR}")"
else
  echo "[backup] Media directory (${MEDIA_DIR}) not found, skipping media archive."
fi

echo "[backup] Encrypting backup bundle to ${ARCHIVE_PATH}..."
tar -czf - -C "${WORKDIR}" . | age -r "${AGE_PUBLIC_KEY}" -o "${ARCHIVE_PATH}"

if [[ -n "${BACKUP_RCLONE_REMOTE:-}" ]]; then
  command -v rclone >/dev/null 2>&1 || { echo "[backup] rclone not found" >&2; exit 1; }
  echo "[backup] Uploading encrypted backup to ${BACKUP_RCLONE_REMOTE}..."
  rclone copy "${ARCHIVE_PATH}" "${BACKUP_RCLONE_REMOTE}"
fi

echo "[backup] Pruning local backups older than ${BACKUP_RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'fazendalermen-backup-*.tar.gz.age' -mtime "+${BACKUP_RETENTION_DAYS}" -delete

echo "[backup] Completed successfully: ${ARCHIVE_PATH}"
