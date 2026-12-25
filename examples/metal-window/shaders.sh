#!/bin/sh
# Writes src/TriangleShaders.sb from shaders/: the GLSL compiled to SPIR-V by
# glslc (shaderc) and kept as Base64, and Metal's source as it is.
#
# `check`, as its argument, writes nothing, and fails where what is committed
# is not what it would write (tools/check-generated.sh). Another glslc may
# write other SPIR-V.
set -e
cd "$(dirname "$0")"
if [ "${1:-}" = check ]; then
    exec "../../tools/check-generated.sh" examples/metal-window/shaders.sh examples/metal-window/src/TriangleShaders.sb
fi
made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT
for stage in vert frag; do
    glslc -O "shaders/triangle.$stage" -o "$made/$stage"
done

constant() {
    printf '\n    static let %s: String =\n' "$2"
    base64 <"$1" | tr -d '\n' | fold -w 100 | awk '
        NR > 1 { printf "        \"%s\" +\n", line }
        { line = $0 }
        END { printf "        \"%s\"\n", line }'
}

{
    cat <<'SABLE'
module MetalWindowExample

import Platform.Graphics
import Sable.Text

// The triangle's shaders, in what a device says it takes. Written by
// shaders.sh from shaders/; not to be edited.
struct TriangleShaders {
    static fn vertex(_ dialects: ShaderDialect) -> U8[] => decode(dialects.contains(.Msl) ? metal : vertexSpirV)

    static fn fragment(_ dialects: ShaderDialect) -> U8[] => decode(dialects.contains(.Msl) ? metal : fragmentSpirV)

    static fn decode(_ text: String) -> U8[] => try! Base64.decode(text)
SABLE
    constant "$made/vert" vertexSpirV
    constant "$made/frag" fragmentSpirV
    constant shaders/triangle.metal metal
    echo "}"
} >src/TriangleShaders.sb
