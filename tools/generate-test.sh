#!/bin/sh
# The cases of what the scripts that generate a binding from Khronos' headers do
# before they bind: a path given from where they were started, headers of
# another version, and a clone that was changed. Nothing is fetched, and no
# sable is run: a script of the test's own stands for it, and says so. Prints
# each that is not as it should be.
#
#     tools/generate-test.sh
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
unset VULKAN_INCLUDE OPENXR_INCLUDE WGPU_NATIVE_DIR KHRONOS_REGISTRIES
failed=0

# want <status> <words> <what> <command>...: what it ends with, and says.
want() {
    wanted=$1
    words=$2
    what=$3
    shift 3
    "$@" > "$folder/out" 2>&1
    got=$?
    if [ $got -ne "$wanted" ] || ! grep -q "$words" "$folder/out"; then
        echo "$what: $got and not $wanted, or it does not say '$words'"
        sed 's/^/    /; s/::error::/error: /' "$folder/out"
        failed=1
    fi
}

# Ends the script with 7 where a binding would be written.
mkdir -p "$folder/from/bin" "$folder/from/new/vulkan" "$folder/from/old/vulkan"
cd "$folder/from" || exit 1
printf '#!/bin/sh\necho "sable was run"\nexit 7\n' > bin/sable
chmod +x bin/sable
. "$root/packages/vulkan/headers.sh"
echo "#define VK_HEADER_VERSION ${vulkan_version##*.}" > new/vulkan/vulkan_core.h
echo "#define VK_HEADER_VERSION 1" > old/vulkan/vulkan_core.h
export SABLE=bin/sable

want 7 "sable was run" "Vulkan's headers by a relative path" env VULKAN_INCLUDE=new sh "$root/packages/vulkan/generate.sh"
want 1 "sable was run" "the same, to check" env VULKAN_INCLUDE=new sh "$root/packages/vulkan/generate.sh" check
want 1 "is 1.4.1, not the pinned" "Vulkan's headers of another version" env VULKAN_INCLUDE=old sh "$root/packages/vulkan/generate.sh"

mkdir -p xr/openxr
version=$(sed -n 's/^version=//p' "$root/packages/openxr/generate.sh")
echo "#define XR_CURRENT_API_VERSION XR_MAKE_VERSION($(echo "$version" | sed 's/\./, /g'))" > xr/openxr/openxr.h
want 7 "sable was run" "OpenXR's headers by a relative path" env OPENXR_INCLUDE=xr VULKAN_INCLUDE=new sh "$root/packages/openxr/generate.sh"
want 1 "is 1.4.1, not the pinned" "OpenXR's with Vulkan's of another version" env OPENXR_INCLUDE=xr VULKAN_INCLUDE=old sh "$root/packages/openxr/generate.sh"

mkdir -p wgpu/wgpu-native-meta
sed -n 's/^version=//p' "$root/packages/webgpu/generate.sh" > wgpu/wgpu-native-meta/wgpu-native-git-tag
want 7 "sable was run" "wgpu-native by a relative path" env WGPU_NATIVE_DIR=wgpu sh "$root/packages/webgpu/generate.sh"

# A copy of OpenGL's, pinned to clones made here.
if [ "$(uname)" = Darwin ]; then
    mkdir -p copy/packages/opengl copy/tools
    cp "$root/tools/absolute.sh" copy/tools
    for name in OpenGL EGL; do
        mkdir -p "khronos/$name-Registry/api"
        echo "int first;" > "khronos/$name-Registry/api/header.h"
        git -C "khronos/$name-Registry" init --quiet
        git -C "khronos/$name-Registry" add -A
        git -C "khronos/$name-Registry" -c user.name=test -c user.email=test@example.org -c commit.gpgsign=false commit --quiet -m "headers"
    done

    sed -e "s/^gl_pin=[0-9a-f]*/gl_pin=$(git -C khronos/OpenGL-Registry rev-parse HEAD)/" \
        -e "s/^egl_pin=[0-9a-f]*/egl_pin=$(git -C khronos/EGL-Registry rev-parse HEAD)/" "$root/packages/opengl/generate.sh" > copy/packages/opengl/generate.sh
    want 7 "sable was run" "OpenGL's clones by a relative path" env KHRONOS_REGISTRIES=khronos sh copy/packages/opengl/generate.sh
    echo "int second;" >> khronos/EGL-Registry/api/header.h
    want 1 "khronos/EGL-Registry has changed headers" "a clone with a changed header" env KHRONOS_REGISTRIES=khronos sh copy/packages/opengl/generate.sh
    git -C khronos/EGL-Registry checkout --quiet .
    echo "int third;" > khronos/OpenGL-Registry/api/new.h
    want 1 "khronos/OpenGL-Registry has changed headers" "a clone with a header of nobody's" env KHRONOS_REGISTRIES=khronos sh copy/packages/opengl/generate.sh
else
    want 1 "runs on macOS alone" "OpenGL's on another system" sh "$root/packages/opengl/generate.sh"
fi

exit $failed
