#!/bin/sh
# Writes src/WebGPU.sb, the binding of webgpu.h and of wgpu-native's own
# wgpu.h, with `sable bindgen`, from the headers of the wgpu-native release
# pinned here, so that the binding changes only when the pin does.
#
#     packages/webgpu/generate.sh
#     WGPU_NATIVE_DIR=/path/to/wgpu-macos-aarch64-release packages/webgpu/generate.sh
#     packages/webgpu/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# WGPU_NATIVE_DIR names an unzipped wgpu-native release (include/webgpu/ and
# wgpu-native-meta/); its tag must be the pin. Without it the release's Linux
# archive is fetched from gfx-rs/wgpu-native (the headers are the same in
# every archive). SABLE names the sable to run (default: the one on the path).
#
# wgpu.h is bound with what it includes from the release (webgpu.h), and
# --dynamic makes WGPULibraryDispatch the table of every function, filled
# from wgpu-native opened as the program runs: nothing links with it.
set -eu
. "$(dirname "$0")/../../tools/absolute.sh"
absolute WGPU_NATIVE_DIR SABLE
cd "$(dirname "$0")"
if [ "${1:-}" = check ]; then
    exec "../../tools/check-generated.sh" packages/webgpu/generate.sh packages/webgpu/src/WebGPU.sb
fi

version=v29.0.1.1
sha256=95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a
sable=${SABLE:-sable}
release=${WGPU_NATIVE_DIR:-}
fetched=""

if [ -z "$release" ]; then
    fetched=$(mktemp -d)
    trap 'rm -rf "$fetched"' EXIT
    curl -sSfL -o "$fetched/wgpu.zip" "https://github.com/gfx-rs/wgpu-native/releases/download/$version/wgpu-linux-x86_64-release.zip"
    found=$(shasum -a 256 "$fetched/wgpu.zip" | cut -d ' ' -f 1)
    if [ "$found" != "$sha256" ]; then
        echo "the archive of wgpu-native $version has the SHA-256 $found, not the pinned $sha256" >&2
        exit 1
    fi

    unzip -q "$fetched/wgpu.zip" -d "$fetched/release"
    release="$fetched/release"
fi

found=$(cat "$release/wgpu-native-meta/wgpu-native-git-tag")
if [ "$found" != "$version" ]; then
    echo "$release is wgpu-native $found, not the pinned $version: unset WGPU_NATIVE_DIR to fetch it, or raise the pin" >&2
    exit 1
fi

include="$release/include/webgpu"
"$sable" bindgen "$include/wgpu.h" --bind-from "$include" --dynamic WGPULibraryDispatch --module WebGPU -o src/WebGPU.sb -- -I "$include"
# Say which release the headers were.
sed -i.orig "1s|from wgpu.h:|from wgpu-native $version's wgpu.h and webgpu.h (generate.sh):|" src/WebGPU.sb
rm -f src/WebGPU.sb.orig

# bindgen writes the type of the U32.max constants twice, which the lints say
# (S3340).
"$sable" fix src/WebGPU.sb
"$sable" fmt src/WebGPU.sb
