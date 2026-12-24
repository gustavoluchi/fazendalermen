#!/usr/bin/env bash
set -euo pipefail

# Fazenda Lermen — Backup decryption & restore verification drill
# Usage: AGE_KEY_FILE=/path/to/age.key ./scripts/restore-test.sh /path/to/backup.tar.gz.age
# Optional env:
#   RESTORE_TEST_DATABASE_URL (if set, performs full pg_restore into that DB)
#   PG_CONTAINER (run pg_restore/psql inside this running Postgres container to match server version)
#   PG_CONTAINER_RESTORE_DATABASE_URL (override URL used inside PG_CONTAINER)
#   PG_CONTAINER_PORT (default 5432; rewrites 127.0.0.1/localhost:<port> in RESTORE_TEST_DATABASE_URL)

BACKUP_FILE="${1:-}"
PG_CONTAINER="${PG_CONTAINER:-}"
PG_CONTAINER_PORT="${PG_CONTAINER_PORT:-5432}"
REQUIRED_TABLES=(
  products
  orders
  users
  auctions
  auction_bids
  auction_approvals
  auction_notifications
)

rewrite_localhost_port() {
  local url="$1"
  local port="$2"
  printf '%s' "${url}" | sed -E "s#@(127\.0\.0\.1|localhost):[0-9]+/#@\1:${port}/#"
}

if [[ -z "${BACKUP_FILE}" || ! -f "${BACKUP_FILE}" ]]; then
  echo "Usage: AGE_KEY_FILE=/path/to/age.key $0 <backup.tar.gz.age>" >&2
  exit 1
fi

if [[ -z "${AGE_KEY_FILE:-}" || ! -f "${AGE_KEY_FILE}" ]]; then
  echo "[restore-test] AGE_KEY_FILE must point to an existing age identity file" >&2
  exit 1
fi

command -v age >/dev/null 2>&1 || { echo "[restore-test] age not found" >&2; exit 1; }
if [[ -n "${PG_CONTAINER}" ]]; then
  command -v docker >/dev/null 2>&1 || { echo "[restore-test] docker not found (required when PG_CONTAINER is set)" >&2; exit 1; }
else
  command -v pg_restore >/dev/null 2>&1 || { echo "[restore-test] pg_restore not found" >&2; exit 1; }
fi

WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

echo "[restore-test] Decrypting and extracting ${BACKUP_FILE}..."
age -d -i "${AGE_KEY_FILE}" "${BACKUP_FILE}" | tar -xzf - -C "${WORKDIR}"

if [[ ! -f "${WORKDIR}/database.dump" ]]; then
  echo "[restore-test] ERROR: database.dump missing from archive" >&2
  exit 1
fi

echo "[restore-test] Verifying PostgreSQL dump table of contents..."
if [[ -n "${PG_CONTAINER}" ]]; then
  TOC="$(docker exec -i "${PG_CONTAINER}" pg_restore --list < "${WORKDIR}/database.dump")"
else
  TOC="$(pg_restore --list "${WORKDIR}/database.dump")"
fi
TABLE_COUNT="$(printf '%s\n' "${TOC}" | grep -c 'TABLE DATA' || true)"
echo "[restore-test] Dump is readable (${TABLE_COUNT} TABLE DATA entries)."

for tbl in "${REQUIRED_TABLES[@]}"; do
  if ! grep -qE "TABLE DATA public ${tbl}(\s|$)" <<<"${TOC}"; then
    echo "[restore-test] ERROR: required table '${tbl}' missing from dump TOC" >&2
    exit 1
  fi
done
echo "[restore-test] All required commerce & auction tables present in dump TOC."

if [[ -f "${WORKDIR}/media.tar.gz" ]]; then
  echo "[restore-test] Verifying media archive integrity..."
  tar -tzf "${WORKDIR}/media.tar.gz" >/dev/null
  MEDIA_COUNT="$(tar -tzf "${WORKDIR}/media.tar.gz" | wc -l | tr -d ' ')"
  echo "[restore-test] Media archive is readable (${MEDIA_COUNT} entries)."
fi

SANITY_SQL="
SELECT table_name, (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('products', 'orders', 'users', 'auctions', 'auction_bids', 'auction_approvals', 'auction_notifications')
ORDER BY table_name;
"

if [[ -n "${PG_CONTAINER_RESTORE_DATABASE_URL:-}" || -n "${RESTORE_TEST_DATABASE_URL:-}" ]]; then
  if [[ -n "${PG_CONTAINER}" ]]; then
    if [[ -n "${PG_CONTAINER_RESTORE_DATABASE_URL:-}" ]]; then
      CONTAINER_RESTORE_URL="${PG_CONTAINER_RESTORE_DATABASE_URL}"
    else
      CONTAINER_RESTORE_URL="$(rewrite_localhost_port "${RESTORE_TEST_DATABASE_URL}" "${PG_CONTAINER_PORT}")"
    fi
    echo "[restore-test] Restoring dump into test database via container '${PG_CONTAINER}'..."
    docker exec -i -e PG_RESTORE_URL="${CONTAINER_RESTORE_URL}" "${PG_CONTAINER}" \
      sh -c 'exec pg_restore --clean --if-exists --no-owner --no-acl -d "$PG_RESTORE_URL"' \
      < "${WORKDIR}/database.dump"
    echo "[restore-test] Running sanity row-count checks on restored tables..."
    docker exec -i -e PG_RESTORE_URL="${CONTAINER_RESTORE_URL}" "${PG_CONTAINER}" \
      sh -c 'exec psql "$PG_RESTORE_URL" -v ON_ERROR_STOP=1' \
      <<<"${SANITY_SQL}"
  else
    command -v psql >/dev/null 2>&1 || { echo "[restore-test] psql not found" >&2; exit 1; }
    echo "[restore-test] Restoring dump into test database..."
    pg_restore --clean --if-exists --no-owner --no-acl -d "${RESTORE_TEST_DATABASE_URL}" "${WORKDIR}/database.dump"
    echo "[restore-test] Running sanity row-count checks on restored tables..."
    psql "${RESTORE_TEST_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "${SANITY_SQL}"
  fi
  echo "[restore-test] Full database restore completed."
fi

echo "[restore-test] Drill succeeded."
