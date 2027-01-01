#!/bin/sh
# Writes src/Vulkan.sb, the binding of vulkan.h with the platforms a window's
# surface is made with switched on (VK_USE_PLATFORM_METAL_EXT, _WIN32_KHR,
# _XLIB_KHR, _WAYLAND_KHR, _ANDROID_KHR), with `sable bindgen`, from the
# headers of the version headers.sh pins, so that the binding changes only when
# the pin does. vulkan.h is an umbrella header: what it includes from
# Vulkan's own directory (vulkan_core.h, vulkan_metal.h and the rest) is
# bound with it, through --bind-from.
#
# VK_ENABLE_BETA_EXTENSIONS switches on vulkan_beta.h, for the structs of
# VK_KHR_portability_subset: a device that offers that extension, as MoltenVK's
# do, says through them alone what of Vulkan it lacks.
#
# vulkan_win32.h and vulkan_xlib.h need what windows.h and X11/Xlib.h would
# give them, which are not on the machine generating it. include/ holds
# stand-ins of the package's own for the few types they name (Win32's
# handles and integers, Xlib's display, window and visual), and is bound
# too, so that HINSTANCE, HWND and HMONITOR are handles as Win32's are.
# vulkan_wayland.h and vulkan_android.h name their platforms' types through
# a pointer alone (struct wl_display*, struct ANativeWindow*) and need none.
#
#     packages/vulkan/generate.sh
#     VULKAN_INCLUDE=/opt/homebrew/include packages/vulkan/generate.sh
#     packages/vulkan/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# VULKAN_INCLUDE names a directory holding vulkan/vulkan_core.h; its
# VK_HEADER_VERSION must be the pin's. Without it, the headers are fetched
# from KhronosGroup/Vulkan-Headers at the pinned tag. SABLE names the sable
# to run (default: the one on the path).
#
# Adapted from Rikarin/Sable's examples/vulkan/generate.sh, which binds
# whatever headers it finds.
set -eu
. "$(dirname "$0")/../../tools/absolute.sh"
absolute VULKAN_INCLUDE SABLE
cd "$(dirname "$0")"
if [ "${1:-}" = check ]; then
    exec "../../tools/check-generated.sh" packages/vulkan/generate.sh packages/vulkan/src/Vulkan.sb
fi

sable=${SABLE:-sable}
fetched=$(mktemp -d)
trap 'rm -rf "$fetched"' EXIT
. ./headers.sh
vulkan_headers "$fetched/vulkan"

"$sable" bindgen "$vulkan/vulkan/vulkan.h" --module Vulkan --dynamic VkLibraryDispatch -o src/Vulkan.sb \
    --bind-from "$vulkan/vulkan" --bind-from "$vulkan/vk_video" --bind-from "$PWD/include" -- \
    -I "$vulkan" -I "$PWD/include" \
    -D VK_USE_PLATFORM_METAL_EXT -D VK_USE_PLATFORM_WIN32_KHR -D VK_USE_PLATFORM_XLIB_KHR \
    -D VK_USE_PLATFORM_WAYLAND_KHR -D VK_USE_PLATFORM_ANDROID_KHR \
    -D VK_ENABLE_BETA_EXTENSIONS
"$sable" fmt src/Vulkan.sb
