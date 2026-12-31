#!/bin/sh
# The folder of an SDK of Apple's that a binding is made from, and a line on
# standard error where it is another version than the binding was last made
# from: then what differs may be the SDK's, and not somebody's edit.
#
#     sdk=$(tools/apple-sdk.sh macosx 27.2)
#
# Only told of, and not refused, as no one can have every Xcode. Who runs a
# script with another writes there the version they have.
#
# macOS's is asked for with no name, for the one clang takes by itself: named,
# it is Xcode's, and a second copy of what clang finds in the other.
set -eu
name=$1
last=$2
set -- --sdk "$name"
if [ "$name" = macosx ]; then
    set --
fi
sdk=$(xcrun "$@" --show-sdk-path)
found=$(plutil -extract Version raw -o - "$sdk/SDKSettings.json")
if [ "$found" != "$last" ]; then
    echo "note: the binding was made from the $name $last SDK, and this is $found: what differs may be the SDK's" >&2
fi
echo "$sdk"
