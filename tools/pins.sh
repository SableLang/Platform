#!/bin/sh
# Fails if one git dependency is pinned to two commits: every `.git(...)`
# dependency in the manifests of packages/ and examples/ is read, over one
# line or several, and a repository named with more than one `rev:` is
# reported with where each is. A URL names the same repository with and
# without `.git` or a slash at its end or `www.` before the host, and in
# capitals or not, so each is shown in small letters without them. A `.git(...)` with no `rev:`, or
# written so that it cannot be read here, fails too. How CI keeps
# examples/ui-window's Anbu the one platform-ui is built against (#94).
#
#     tools/pins.sh [<root>]
#
# <root> is another checkout to read, this one if not given.
set -u

root=${1:-$(cd "$(dirname "$0")/.." && pwd)}
cd "$root" || exit 2

# "<url> <rev> <manifest>", one a pin; and "unread <manifest> <text>" for a
# dependency that is not `.git("<name>", "<url>", rev: "<rev>")`. A line that
# is all comment is left out, and the rest is read as one, since a dependency
# may be written over several.
found=$(for manifest in packages/*/package.sb examples/*/package.sb; do
    [ -f "$manifest" ] || continue
    grep -v '^[[:space:]]*//' "$manifest" | tr '\r\n\t' '   ' | awk -v manifest="$manifest" '{
        while ((at = index($0, ".git(")) > 0) {
            $0 = substr($0, at)
            if (match($0, /^\.git\( *"[^"]*", *"[^"]*", *rev: *"[^"]*" *,? *\)/)) {
                split(substr($0, 1, RLENGTH), part, "\"")
                url = tolower(part[4])
                sub(/^https?:\/\/(www\.)?/, "https://", url)
                sub(/\/+$/, "", url)
                sub(/\.git$/, "", url)
                print url " " part[6] " " manifest
            } else {
                print "unread " manifest " " substr($0, 1, 100)
            }

            $0 = substr($0, 6)
        }
    }'
done)

unread=$(printf '%s\n' "$found" | sed -n 's/^unread //p')
if [ -n "$unread" ]; then
    echo "::error::a git dependency that is not .git(\"<name>\", \"<url>\", rev: \"<rev>\"):"
    printf '%s\n' "$unread" | sed 's/^/  /'
    exit 1
fi

pins=$found
if [ -z "$pins" ]; then
    echo "no pinned git dependencies found"
    exit 0
fi

# The repositories pinned to more than one commit.
split=$(printf '%s\n' "$pins" | awk '{ print $1, $2 }' | sort -u | awk '{ print $1 }' | uniq -d)

if [ -n "$split" ]; then
    for url in $split; do
        echo "::error::$url is pinned to more than one commit:"
        printf '%s\n' "$pins" | awk -v url="$url" '$1 == url { print "  " $2 "  " $3 }'
    done

    exit 1
fi

printf '%s\n' "$pins" | awk '{ print $1 " @ " $2 "  (" $3 ")" }'
