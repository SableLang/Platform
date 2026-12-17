#!/bin/sh
# Writes packages/platform-ui/src/UiShaders.sb from packages/platform-ui/shaders:
# ui.vert and ui.frag compiled to SPIR-V by glslc (shaderc), and ui.metal as
# it is, since Metal compiles source as the program runs. Each is kept as
# Base64, as a package has no way to carry a file into a program. Run it after
# changing a shader, and commit both.
set -e
cd "$(dirname "$0")/../packages/platform-ui"
out=src/UiShaders.sb
made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT

constant() {
    printf '\n    static let %sBase64: String =\n' "$2"
    base64 <"$1" | tr -d '\n' | fold -w 100 | awk '
        NR > 1 { printf "        \"%s\" +\n", line }
        { line = $0 }
        END { printf "        \"%s\"\n", line }'
}

for stage in vert frag; do
    glslc -O "shaders/ui.$stage" -o "$made/$stage"
done

{
    cat <<'SABLE'
module Platform.Ui

import Platform.Graphics
import Sable.Text

// The GPU back end's two shaders, in what the device says it takes: as
// SPIR-V, which Vulkan and WebGPU do, and as Metal's source, which holds both.
// Written by tools/ui-shaders.sh from shaders/; not to be edited.
struct UiShaders {
    static fn vertex(_ dialects: ShaderDialect) -> U8[>..] => decode(dialects.contains(.SpirV) ? vertexBase64 : metalBase64)

    static fn fragment(_ dialects: ShaderDialect) -> U8[>..] => decode(dialects.contains(.SpirV) ? fragmentBase64 : metalBase64)

    static fn decode(_ text: String) -> U8[>..] => try! Base64.decode(text)
SABLE
    constant "$made/vert" vertex
    constant "$made/frag" fragment
    constant shaders/ui.metal metal
    echo "}"
} >"$out.new"
mv "$out.new" "$out"
