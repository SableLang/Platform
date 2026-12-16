#!/bin/sh
# Writes packages/platform-ui/src/UiShaders.sb from packages/platform-ui/shaders:
# each shader compiled to SPIR-V by glslc (shaderc) and kept as Base64, since
# a package has no way to carry a file into a program. Run it after changing
# a shader, and commit both.
set -e
cd "$(dirname "$0")/../packages/platform-ui"
out=src/UiShaders.sb
made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT

constant() {
    glslc -O "shaders/ui.$1" -o "$made/$1"
    printf '\n    static let %sBase64: String =\n' "$2"
    base64 <"$made/$1" | tr -d '\n' | fold -w 100 | awk '
        NR > 1 { printf "        \"%s\" +\n", line }
        { line = $0 }
        END { printf "        \"%s\"\n", line }'
}

{
    cat <<'SABLE'
module Platform.Ui

import Sable.Text

// The GPU back end's two shaders as SPIR-V, which Vulkan and WebGPU take.
// Written by tools/ui-shaders.sh from shaders/ui.vert and shaders/ui.frag;
// not to be edited.
struct UiShaders {
    static fn vertex() -> U8[>..] => decode(vertexBase64)

    static fn fragment() -> U8[>..] => decode(fragmentBase64)

    static fn decode(_ text: String) -> U8[>..] => try! Base64.decode(text)
SABLE
    constant vert vertex
    constant frag fragment
    echo "}"
} >"$out.new"
mv "$out.new" "$out"
