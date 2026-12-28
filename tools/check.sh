#!/usr/bin/env bash
# Safety check, run in parallel (about 2 minutes instead of 7+).  bash tools/check.sh
# Needs Node + playwright (npm i playwright && npx playwright install chromium).
cd "$(dirname "$0")" || exit 1
T=$(mktemp -d); fail=0
run() { local n=$1; shift; ( "$@" >"$T/$n.out" 2>&1; echo $? >"$T/$n.rc" ) & }
run smoke node smoke.js
run boot node boot.js
run esttag node est-tag.js
run two node two-devices.js
run pause node pause.js
run score node scorecard.js
run dedupe node dedupe.js
run dupes node dupes.js
run extract node extractjson.js
for vp in 360x740 390x844 412x800 412x860 412x915; do run "vp$vp" env VP=$vp node screens.js; done
wait
tail -1 "$T/dupes.out"; [ "$(cat "$T/dupes.rc")" = 0 ] || { echo "DUPLICATE NAMES FAILED"; fail=1; }
tail -4 "$T/smoke.out"; grep -q "^errors \[\]$" "$T/smoke.out" || { echo "SMOKE FAILED"; fail=1; }
tail -3 "$T/boot.out"; grep -q "errors \[\]" "$T/boot.out" || { echo "BOOT FAILED"; fail=1; }
cat "$T/esttag.out"; grep -q "Burrito | .* · est\." "$T/esttag.out" || { echo "EST TAG FAILED"; fail=1; }
tail -12 "$T/two.out"; [ "$(cat "$T/two.rc")" = 0 ] || fail=1
for n in pause score dedupe; do tail -3 "$T/$n.out"; grep -q FAIL "$T/$n.out" && { echo "$n FAILED"; fail=1; }; [ "$(cat "$T/$n.rc")" = 0 ] || { echo "$n CRASHED"; fail=1; }; done
tail -3 "$T/extract.out"; grep -qE "FAIL|THROW" "$T/extract.out" && { echo "EXTRACTJSON FAILED"; fail=1; }
for vp in 360x740 390x844 412x800 412x860 412x915; do
  echo "$vp: $(tail -1 "$T/vp$vp.out")"
  if ! grep -q "SCREENS OK" "$T/vp$vp.out"; then
    # Twelve browsers at once on a small machine can make a timing-based check miss; run the failing size once more on its own.
    echo "  retrying $vp alone"; VP=$vp node screens.js >"$T/vp$vp.out" 2>&1
  fi
  grep -q "SCREENS OK" "$T/vp$vp.out" || { grep -E "FAIL|   " "$T/vp$vp.out"; echo "SCREENS FAILED at $vp"; fail=1; }
done
[ $fail = 0 ] && echo "ALL CHECKS PASSED" || { echo "CHECKS FAILED"; exit 1; }
