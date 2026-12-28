#!/bin/sh
# The cases of tools/skips.sh, on records written here: what it passes, what it
# fails (1) and what it cannot tell (2). Prints each that is not as it should be.
#
#     tools/skips-test.sh
set -u
here=$(cd "$(dirname "$0")" && pwd)
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
unset AFFECTED
failed=0

ended='{"type":"testRunEnded"}'
passed='{"type":"testFinished","name":"A.a","outcome":"passed"}'
skipped='{"type":"testFinished","name":"A.b","outcome":"skipped","reason":"no driver"}'

printf '%s\n' "$ended" > "$folder/empty"
printf '%s\n' "$passed" > "$folder/cut"
printf '%s\n' "$passed" "$ended" > "$folder/passed"
printf '%s\n' "$skipped" "$ended" > "$folder/skipped"
printf '%s\n' "$passed" "$skipped" "$ended" > "$folder/both"

# want <status> <what> <arguments>...
want() {
    wanted=$1
    what=$2
    shift 2
    "$here/skips.sh" "$@" > "$folder/out" 2>&1
    got=$?
    if [ $got -ne "$wanted" ]; then
        echo "$what: $got and not $wanted"
        sed 's/^/    /; s/::error::/error: /' "$folder/out"
        failed=1
    fi
}

want 0 "every test passed" '' "$folder/passed"
want 1 "a skip that is not allowed" '' "$folder/both"
want 0 "a skip that is allowed" 'no driver' "$folder/both"
want 1 "no test ran" '' "$folder/empty"
want 1 "none ran in one of two" '' "$folder/passed" "$folder/empty"
want 1 "no records" '' "$folder/nothing"
want 2 "records that are not whole" '' "$folder/cut"
want 2 "a pattern grep does not take" '(' "$folder/passed"
want 0 "one had to pass, and did" --passed 'no driver' "$folder/both"
want 1 "one had to pass, and was skipped" --passed 'no driver' "$folder/skipped"

AFFECTED="--affected origin/master"
export AFFECTED
want 0 "a pull request that reaches none of the tests" '' "$folder/empty" "$folder/nothing"
want 1 "a pull request's skip that is not allowed" '' "$folder/skipped"

exit $failed
