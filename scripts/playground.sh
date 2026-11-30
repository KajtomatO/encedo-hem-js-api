#!/usr/bin/env bash
# A fresh local virtual HEM (https://github.com/encedo/hem-playground) for the live
# suites, on this machine's loopback only, at the commit of scripts/hem-playground.pin.
#
#   scripts/playground.sh up      clone or fetch into tmp/hem-playground, check out the pin,
#                                 generate .env, refuse non-loopback ports, build, start,
#                                 wait for the module, export Caddy's root (as `root`)
#   scripts/playground.sh root    copy Caddy's local root CA to tmp/playground/caddy-root.crt
#   scripts/playground.sh status  containers, URL and the module's version
#   scripts/playground.sh reset   a fresh module without a new root (delete its Redis key,
#                                 restart the app)
#   scripts/playground.sh down    stop, remove containers and volumes, delete .env, the
#                                 attestation key, the root and the passphrase files
#   scripts/playground.sh digests the project's images: id and registry digests, and the
#                                 app's base image as the last build resolved it
#
# The module is https://test.localhost:<port> (chosen by the TLS server name). The
# Compose project is `hem-js` (own containers and volumes); its Caddy is published
# on 127.0.0.1 and [::1] only, port EHEM_PLAYGROUND_PORT (default 18443), so another
# playground stack (for example one on 127.0.0.1:443) can run beside it and is never
# stopped or reused. Docker is run directly, or through `sg docker -c` when the user
# is not in the docker group.
#
#   EHEM_PLAYGROUND_PORT    published HTTPS port (default 18443); 443 gives https://test.localhost
#   EHEM_PLAYGROUND_LOOPBACK  both (default: 127.0.0.1 and [::1]) or 127.0.0.1 (the CI live job,
#                           REQ-BUILD-008: published on 127.0.0.1 only, and the port check
#                           admits nothing else)
#   EHEM_PLAYGROUND_SOURCE  where to clone from (default https://github.com/encedo/hem-playground);
#                           a local clone may be named instead: its manager submodule and
#                           the manager's sdk submodule are then fetched from it as well
#
# implements: REQ-TEST-007 — fresh module per run: pinned checkout, own Compose project, fresh
#   volumes, loopback-only ports, root exported to a git-ignored file, removed with its volumes.
# implements: REQ-TEST-015 — the commit comes from scripts/hem-playground.pin only; a pin that is
#   not 40 hex characters is refused, and a checked-out HEAD that differs from it stops the script.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
PIN_FILE="$ROOT/scripts/hem-playground.pin"
OVERRIDE="$ROOT/scripts/playground.compose.yaml"
PORTS_CHECK="$ROOT/scripts/compose-ports-check.mjs"
PG="$ROOT/tmp/hem-playground"
STATE="$ROOT/tmp/playground"
PROJECT=hem-js
PORT="${EHEM_PLAYGROUND_PORT:-18443}"
SOURCE="${EHEM_PLAYGROUND_SOURCE:-https://github.com/encedo/hem-playground}"
URL="https://test.localhost:$PORT"
[[ "$PORT" == 443 ]] && URL="https://test.localhost"
ROOT_CRT="$STATE/caddy-root.crt"
BUILD_LOG="$STATE/build.log"

log() { printf '[playground] %s %s\n' "$(date -u +%H:%M:%SZ)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

[[ "$PORT" =~ ^[0-9]{1,5}$ ]] && (( PORT > 0 && PORT < 65536 )) || die "EHEM_PLAYGROUND_PORT must be a port number, not '$PORT'"

# Which loopback addresses Caddy is published on, and which ones the port check admits.
case "${EHEM_PLAYGROUND_LOOPBACK:-both}" in
  both) PORTS_ONLY=() ;;
  127.0.0.1) OVERRIDE="$ROOT/scripts/playground.compose.ipv4.yaml"; PORTS_ONLY=(--only 127.0.0.1) ;;
  *) die "EHEM_PLAYGROUND_LOOPBACK must be both or 127.0.0.1, not '${EHEM_PLAYGROUND_LOOPBACK}'" ;;
esac

# The pinned commit: the first word of the first line, 40 lowercase hex; a tag may follow it.
read_pin() {
  [[ -f "$PIN_FILE" ]] || die "no pin file $PIN_FILE"
  local commit tag
  read -r commit tag < "$PIN_FILE" || true
  [[ "${commit:-}" =~ ^[0-9a-f]{40}$ ]] || die "the pin in scripts/hem-playground.pin must be a full 40-hex commit, not '${commit:-}'"
  PIN="$commit"
  PIN_TAG="${tag:-}"
}

# docker, or `sg docker -c` when this user may not talk to the daemon directly.
DOCKER_VIA=""
docker_run() {
  if [[ -z "$DOCKER_VIA" ]]; then
    if docker info >/dev/null 2>&1; then DOCKER_VIA=direct
    elif command -v sg >/dev/null 2>&1 && sg docker -c 'docker info' >/dev/null 2>&1; then DOCKER_VIA=sg
    else die "docker is not usable (neither directly nor through sg docker)"; fi
  fi
  if [[ "$DOCKER_VIA" == direct ]]; then
    env EHEM_PLAYGROUND_PORT="$PORT" docker "$@"
  else
    sg docker -c "$(printf '%q ' env EHEM_PLAYGROUND_PORT="$PORT" docker "$@")"
  fi
}

# docker compose of this project only: hem-playground's compose.yaml plus this repository's override.
dc() {
  docker_run compose --project-name "$PROJECT" --project-directory "$PG" -f "$PG/compose.yaml" -f "$OVERRIDE" "$@"
}

# Compose refuses to read the model without the env_file the app names.
ensure_env_file() { [[ -f "$PG/.env" ]] || (umask 077 && : > "$PG/.env"); }

containers_of_project() { docker_run ps -aq --filter "label=com.docker.compose.project=$PROJECT"; }
volumes_of_project() { docker_run volume ls -q --filter "label=com.docker.compose.project=$PROJECT"; }

# Refuse when anything but this project already publishes or listens on the port.
check_port_free() {
  local line holders=""
  while IFS= read -r line; do
    [[ -z "$line" ]] && continue
    holders+="${line}; "
  done < <(docker_run ps --format '{{.Label "com.docker.compose.project"}}|{{.Names}}|{{.Ports}}' | grep -E "[:\]]$PORT->" || true)
  [[ -z "$holders" ]] || die "port $PORT is already published by: $holders(never stopped from here; choose EHEM_PLAYGROUND_PORT)"
  if command -v ss >/dev/null 2>&1 && ss -Hltn "sport = :$PORT" | grep -q .; then
    die "something on this machine already listens on port $PORT (choose EHEM_PLAYGROUND_PORT)"
  fi
}

checkout() {
  read_pin
  mkdir -p "$ROOT/tmp"
  if [[ ! -d "$PG/.git" ]]; then
    log "cloning $SOURCE into tmp/hem-playground"
    git clone -q --no-checkout "$SOURCE" "$PG"
  else
    git -C "$PG" remote set-url origin "$SOURCE"
    git -C "$PG" cat-file -e "$PIN^{commit}" 2>/dev/null || { log "fetching $SOURCE"; git -C "$PG" fetch -q origin; }
  fi
  git -C "$PG" -c advice.detachedHead=false checkout -q --force --detach "$PIN"
  local head
  head=$(git -C "$PG" rev-parse HEAD)
  [[ "$head" == "$PIN" ]] || die "checked-out HEAD $head differs from the pin $PIN"
  if [[ -d "$SOURCE" ]]; then
    # A local clone as the source: its submodule checkouts are the fetch sources (no network).
    local src
    src=$(cd "$SOURCE" && pwd)
    git -C "$PG" submodule init manager >/dev/null
    git -C "$PG" config submodule.manager.url "$src/manager"
    git -C "$PG" -c protocol.file.allow=always submodule update -q --checkout manager
    git -C "$PG/manager" submodule init sdk >/dev/null
    git -C "$PG/manager" config submodule.sdk.url "$src/manager/sdk"
    git -C "$PG/manager" -c protocol.file.allow=always submodule update -q --checkout sdk
  else
    # Only manager/ (with its sdk) goes into the image. .gitmodules names SSH URLs; both are public over HTTPS.
    git -C "$PG" submodule sync -q --recursive manager
    git -C "$PG" -c url."https://github.com/".insteadOf="git@github.com:" -c protocol.file.allow=never \
      submodule update -q --init --recursive manager
  fi
  log "hem-playground commit $head${PIN_TAG:+ (tag $PIN_TAG)} $(git -C "$PG" log -1 --format='%cs %s')"
  log "submodules: manager $(git -C "$PG/manager" rev-parse HEAD), manager/sdk $(git -C "$PG/manager/sdk" rev-parse HEAD)"
}

write_env() {
  mkdir -p "$STATE"
  chmod 700 "$STATE"
  (
    umask 077
    # An attestation key and a two-day self-signed certificate, so attestation returns a certificate.
    openssl ecparam -name prime256v1 -genkey -noout -out "$STATE/att.key" 2>/dev/null
    openssl req -new -x509 -key "$STATE/att.key" -days 2 -sha256 \
      -subj "/CN=hem-playground local attestation (test only)" -out "$STATE/att.crt" 2>/dev/null
    {
      echo "SESSION_SECRET=$(openssl rand -hex 32)"
      echo "PG_DATA_KEY=$(openssl rand -base64 32)"
      echo "PG_ATT_KEY=$(openssl pkcs8 -topk8 -nocrypt -in "$STATE/att.key" | base64 -w0)"
      echo "PG_ATT_CERT=$(base64 -w0 "$STATE/att.crt")"
    } > "$PG/.env"
  )
  log "generated .env (session secret, data key, attestation pair)"
}

wait_ready() {
  local code="" i
  for (( i = 0; i < 120; i++ )); do
    code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 3 "$URL/api/system/version" || true)
    [[ "$code" == 200 ]] && return 0
    sleep 0.5
  done
  dc ps >&2 || true
  die "the module did not answer $URL/api/system/version with 200 within 60 s (last: ${code:-none})"
}

export_root() {
  mkdir -p "$STATE"
  chmod 700 "$STATE"
  rm -f "$ROOT_CRT"
  dc cp caddy:/data/caddy/pki/authorities/local/root.crt "$ROOT_CRT" >/dev/null 2>&1 || die "could not copy Caddy's root CA out of the caddy container"
  log "Caddy root $(openssl x509 -in "$ROOT_CRT" -noout -fingerprint -sha256 | sed 's/^.*=//') -> tmp/playground/caddy-root.crt"
  local version
  version=$(curl -sS --cacert "$ROOT_CRT" --max-time 5 "$URL/api/system/version") || die "the module does not verify against the exported root"
  log "module $URL verified against the root: $(printf '%s' "$version" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const v=JSON.parse(s);process.stdout.write(`fwv ${JSON.stringify(v.fwv)} hwv ${JSON.stringify(v.hwv)}`)})')"
}

cmd_up() {
  read_pin
  [[ -z "$(containers_of_project)" ]] || die "the $PROJECT stack already exists; run scripts/playground.sh down first (a run needs a fresh module)"
  check_port_free
  checkout
  if [[ -n "$(volumes_of_project)" ]]; then
    log "removing volumes left by an earlier $PROJECT run"
    ensure_env_file
    dc down -v -t 1 --remove-orphans >/dev/null 2>&1 || true
  fi
  write_env
  dc config --format json | node "$PORTS_CHECK" "${PORTS_ONLY[@]}" >&2 || die "refused to start: see the published ports above"
  log "building app, pulling redis and caddy"
  dc --progress plain build app > "$BUILD_LOG" 2>&1 || { tail -n 40 "$BUILD_LOG" >&2; die "building the app image failed (log: tmp/playground/build.log)"; }
  log "app base: $(app_base)"
  dc pull -q redis caddy >&2 || log "pull failed; using the local images"
  local upout
  upout=$(dc up -d 2>&1) || { printf '%s\n' "$upout" >&2; die "compose up failed"; }
  wait_ready
  export_root
  log "images: $(dc images --format json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const a=JSON.parse(s);process.stdout.write(a.map(i=>`${i.Repository}:${i.Tag} ${String(i.ID).slice(0,19)}`).join(", "))}catch{process.stdout.write("(unknown)")}})')"
  log "up: $URL (Compose project $PROJECT)"
}

# The app's base image as the last build resolved it (the FROM line of the plain build log).
app_base() {
  local line
  line=$(grep -oE 'FROM [^ ]+@sha256:[0-9a-f]{64}' "$BUILD_LOG" 2>/dev/null | tail -1 || true)
  if [[ -n "$line" ]]; then printf '%s\n' "${line#FROM }"; else printf '(not in the build log)\n'; fi
}

cmd_root() { export_root; }

cmd_digests() {
  [[ -d "$PG" ]] || die "no hem-playground checkout in tmp/hem-playground"
  ensure_env_file
  local image line
  for image in $(dc config --images | sort -u); do
    if line=$(docker_run image inspect --format "$image id {{.Id}} digests {{json .RepoDigests}}" "$image" 2>/dev/null); then
      printf '%s\n' "$line"
    else
      printf '%s (not present)\n' "$image"
    fi
  done
  printf 'app base %s\n' "$(app_base)"
}

cmd_status() {
  ensure_env_file
  dc ps >&2
  log "URL $URL"
  if [[ -f "$ROOT_CRT" ]]; then
    curl -sS --cacert "$ROOT_CRT" --max-time 5 "$URL/api/system/version" >&2 && echo >&2 || true
  fi
}

cmd_reset() {
  ensure_env_file
  [[ -n "$(containers_of_project)" ]] || die "the $PROJECT stack is not up"
  log "deleting module test from Redis and restarting the app (a fresh module; Caddy's root is kept)"
  dc exec -T redis redis-cli DEL test >/dev/null
  dc restart -t 1 app >/dev/null 2>&1
  wait_ready
  log "reset: $URL is a fresh module"
}

cmd_down() {
  if [[ -d "$PG" ]]; then
    ensure_env_file
    dc down -v -t 1 --remove-orphans >/dev/null 2>&1 || log "compose down reported an error"
  fi
  rm -f "$PG/.env" "$STATE/att.key" "$STATE/att.crt" "$ROOT_CRT" "$STATE"/*.pass "$BUILD_LOG"
  local left_c left_v
  left_c=$(containers_of_project | tr '\n' ' ')
  left_v=$(volumes_of_project | tr '\n' ' ')
  [[ -z "${left_c// }" && -z "${left_v// }" ]] || die "left behind: containers [$left_c] volumes [$left_v]"
  log "down: no container and no volume of project $PROJECT left; .env, attestation key, root and passphrase files removed"
}

case "${1:-}" in
  up) cmd_up ;;
  down) cmd_down ;;
  reset) cmd_reset ;;
  root) cmd_root ;;
  status) cmd_status ;;
  digests) cmd_digests ;;
  url) printf '%s\n' "$URL" ;;
  pin) read_pin; printf '%s\n' "$PIN" ;;
  *) sed -n '2,31p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
esac
