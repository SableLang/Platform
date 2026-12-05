#!/bin/sh
# Writes src/OpenXR.sb, the binding of openxr.h and of openxr_platform.h's
# Vulkan part (XR_KHR_vulkan_enable, _enable2, swapchain images), with
# `sable bindgen`, from the headers of the OpenXR-SDK release pinned here, so
# that the binding changes only when the pin does.
#
# openxr_platform.h is bound as the SDK ships it, with what it includes from
# the SDK's include/openxr (openxr.h, openxr_platform_defines.h) bound with
# it, and XR_USE_GRAPHICS_API_VULKAN defined. Like any program that uses its
# Vulkan part, it is read with vulkan_core.h included first (clang's
# `-include`), from the Vulkan-Headers release pinned here, which is not
# bound: bindgen gives a Vulkan type the header names as what it is in C (a
# VkInstance is a RawPtr<VkInstance_T>, a VkResult a CInt), and declares the
# structs it points at as opaque, in this module. A Vulkan handle crosses
# into OpenXR as an address (Platform.Xr's XrVulkanBinding), so nothing
# needs them to be the vulkan package's own types.
#
# xrGetInstanceProcAddr(instance, name, &function) is the loader of
# XrInstanceDispatch: Platform.Xr.OpenXR makes the table with the one it
# finds in the OpenXR loader. Nothing links with the loader, so a machine
# without one builds and runs the tests, which skip.
#
#     packages/openxr/generate.sh
#     OPENXR_INCLUDE=/usr/include VULKAN_INCLUDE=/usr/include packages/openxr/generate.sh
#
# OPENXR_INCLUDE names a directory holding openxr/openxr.h, VULKAN_INCLUDE one
# holding vulkan/vulkan_core.h; their versions must be the pins'. Without
# them, the headers are fetched from KhronosGroup/OpenXR-SDK and
# KhronosGroup/Vulkan-Headers at the pinned releases. SABLE names the sable to
# run (default: the one on the path).
set -eu
cd "$(dirname "$0")"

version=1.1.65
vulkan=1.4.363
sable=${SABLE:-sable}
include=${OPENXR_INCLUDE:-}
vulkanInclude=${VULKAN_INCLUDE:-}
fetched=""
trap 'if [ -n "$fetched" ]; then rm -rf $fetched; fi' EXIT

if [ -z "$include" ]; then
    dir=$(mktemp -d)
    fetched="$fetched $dir"
    git -c advice.detachedHead=false clone --quiet --depth 1 --branch "release-$version" https://github.com/KhronosGroup/OpenXR-SDK "$dir"
    include="$dir/include"
fi

if [ -z "$vulkanInclude" ]; then
    dir=$(mktemp -d)
    fetched="$fetched $dir"
    git -c advice.detachedHead=false clone --quiet --depth 1 --branch "v$vulkan" https://github.com/KhronosGroup/Vulkan-Headers "$dir"
    vulkanInclude="$dir/include"
fi

header="$include/openxr/openxr.h"
found=$(sed -n 's/^#define XR_CURRENT_API_VERSION XR_MAKE_VERSION(\([0-9]*\), \([0-9]*\), \([0-9]*\))$/\1.\2.\3/p' "$header")
if [ "$found" != "$version" ]; then
    echo "$header is $found, not the pinned $version: unset OPENXR_INCLUDE to fetch it, or raise the pin" >&2
    exit 1
fi

found=$(sed -n 's/^#define VK_HEADER_VERSION \([0-9]*\)$/\1/p' "$vulkanInclude/vulkan/vulkan_core.h")
if [ "1.4.$found" != "$vulkan" ]; then
    echo "$vulkanInclude/vulkan/vulkan_core.h is 1.4.$found, not the pinned $vulkan: unset VULKAN_INCLUDE to fetch it, or raise the pin" >&2
    exit 1
fi

"$sable" bindgen "$include/openxr/openxr_platform.h" --bind-from "$include/openxr" --module OpenXR -o src/OpenXR.sb -- -I "$include" -I "$vulkanInclude" -include vulkan/vulkan_core.h -DXR_USE_GRAPHICS_API_VULKAN -DXR_EXTENSION_PROTOTYPES
# Say which release it was made of.
sed -i.orig '1s/from openxr_platform.h:/from openxr_platform.h (Vulkan) and openxr.h of OpenXR-SDK '"$version"':/' src/OpenXR.sb
rm -f src/OpenXR.sb.orig
"$sable" fmt src/OpenXR.sb
