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
# failure too: the run that should have written it did not.
set -u

if [ $# -lt 2 ]; then
    echo "usage: $0 <allowed-pattern> <records.jsonl>..." >&2
    exit 2
fi

allowed=$1
shift
status=0
for records in "$@"; do
    if [ ! -f "$records" ]; then
        echo "::error::no test records at $records"
        status=1
    fi
done

if [ $status -ne 0 ]; then
    exit $status
fi

skipped=$(jq -r 'select(.event == "finished" and .outcome == "skipped") | "\(.name): \(.reason // .message // "")"' "$@" | sort -u)
if [ -n "$skipped" ]; then
    echo "skipped:"
    printf '%s\n' "$skipped"
fi

if [ -z "$allowed" ]; then
    unexpected=$skipped
else
    unexpected=$(printf '%s\n' "$skipped" | grep -v '^$' | grep -Ev "$allowed")
fi

if [ -n "$unexpected" ]; then
    echo "::error::tests skipped on the job that has what they need:"
    printf '%s\n' "$unexpected"
    exit 1
fi
