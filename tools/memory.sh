#!/bin/bash
# Writes the memory a Linux runner has in use to the file given, every 20
# seconds until the job ends, with the three largest processes: the time, the
# memory and the swap used in MB, then each process's MB and name. Started in
# the background, it says what a build that a runner did not survive takes,
# from the jobs that did.
#
#     tools/memory.sh "$RUNNER_TEMP/memory.log" &
set -euo pipefail
while true; do
    used=$(free -m | awk '/^Mem:/ { m = $3 } /^Swap:/ { s = $3 } END { print m, s }')
    largest=$(ps -eo rss=,comm= --sort=-rss | awk 'NR <= 3 { printf "  %d %s", $1 / 1024, $2 }')
    echo "$(date +%T) $used$largest"
    sleep 20
done > "$1" 2>&1
