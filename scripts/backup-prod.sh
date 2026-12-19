#!/usr/bin/env bash
set -euo pipefail

# Fazenda Lermen — Daily encrypted PostgreSQL + media backup
# Required env: DATABASE_URL, AGE_PUBLIC_KEY
# Optional env: MEDIA_DIR (default ./public/media), BACKUP_DIR (default ./backups),
#               BACKUP_RETENTION_DAYS (default 14), BACKUP_RCLONE_REMOTE,
#               BACKUP_ALERT_WEBHOOK_URL

MEDIA_DIR="${MEDIA_DIR:-./public/media}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORKDIR="$(mktemp -d)"
ARCHIVE_NAME="fazendalermen-backup-${TIMESTAMP}.tar.gz.age"
ARCHIVE_PATH="${BACKUP_DIR}/${ARCHIVE_NAME}"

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

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "[backup] DATABASE_URL is required" >&2
  exit 1
fi

if [[ -z "${AGE_PUBLIC_KEY:-}" ]]; then
  echo "[backup] AGE_PUBLIC_KEY is required" >&2
  exit 1
fi

command -v pg_dump >/dev/null 2>&1 || { echo "[backup] pg_dump not found" >&2; exit 1; }
command -v age >/dev/null 2>&1 || { echo "[backup] age not found" >&2; exit 1; }

mkdir -p "${BACKUP_DIR}"

echo "[backup] Dumping PostgreSQL database..."
pg_dump --format=custom --no-owner --no-acl "${DATABASE_URL}" -f "${WORKDIR}/database.dump"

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
