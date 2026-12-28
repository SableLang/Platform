#!/bin/sh
# Lists every skipped test in the given 'sable test --json' records, and fails
# if any was skipped for a reason the pattern does not allow: how a CI job
# requires the tests its runner has the driver or the display for.
#
#     tools/skips.sh 'has no ray tracing|a Metal surface is macOS'\''s' "$RUNNER_TEMP"/vulkan-*.jsonl
#     tools/skips.sh '' "$RUNNER_TEMP"/opengl-*.jsonl     # no skip at all
#
# The pattern is an extended regular expression matched against
# "<test>: <reason>"; an empty one allows nothing. A file that is missing is a
# failure too: the run that should have written it did not. On a pull request
# ($AFFECTED set, see ci.yml) a run whose change reaches none of its tests
# writes no records, so there a missing file is a selection of nothing.
#
# Records in which no test finished are a failure as well, but there: the filter
# the job names matches nothing. With --passed before the pattern, a test has
# to have passed in each, for a job of one test that is there to be run.
#
# It exits 1 for a skip that is not allowed and for missing records, and 2
# where it cannot tell: records that are not whole (a run ends its own with an
# "testRunEnded" event), no jq, or a pattern grep does not take.
set -u

needed='.type == "testFinished"'
if [ "${1:-}" = --passed ]; then
    needed='.type == "testFinished" and .outcome == "passed"'
    shift
fi

if [ $# -lt 2 ]; then
    echo "usage: $0 [--passed] <allowed-pattern> <records.jsonl>..." >&2
    exit 2
fi

allowed=$1
shift

# grep answers 1 where nothing matches, and 2 where it cannot look.
printf '\n' | grep -Eq -- "$allowed"
if [ $? -gt 1 ]; then
    echo "::error::not a pattern grep takes: $allowed"
    exit 2
fi

if ! command -v jq > /dev/null; then
    echo "::error::jq is not installed, so no test records can be read"
    exit 2
fi

status=0
skipped=""
for records in "$@"; do
    if [ -f "$records" ]; then
        if ! jq -e -s 'any(.[]; .type == "testRunEnded")' "$records" > /dev/null; then
            echo "::error::the test records at $records are not whole"
            exit 2
        fi

        if [ -z "${AFFECTED:-}" ] && ! jq -e -s "any(.[]; $needed)" "$records" > /dev/null; then
            echo "::error::no test ran, or none passed that had to, in $records"
            status=1
        fi

        if ! found=$(jq -r 'select(.type == "testFinished" and .outcome == "skipped") | "\(.name): \(.reason // .message // "")"' "$records"); then
            echo "::error::the test records at $records could not be read"
            exit 2
        fi

        skipped=$(printf '%s\n%s\n' "$skipped" "$found")
    elif [ -n "${AFFECTED:-}" ]; then
        echo "no test records at $records: the change reaches none of its tests"
    else
        echo "::error::no test records at $records"
        status=1
    fi
done

if [ $status -ne 0 ]; then
    exit $status
fi

skipped=$(printf '%s\n' "$skipped" | sed '/^$/d' | sort -u)
if [ -z "$skipped" ]; then
    exit 0
fi

echo "skipped:"
printf '%s\n' "$skipped"
if [ -z "$allowed" ]; then
    unexpected=$skipped
else
    unexpected=$(printf '%s\n' "$skipped" | grep -Ev -- "$allowed")
    if [ $? -gt 1 ]; then
        echo "::error::the skipped tests could not be matched against: $allowed"
        exit 2
    fi
fi

if [ -n "$unexpected" ]; then
    echo "::error::tests skipped on the job that has what they need:"
    printf '%s\n' "$unexpected"
    exit 1
fi
