#!/bin/sh
# Fails where a generated file is not what its script writes: what each
# generate script does given `check`.
#
#     tools/check-generated.sh packages/webgpu/generate.sh packages/webgpu/src/WebGPU.sb
#
# The script is run in a copy of the repository's sources, as they are now,
# so that nothing here is written; it is given the environment, and so where
# its headers are. A script with an argument of its own is given with it, as
# one word. What differs is printed, the start of it, and each line the script
# begins with `note: `.
set -eu
cd "$(dirname "$0")/.."
script=$1
shift

copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
git ls-files -z --cached --others --exclude-standard | tar --null -T - -cf - | tar -xf - -C "$copy"

# Split: the script, and its argument.
# shellcheck disable=SC2086
if ! (cd "$copy" && sh $script) > "$copy.log" 2>&1; then
    cat "$copy.log" >&2
    rm -f "$copy.log"
    echo "$script failed" >&2
    exit 1
fi
# Which SDK it is made from, where that is another than it was (apple-sdk.sh).
grep "^note: " "$copy.log" >&2 || true
rm -f "$copy.log"

wrong=0
for file in "$@"; do
    if ! diff -u "$file" "$copy/$file" > "$copy/difference"; then
        head -n 60 "$copy/difference"
        echo "$file is not what $script writes: run it, and commit what it changes" >&2
        wrong=1
    fi
done
exit "$wrong"
