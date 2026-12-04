#!/bin/sh
# Fails if one git dependency is pinned to two commits: every `.git(...)`
# dependency in the manifests of packages/ and examples/ is read, and a URL
# named with more than one `rev:` is reported with where each is. How CI keeps
# examples/ui-window's Anbu the one platform-ui is built against (#94).
#
#     tools/pins.sh
set -u

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root" || exit 2

# "<url> <rev> <manifest>", one a pin.
pins=$(grep -o '\.git("[^"]*", *"[^"]*", *rev: *"[^"]*")' packages/*/package.sb examples/*/package.sb 2>/dev/null \
    | sed -E 's/^([^:]*):\.git\("[^"]*", *"([^"]*)", *rev: *"([^"]*)"\)$/\2 \3 \1/')

if [ -z "$pins" ]; then
    echo "no pinned git dependencies found"
    exit 0
fi

# The URLs pinned to more than one commit.
split=$(printf '%s\n' "$pins" | awk '{ print $1, $2 }' | sort -u | awk '{ print $1 }' | uniq -d)

if [ -n "$split" ]; then
    for url in $split; do
        echo "::error::$url is pinned to more than one commit:"
        printf '%s\n' "$pins" | awk -v url="$url" '$1 == url { print "  " $2 "  " $3 }'
    done

    exit 1
fi

printf '%s\n' "$pins" | awk '{ print $1 " @ " $2 "  (" $3 ")" }'
