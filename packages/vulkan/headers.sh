# Read by the scripts that bind Vulkan's headers, or what names their types
# (packages/vulkan/generate.sh, packages/openxr/generate.sh), from their own
# folder: the version they are pinned to, once, and where they are.
#
#     . ../vulkan/headers.sh
#     vulkan_headers "$folder"
#
# sets `vulkan` to a directory holding vulkan/vulkan_core.h of that version:
# VULKAN_INCLUDE, or, without it, one fetched from KhronosGroup/Vulkan-Headers
# into the folder, which is not there yet.
vulkan_version=1.4.363

vulkan_headers() {
    vulkan=${VULKAN_INCLUDE:-}
    if [ -z "$vulkan" ]; then
        git -c advice.detachedHead=false clone --quiet --depth 1 --branch "v$vulkan_version" https://github.com/KhronosGroup/Vulkan-Headers "$1"
        vulkan="$1/include"
    fi

    found=$(sed -n 's/^#define VK_HEADER_VERSION \([0-9]*\)$/\1/p' "$vulkan/vulkan/vulkan_core.h")
    if [ "1.4.$found" != "$vulkan_version" ]; then
        echo "$vulkan/vulkan/vulkan_core.h is 1.4.$found, not the pinned $vulkan_version: unset VULKAN_INCLUDE to fetch it, or raise the pin" >&2
        exit 1
    fi
}
