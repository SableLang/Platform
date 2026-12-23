#!/bin/bash
# Runs a command in at most 13 GB of memory on a Linux runner, what it needs
# past that going to swap (tools/swap.sh); elsewhere it only runs it. The
# compiler takes about 25 GB for platform-ui's tests there. Left to fill the
# runner's 16 GB, it leaves none for the agent that speaks to GitHub, which
# then takes the runner for lost and fails the job, with no log.
#
#     tools/capped.sh sable test
#
# A control group and not 'ulimit -v', which counts what is only reserved.
set -euo pipefail
if [ "$(uname)" = Linux ]; then
    group=/sys/fs/cgroup/platform-capped
    sudo mkdir -p "$group"
    echo "${PLATFORM_MEMORY_CAP:-13G}" | sudo tee "$group/memory.max" > /dev/null
    echo $$ | sudo tee "$group/cgroup.procs" > /dev/null
fi
exec "$@"
