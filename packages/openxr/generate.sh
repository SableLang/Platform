#!/bin/sh
# Writes src/OpenXR.sb, the binding of openxr.h and of openxr_platform.h's
# Vulkan, Windows and Android parts, with `sable bindgen`, from the headers of the OpenXR-SDK release pinned here, so
# that the binding changes only when the pin does.
#
# openxr_platform.h is bound as the SDK ships it, with what it includes from
# the SDK's include/openxr (openxr.h, openxr_platform_defines.h) bound with
# it, and XR_USE_GRAPHICS_API_VULKAN defined. Like any program that uses its
# Vulkan part, it is read with vulkan_core.h included first (clang's
# `-include`), from the Vulkan-Headers release the vulkan package pins
# (../vulkan/headers.sh). What that header declares is the Vulkan module's
# (`--import Vulkan=`), bound in ../vulkan: a Vulkan type the header names
# is the vulkan package's own (Vulkan.VkInstance, Vulkan.VkResult), imported
# and not declared again.
#
# The parts for Android (what starts the loader and makes an instance there), for
# Windows and for a timespec (the system's clock as the runtime's time) are bound
# too, on any machine: include/ holds stand-ins for the few types they name of
# windows.h and time.h, and a jobject is a pointer.
#
# xrGetInstanceProcAddr(instance, name, &function) is the loader of
# XrInstanceDispatch: Platform.Xr.OpenXR makes the table with the one it
# finds in the OpenXR loader. Nothing links with the loader, so a machine
# without one builds and runs the tests, which skip.
#
#     packages/openxr/generate.sh
#     OPENXR_INCLUDE=/usr/include VULKAN_INCLUDE=/usr/include packages/openxr/generate.sh
#     packages/openxr/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# OPENXR_INCLUDE names a directory holding openxr/openxr.h, VULKAN_INCLUDE one
# holding vulkan/vulkan_core.h; their versions must be the pins'. Without
# them, the headers are fetched from KhronosGroup/OpenXR-SDK and
# KhronosGroup/Vulkan-Headers at the pinned releases. SABLE names the sable to
# run (default: the one on the path).
set -eu
. "$(dirname "$0")/../../tools/absolute.sh"
absolute OPENXR_INCLUDE VULKAN_INCLUDE SABLE
cd "$(dirname "$0")"
if [ "${1:-}" = check ]; then
    exec "../../tools/check-generated.sh" packages/openxr/generate.sh packages/openxr/src/OpenXR.sb
fi

version=1.1.65
sable=${SABLE:-sable}
include=${OPENXR_INCLUDE:-}
fetched=$(mktemp -d)
trap 'rm -rf "$fetched"' EXIT

if [ -z "$include" ]; then
    dir="$fetched/openxr"
    git -c advice.detachedHead=false clone --quiet --depth 1 --branch "release-$version" https://github.com/KhronosGroup/OpenXR-SDK "$dir"
    include="$dir/include"
fi

header="$include/openxr/openxr.h"
found=$(sed -n 's/^#define XR_CURRENT_API_VERSION XR_MAKE_VERSION(\([0-9]*\), \([0-9]*\), \([0-9]*\))$/\1.\2.\3/p' "$header")
if [ "$found" != "$version" ]; then
    echo "$header is $found, not the pinned $version: unset OPENXR_INCLUDE to fetch it, or raise the pin" >&2
    exit 1
fi

. ../vulkan/headers.sh
vulkan_headers "$fetched/vulkan"

"$sable" bindgen "$include/openxr/openxr_platform.h" --bind-from "$include/openxr" --import Vulkan="$vulkan/vulkan" --module OpenXR --dynamic XrLibraryDispatch -o src/OpenXR.sb -- \
    -I "$PWD/include" -I "$include" -I "$vulkan" -include windows.h -include time.h -include vulkan/vulkan_core.h \
    -D XR_USE_GRAPHICS_API_VULKAN -D XR_USE_TIMESPEC -D XR_USE_PLATFORM_WIN32 -D XR_USE_PLATFORM_ANDROID -D "jobject=void*" -D XR_EXTENSION_PROTOTYPES
# Say which release it was made of.
sed -i.orig '1s/from openxr_platform.h:/from openxr_platform.h (Vulkan, Windows, Android) and openxr.h of OpenXR-SDK '"$version"':/' src/OpenXR.sb
rm -f src/OpenXR.sb.orig
# The types it writes and inference gives.
"$sable" fix src/OpenXR.sb
"$sable" fmt src/OpenXR.sb
