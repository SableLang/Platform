#!/bin/sh
# Prints the threads of macOS's reports of programs that crashed (a signal, not
# a trap a test expects) in the last hour, or in as many minutes as are given:
# what a test that ended with "exit status 139" was doing, which its output
# does not say.
#
#     tools/crash-reports.sh [minutes]
#
# The system writes a report a few seconds after the crash, and reports of one
# kind up to a limit, so there may be none.
set -eu
reports="$HOME/Library/Logs/DiagnosticReports"
[ -d "$reports" ] || exit 0
find "$reports" -name '*.ips' -mmin "-${1:-60}" -print | sort | while IFS= read -r report; do
    python3 -I - "$report" <<'PYTHON'
import json, sys

with open(sys.argv[1], errors="replace") as file:
    file.readline()
    try:
        said = json.load(file)
    except ValueError:
        sys.exit(0)

exception = said.get("exception", {})
if exception.get("signal") not in ("SIGSEGV", "SIGBUS"):
    sys.exit(0)

images = said.get("usedImages", [])


def line(frame):
    index = frame.get("imageIndex", -1)
    image = images[index].get("name", "?") if 0 <= index < len(images) else "?"
    return f"    {image}  {frame.get('symbol', hex(frame.get('imageOffset', 0)))} + {frame.get('symbolLocation', 0)}"


print(f"\n== {said.get('procName')}: {exception.get('signal')} {exception.get('subtype', '')}")
for number, thread in enumerate(said.get("threads", [])):
    crashed = thread.get("triggered", False)
    print(f"  thread {number} {thread.get('name', '')}{' CRASHED' if crashed else ''}")
    for frame in thread.get("frames", [])[: 40 if crashed else 12]:
        print(line(frame))
PYTHON
done
