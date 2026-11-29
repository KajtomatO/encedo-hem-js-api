#!/usr/bin/env bash
# The whole live run on this machine, unattended: per policy leg a fresh local
# virtual HEM (scripts/playground.sh), generated passphrases, the init helper
# (then once more, which must refuse the initialised module), the integration suite, the disposable suite, a leak check of the run's logs for
# both passphrases, and the module torn down again.
#
#   npm run live:local -- [--policy none|all|both] [--print-env]
#
#   --policy    none (policy []), all (raw_ecdh_enabled, pubkey_in_search,
#               pubkey_in_list) or both (two fresh modules in turn; default)
#   --print-env print the environment each step would get (passphrases masked)
#               and exit without starting anything
#
# It starts from a clean environment: every inherited EHEM_*, VIRTUAL_* and
# NODE_EXTRA_CA_CERTS variable is removed first, and no hem.env is ever read, so
# the run cannot be aimed at another device by accident. Only the run's own
# variables are set again: EHEM_PLAYGROUND_PORT / EHEM_PLAYGROUND_SOURCE (kept
# from the caller: the port and clone source of scripts/playground.sh) and, per
# step, the EHEM_TEST_* variables of the run's module.
# Logs: tmp/playground/logs/<UTC time>/<leg>-<step>.log.
#
# implements: REQ-TEST-007 — clean environment, a fresh module per leg, removed after the run.
# implements: REQ-TEST-014 — one fresh module per policy leg.
# implements: REQ-TEST-012 — EHEM_TEST_DISPOSABLE=1 only for the init helper and the disposable suite.
# implements: REQ-BUILD-008 — generated passphrases in 0600 files, the fixed-string leak check.
set -uo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
STATE="$ROOT/tmp/playground"

POLICY=both
PRINT_ENV=0
while (( $# > 0 )); do
  case "$1" in
    --policy) POLICY="${2:-}"; shift 2 ;;
    --policy=*) POLICY="${1#--policy=}"; shift ;;
    --print-env) PRINT_ENV=1; shift ;;
    *) echo "usage: scripts/live-local.sh [--policy none|all|both] [--print-env]" >&2; exit 2 ;;
  esac
done
case "$POLICY" in
  none|all) LEGS=("$POLICY") ;;
  both) LEGS=(none all) ;;
  *) echo "--policy must be none, all or both, not '$POLICY'" >&2; exit 2 ;;
esac

# --- the clean environment ----------------------------------------------------
KEEP_PORT="${EHEM_PLAYGROUND_PORT:-18443}"
KEEP_SOURCE="${EHEM_PLAYGROUND_SOURCE:-}"
while IFS= read -r name; do
  case "$name" in EHEM_*|VIRTUAL_*|NODE_EXTRA_CA_CERTS) unset "$name" ;; esac
done < <(compgen -e)
export EHEM_PLAYGROUND_PORT="$KEEP_PORT"
[[ -n "$KEEP_SOURCE" ]] && export EHEM_PLAYGROUND_SOURCE="$KEEP_SOURCE"

URL=$("$ROOT/scripts/playground.sh" url)
CA="$STATE/caddy-root.crt"
USER_PASS="$STATE/user.pass"
MASTER_PASS="$STATE/master.pass"

# Run "$@" with the variables of one step: init, integration or disposable.
with_step_env() {
  local step=$1
  shift
  (
    export EHEM_TEST_URL="$URL" EHEM_TEST_CACERT="$CA" EHEM_TEST_PACE_MS=150
    if [[ "$PRINT_ENV" == 1 ]]; then
      export EHEM_TEST_PASSPHRASE='<generated>'
    else
      EHEM_TEST_PASSPHRASE=$(cat "$USER_PASS") && export EHEM_TEST_PASSPHRASE
    fi
    if [[ "$step" == init || "$step" == disposable ]]; then
      export EHEM_TEST_DISPOSABLE=1
      if [[ "$PRINT_ENV" == 1 ]]; then
        export EHEM_TEST_MASTER_PASSPHRASE='<generated>'
      else
        EHEM_TEST_MASTER_PASSPHRASE=$(cat "$MASTER_PASS") && export EHEM_TEST_MASTER_PASSPHRASE
      fi
    fi
    exec "$@"
  )
}

# The variables a step sees that could aim it at a device (passphrases masked).
print_step_env() {
  with_step_env "$1" env | grep -E '^(EHEM_|VIRTUAL_|NODE_EXTRA_CA_CERTS=)' | sed -E 's/^([A-Z_]*PASSPHRASE)=.*/\1=***/' | sort | sed "s/^/$1: /"
}

if [[ "$PRINT_ENV" == 1 ]]; then
  for step in init integration disposable; do print_step_env "$step"; done
  exit 0
fi

# --- the run --------------------------------------------------------------------
RUN_ID=$(date -u +%Y%m%dT%H%M%SZ)
LOGS="$STATE/logs/$RUN_ID"
mkdir -p "$LOGS"
chmod 700 "$STATE"
SUMMARY="$LOGS/summary.txt"
note() { printf '[live] %s %s\n' "$(date -u +%H:%M:%SZ)" "$*" | tee -a "$SUMMARY" >&2; }

UP=0
teardown() {
  if [[ "$UP" == 1 ]]; then
    "$ROOT/scripts/playground.sh" down 2>&1 | tee -a "$LOGS/${LEG:-run}-playground.log" >&2
    UP=0
  fi
}
trap 'teardown' EXIT
trap 'note "interrupted"; exit 130' INT TERM

# The counts of a Vitest log: its "Test Files" and "Tests" lines.
counts() { grep -E '^\s+(Test Files|Tests)\s' "$1" | sed -E 's/\x1b\[[0-9;]*m//g; s/^\s+//' | tr '\n' ' ' | sed 's/ *$//'; }

note "run $RUN_ID: legs ${LEGS[*]}, module $URL, logs tmp/playground/logs/$RUN_ID"
note "environment: no EHEM_*, VIRTUAL_* or NODE_EXTRA_CA_CERTS inherited; hem.env not read"
( cd "$ROOT" && npm run build ) > "$LOGS/build.log" 2>&1 || { note "npm run build failed (see build.log)"; exit 1; }

FAILED=0
for LEG in "${LEGS[@]}"; do
  leg_start=$(date +%s)
  note "=== leg $LEG"
  if ! "$ROOT/scripts/playground.sh" up > "$LOGS/$LEG-playground.log" 2>&1; then
    cat "$LOGS/$LEG-playground.log" >&2
    note "leg $LEG: playground up failed"
    UP=1; teardown; FAILED=1; continue
  fi
  UP=1
  grep -E 'hem-playground commit|submodules|Caddy root|verified against|images:' "$LOGS/$LEG-playground.log" | sed 's/^\[playground\] [0-9:Z]* //' | while IFS= read -r line; do note "leg $LEG: $line"; done
  (
    umask 077
    head -c 24 /dev/urandom | base64 | tr -d '\n=' > "$USER_PASS"
    head -c 24 /dev/urandom | base64 | tr -d '\n=' > "$MASTER_PASS"
  )

  init_rc=0
  ( cd "$ROOT" && with_step_env init node scripts/playground-init.mjs --policy "$LEG" ) > "$LOGS/$LEG-init.log" 2>&1 || init_rc=$?
  sed 's/^/  /' "$LOGS/$LEG-init.log" >&2
  note "leg $LEG: init helper exit $init_rc; $(grep -E 'policy read back' "$LOGS/$LEG-init.log" | sed 's/^\[init\] //')"

  # The helper again on the now initialised module: it must refuse (exit 1) before any init.
  reinit=skipped
  if [[ "$init_rc" == 0 ]]; then
    reinit_rc=0
    ( cd "$ROOT" && with_step_env init node scripts/playground-init.mjs --policy "$LEG" ) > "$LOGS/$LEG-reinit.log" 2>&1 || reinit_rc=$?
    if [[ "$reinit_rc" == 1 ]] && grep -q 'not a fresh module' "$LOGS/$LEG-reinit.log"; then reinit=refused; else reinit=FAILED; fi
    note "leg $LEG: init helper on the initialised module exit $reinit_rc ($reinit)"
  fi

  int_rc=skipped disp_rc=skipped
  if [[ "$init_rc" == 0 ]]; then
    int_rc=0
    ( cd "$ROOT" && with_step_env integration npm run test:integration ) > "$LOGS/$LEG-integration.log" 2>&1 || int_rc=$?
    note "leg $LEG: integration exit $int_rc — $(counts "$LOGS/$LEG-integration.log")"
    disp_rc=0
    ( cd "$ROOT" && with_step_env disposable npm run test:disposable ) > "$LOGS/$LEG-disposable.log" 2>&1 || disp_rc=$?
    note "leg $LEG: disposable exit $disp_rc — $(counts "$LOGS/$LEG-disposable.log")"
  fi

  leak=clean
  for log in "$LOGS"/"$LEG"-*.log; do
    if grep -qF -f "$USER_PASS" "$log" || grep -qF -f "$MASTER_PASS" "$log"; then
      leak=LEAK
      note "leg $LEG: LEAK — a passphrase appears in $(basename "$log")"
    fi
  done
  note "leg $LEG: leak check $leak ($(ls "$LOGS"/"$LEG"-*.log | wc -l) logs, both passphrases, fixed-string)"

  teardown
  grep -E '^\[playground\].*down:' "$LOGS/$LEG-playground.log" | tail -1 | sed 's/^\[playground\] [0-9:Z]* //' | while IFS= read -r line; do note "leg $LEG: $line"; done
  note "leg $LEG: $(( $(date +%s) - leg_start )) s"
  [[ "$init_rc" == 0 && "$reinit" == refused && "$int_rc" == 0 && "$disp_rc" == 0 && "$leak" == clean ]] || FAILED=1
done

note "run $RUN_ID: $([[ "$FAILED" == 0 ]] && echo PASSED || echo FAILED)"
exit "$FAILED"
