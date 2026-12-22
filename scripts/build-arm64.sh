#!/usr/bin/env bash
# Both CI phases use the same tracked source snapshot and BuildKit builder.
set -euo pipefail

docker buildx build --platform linux/arm64 -f "$RUNNER_TEMP/source/Dockerfile.coolify" \
  --cache-from type=gha,scope=fazenda-arm64,version=2 \
  --build-arg CI_TYPECHECKED=1 \
  --build-arg NEXT_PUBLIC_GA_MEASUREMENT_ID="${GA_ID:-G-787S9H9HV7}" \
  --label "org.opencontainers.image.source=$GITHUB_SERVER_URL/$GITHUB_REPOSITORY" \
  --label "org.opencontainers.image.revision=$GITHUB_SHA" \
  -t "ghcr.io/$GITHUB_REPOSITORY:$GITHUB_SHA" "$@" "$RUNNER_TEMP/source"
