#!/bin/sh
# Prints a VK_LAYER_PATH under which Homebrew's Khronos validation layer
# loads: the one that is set, if one is, or nothing where none is needed.
#
#     export VK_LAYER_PATH="$(tools/vulkan-layer-path.sh)"
#
# Homebrew's layer manifest names its library by bare file name
# (libVkLayer_khronos_validation.dylib), and macOS's dynamic linker does not
# look in /opt/homebrew/lib, so the loader lists the layer and then cannot
# load it; graphics-vulkan's tests fail on that, saying so, rather than run
# unvalidated. This writes a copy of the manifest whose library_path is
# absolute into target/vulkan-layers/ and prints that directory. Where
# VK_LAYER_PATH is already set its value is printed, so that the line above
# leaves it as it is, however often it is run. Nothing is printed off macOS, or
# where Homebrew has no validation layer.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
if [ -n "${VK_LAYER_PATH:-}" ]; then
    printf '%s\n' "$VK_LAYER_PATH"
    exit 0
fi

if [ "$(uname -s)" != Darwin ]; then
    exit 0
fi

for prefix in /opt/homebrew /usr/local; do
    manifest="$prefix/share/vulkan/explicit_layer.d/VkLayer_khronos_validation.json"
    if [ -f "$manifest" ] && [ -f "$prefix/lib/libVkLayer_khronos_validation.dylib" ]; then
        mkdir -p "$root/target/vulkan-layers"
        sed "s#\"library_path\": \"libVkLayer_khronos_validation.dylib\"#\"library_path\": \"$prefix/lib/libVkLayer_khronos_validation.dylib\"#" \
            "$manifest" > "$root/target/vulkan-layers/VkLayer_khronos_validation.json"
        echo "$root/target/vulkan-layers"
        exit 0
    fi
done
