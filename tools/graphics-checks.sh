#!/bin/sh
# Fails where a check of Platform.Graphics.Testing is not in the list its index
# file has, which whoever adds a graphics backend reads, or the list has one
# that is not there.
#
#     tools/graphics-checks.sh
set -eu
cd "$(dirname "$0")/../packages/platform/src/Graphics.Testing"
found=$(mktemp)
listed=$(mktemp)
trap 'rm -f "$found" "$listed"' EXIT
sed -nE 's/^public (final )?(struct|enum|union|class|protocol) ([A-Za-z]+).*/\3/p' ./*.sb | sort > "$found"
sed -nE 's,^// - ([A-Za-z]+):.*,\1,p' Testing.sb | sort > "$listed"
if ! diff "$found" "$listed" > /dev/null; then
    echo "The list in packages/platform/src/Graphics.Testing/Testing.sb is not the checks there are:" >&2
    comm -23 "$found" "$listed" | sed 's/^/    it lacks /' >&2
    comm -13 "$found" "$listed" | sed 's/^/    there is no /' >&2
    exit 1
fi
