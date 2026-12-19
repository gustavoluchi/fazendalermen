#!/usr/bin/env bash
set -euo pipefail

# Fazenda Lermen — Backup decryption & restore verification drill
# Usage: AGE_KEY_FILE=/path/to/age.key ./scripts/restore-test.sh /path/to/backup.tar.gz.age
# Optional env: RESTORE_TEST_DATABASE_URL (if set, performs full pg_restore into that DB)

BACKUP_FILE="${1:-}"

if [[ -z "${BACKUP_FILE}" || ! -f "${BACKUP_FILE}" ]]; then
  echo "Usage: AGE_KEY_FILE=/path/to/age.key $0 <backup.tar.gz.age>" >&2
  exit 1
fi

if [[ -z "${AGE_KEY_FILE:-}" || ! -f "${AGE_KEY_FILE}" ]]; then
  echo "[restore-test] AGE_KEY_FILE must point to an existing age identity file" >&2
  exit 1
fi

command -v age >/dev/null 2>&1 || { echo "[restore-test] age not found" >&2; exit 1; }
command -v pg_restore >/dev/null 2>&1 || { echo "[restore-test] pg_restore not found" >&2; exit 1; }

WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

echo "[restore-test] Decrypting and extracting ${BACKUP_FILE}..."
age -d -i "${AGE_KEY_FILE}" "${BACKUP_FILE}" | tar -xzf - -C "${WORKDIR}"

if [[ ! -f "${WORKDIR}/database.dump" ]]; then
  echo "[restore-test] ERROR: database.dump missing from archive" >&2
  exit 1
fi

echo "[restore-test] Verifying PostgreSQL dump table of contents..."
TABLE_COUNT="$(pg_restore --list "${WORKDIR}/database.dump" | grep -c 'TABLE DATA' || true)"
echo "[restore-test] Dump is readable (${TABLE_COUNT} TABLE DATA entries)."

if [[ -f "${WORKDIR}/media.tar.gz" ]]; then
  echo "[restore-test] Verifying media archive integrity..."
  tar -tzf "${WORKDIR}/media.tar.gz" >/dev/null
  MEDIA_COUNT="$(tar -tzf "${WORKDIR}/media.tar.gz" | wc -l | tr -d ' ')"
  echo "[restore-test] Media archive is readable (${MEDIA_COUNT} entries)."
fi

if [[ -n "${RESTORE_TEST_DATABASE_URL:-}" ]]; then
  echo "[restore-test] Restoring dump into test database..."
  pg_restore --clean --if-exists --no-owner --no-acl -d "${RESTORE_TEST_DATABASE_URL}" "${WORKDIR}/database.dump"
  echo "[restore-test] Full database restore completed."
fi

echo "[restore-test] Drill succeeded."
