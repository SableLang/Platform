#!/bin/sh
# Starts weston's headless Wayland compositor on a CI runner, as
# $RUNNER_TEMP/xdg/wayland-ci, and waits until it answers. Its log is
# $RUNNER_TEMP/server.log.
set -e
export XDG_RUNTIME_DIR="$RUNNER_TEMP/xdg"
mkdir -p "$XDG_RUNTIME_DIR"
chmod 700 "$XDG_RUNTIME_DIR"
nohup weston --backend=headless --socket=wayland-ci --idle-time=0 > "$RUNNER_TEMP/server.log" 2>&1 &
for _ in $(seq 1 50); do
    if [ -S "$XDG_RUNTIME_DIR/wayland-ci" ]; then
        exit 0
    fi

    sleep 0.2
done

echo "weston did not start:" >&2
cat "$RUNNER_TEMP/server.log" >&2
exit 1
