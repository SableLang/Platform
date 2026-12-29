#!/bin/sh
# Writes packages/platform-ui/src/UiShaders.sb from packages/platform-ui/shaders:
# ui.vert, as it is and with TURNED, each also with UNIFORM, and ui.frag compiled to SPIR-V by glslc
# (shaderc), and ui.metal as it is, since Metal compiles source as the program
# runs. Each is kept as
# Base64, as a package has no way to carry a file into a program. Run it after
# changing a shader, and commit both.
#
# `check`, as its argument, writes nothing, and fails where what is committed
# is not what it would write (tools/check-generated.sh). Another glslc may
# write other SPIR-V.
set -e
cd "$(dirname "$0")/../packages/platform-ui"
if [ "${1:-}" = check ]; then
    exec "../../tools/check-generated.sh" tools/ui-shaders.sh packages/platform-ui/src/UiShaders.sb
fi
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
glslc -O -DTURNED shaders/ui.vert -o "$made/turned"
glslc -O -DUNIFORM shaders/ui.vert -o "$made/uniform"
glslc -O -DUNIFORM -DTURNED shaders/ui.vert -o "$made/uniform-turned"

{
    cat <<'SABLE'
module Platform.Ui

import Platform.Graphics
import Sable.Text

// The GPU back end's shaders, in what the device says it takes: as
// SPIR-V, which Vulkan and WebGPU do, and as Metal's source, which holds both.
// Written by tools/ui-shaders.sh from shaders/; not to be edited.
struct UiShaders {
    static fn vertex(_ dialects: ShaderDialect) -> U8[] {
        if dialects.contains(.SpirV) {
            return decode(isWebGpu(dialects) ? uniformBase64 : vertexBase64)
        }

        return decode(metalBase64)
    }

    // The vertex shader of quads that are turned (`GpuTurn`).
    static fn turned(_ dialects: ShaderDialect) -> U8[] {
        if dialects.contains(.SpirV) {
            return decode(isWebGpu(dialects) ? uniformTurnedBase64 : turnedBase64)
        }

        var source = "#define TURNED\n".utf8.toArray()
        source.append(contentsOf: decode(metalBase64))
        return source
    }

    static fn fragment(_ dialects: ShaderDialect) -> U8[] => decode(dialects.contains(.SpirV) ? fragmentBase64 : metalBase64)

    // WGSL is WebGPU's alone, which has no push constants: what is pushed is a
    // uniform block there.
    static fn isWebGpu(_ dialects: ShaderDialect) -> Bool => dialects.contains(.Wgsl)

    static fn decode(_ text: String) -> U8[] => try! Base64.decode(text)
SABLE
    constant "$made/vert" vertex
    constant "$made/turned" turned
    constant "$made/uniform" uniform
    constant "$made/uniform-turned" uniformTurned
    constant "$made/frag" fragment
    constant shaders/ui.metal metal
    echo "}"
} >"$out.new"
mv "$out.new" "$out"
