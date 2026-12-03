#!/bin/sh
# Runs a sable command in every member of the workspace, one after another,
# and fails if any member failed — after running all of them, so one failure
# does not hide what the others answered.
#
#     tools/each.sh test
#     SABLE_GENERICS=unspecialised tools/each.sh test
#     tools/each.sh test --doc
#
# It exists because 'sable test' at the workspace root tests only the first
# member and reports success (sable 0.7.0, Rikarin/Sable#488, SableLang/Platform#20),
# while 'sable check' and 'sable fmt' do cover every member. SABLE may name the sable to run (default: the one on
# the path).
set -u

root=$(cd "$(dirname "$0")/.." && pwd)
sable=${SABLE:-sable}
failed=""

# Homebrew's Vulkan validation layer loads only under a manifest of our own
# (tools/vulkan-layer-path.sh); graphics-vulkan's tests fail without it.
layers=$("$root/tools/vulkan-layer-path.sh")
if [ -n "$layers" ]; then
    VK_LAYER_PATH=$layers
    export VK_LAYER_PATH
fi

# 'sable test --doc' runs the doc examples of every file of the program, a
# dependency's too, and from the member's directory: a git dependency's
# examples that read their own repository's files (Anbu's fonts) fail there.
# So a --doc run is cut to the member's own files; each dependency in this
# workspace runs its examples as a member of its own. (SableLang/Platform#38,
# waiting on Rikarin/Sable#500.)
doc=""
for argument in "$@"; do
    if [ "$argument" = "--doc" ]; then
        doc=1
    fi
done

for manifest in "$root"/packages/*/package.sb; do
    member=$(dirname "$manifest")
    name=${member#"$root"/}
    printf '\n== %s: sable %s\n' "$name" "$*"
    if [ -n "$doc" ]; then
        if ! (cd "$member" && "$sable" "$@" --filter "file:*$name/*"); then
            failed="$failed $name"
        fi
    elif ! (cd "$member" && "$sable" "$@"); then
        failed="$failed $name"
    fi
done

if [ -n "$failed" ]; then
    printf '\nfailed in:%s\n' "$failed" >&2
    exit 1
fi
