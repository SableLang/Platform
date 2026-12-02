#!/bin/sh
# Writes src/Vulkan.sb, the binding of vulkan_core.h, with `sable bindgen`,
# from the headers of the version pinned here, so that the binding changes
# only when the pin does.
#
#     packages/vulkan/generate.sh
#     VULKAN_INCLUDE=/opt/homebrew/include packages/vulkan/generate.sh
#
# VULKAN_INCLUDE names a directory holding vulkan/vulkan_core.h; its
# VK_HEADER_VERSION must be the pin's. Without it, the headers are fetched
# from KhronosGroup/Vulkan-Headers at the pinned tag. SABLE names the sable
# to run (default: the one on the path).
#
# Adapted from Rikarin/Sable's examples/vulkan/generate.sh, which binds
# whatever headers it finds.
set -eu
cd "$(dirname "$0")"

version=1.4.363
sable=${SABLE:-sable}
include=${VULKAN_INCLUDE:-}
fetched=""
trap 'if [ -n "$fetched" ]; then rm -rf "$fetched"; fi' EXIT

if [ -z "$include" ]; then
    fetched=$(mktemp -d)
    git -c advice.detachedHead=false clone --quiet --depth 1 --branch "v$version" https://github.com/KhronosGroup/Vulkan-Headers "$fetched"
    include="$fetched/include"
fi

header="$include/vulkan/vulkan_core.h"
found=$(sed -n 's/^#define VK_HEADER_VERSION \([0-9]*\)$/\1/p' "$header")
if [ "1.4.$found" != "$version" ]; then
    echo "$header is 1.4.$found, not the pinned $version: unset VULKAN_INCLUDE to fetch it, or raise the pin" >&2
    exit 1
fi

"$sable" bindgen "$header" --module Vulkan -o src/Vulkan.sb -- -I "$include"
"$sable" fmt src/Vulkan.sb
