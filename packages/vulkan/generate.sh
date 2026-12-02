#!/bin/sh
# Writes src/Vulkan.sb, the binding of vulkan_core.h and of the platform
# headers a window's surface is made with (vulkan_metal.h, vulkan_win32.h,
# vulkan_xlib.h, vulkan_wayland.h, vulkan_android.h), with `sable bindgen`,
# from the headers of the version pinned here, so that the binding changes
# only when the pin does.
#
# `sable bindgen` binds what the header it is given declares, not what that
# header includes (Rikarin/Sable#491), so the headers are written one after
# another into a header of their own under the work directory, which is what
# is bound (SableLang/Platform#31). Before the platform headers go the
# types their platforms' own headers would give them, which are not here:
# Win32's handles and integers, Xlib's display and window, and Wayland's
# structs, declared before the header names them in a field (bindgen binds a
# struct whose field names a struct for the first time as not bindable:
# Rikarin/Sable#494).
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

work=$(mktemp -d)
trap 'rm -rf "$work"; if [ -n "$fetched" ]; then rm -rf "$fetched"; fi' EXIT
{
    cat "$header"
    cat <<'TYPES'

/* What the platforms' own headers would declare, which are not here: opaque
   handles, and integers of the widths their platforms give them. */
typedef struct HINSTANCE__* HINSTANCE;
typedef struct HWND__* HWND;
typedef struct HMONITOR__* HMONITOR;
typedef void* HANDLE;
typedef unsigned int DWORD;
typedef const unsigned short* LPCWSTR;
typedef struct _SECURITY_ATTRIBUTES SECURITY_ATTRIBUTES;
typedef struct _XDisplay Display;
typedef unsigned long Window;
typedef unsigned long VisualID;
struct wl_display;
struct wl_surface;
TYPES
    for platform in metal win32 xlib wayland android; do
        cat "$include/vulkan/vulkan_$platform.h"
    done
} > "$work/vulkan.h"

"$sable" bindgen "$work/vulkan.h" --module Vulkan -o src/Vulkan.sb -- -I "$include" -I "$include/vulkan"
# The header bound is the work directory's; say which it was made of.
sed -i.orig '1s/from vulkan.h:/from vulkan_core.h and vulkan_{metal,win32,xlib,wayland,android}.h:/' src/Vulkan.sb
rm -f src/Vulkan.sb.orig
"$sable" fmt src/Vulkan.sb
