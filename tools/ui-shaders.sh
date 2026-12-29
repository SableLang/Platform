#!/bin/sh
# Writes packages/platform-ui/src/UiShaders.sb from packages/platform-ui/shaders/ui.rvn,
# which Raven (https://github.com/SableLang/Raven) compiles to SPIR-V, to
# Metal's source, since Metal compiles source as the program runs, and to WGSL
# for WebGPU, from UiUniform. The vertex stage is compiled as it is and with
# Turns. Each is kept as Base64, as a package has no way to carry a file
# into a program. Run it after changing the shaders, and commit both.
#
# RAVEN names the compiler, where it is not `raven` on the PATH: 01b0b42 or
# later, built by `sable build --release` in its repository. For Metal it opens
# SPIRV-Cross's C library, which RAVEN_SPIRV_CROSS names where the system does
# not find it. spirv-val is SPIRV-Tools' (`brew install spirv-tools`).
#
# The SPIR-V is not put through `spirv-opt -O`: that makes it twice as large.
#
# `check`, as its argument, writes nothing, and fails where what is committed
# is not what it would write (tools/check-generated.sh). Another Raven
# or SPIRV-Cross may write other shaders.
set -e
raven=$(command -v "${RAVEN:-raven}") || {
    echo "Raven is not here: put it on the PATH, or name it in RAVEN." >&2
    exit 1
}
case $raven in /*) ;; *) raven=$PWD/$raven ;; esac
cd "$(dirname "$0")/../packages/platform-ui"
if [ "${1:-}" = check ]; then
    RAVEN=$raven exec "../../tools/check-generated.sh" tools/ui-shaders.sh packages/platform-ui/src/UiShaders.sb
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

# A shader for a target, with Turns true or false: compile <target> <shader> <turns>
compile() {
    "$raven" compile --target "$1" shaders/ui.rvn "$made/$1-$3" --shader "$2" --define "Turns=$3"
}

for turns in false true; do
    compile spirv Ui "$turns"
    compile metal Ui "$turns"
    compile wgsl UiUniform "$turns"
done
for module in "$made"/spirv-*/*.spv; do
    spirv-val "$module"
done

{
    cat <<'SABLE'
module Platform.Ui

import Platform.Graphics
import Sable.Text

// The GPU back end's shaders, in what the device says it takes: as SPIR-V
// for Vulkan, as Metal's source, and as WGSL for WebGPU, in a browser and out
// of one.
// Written by tools/ui-shaders.sh from shaders/ui.rvn; not to be edited.
struct UiShaders {
    // What there are shaders in.
    static let dialects: ShaderDialect = [.SpirV, .Msl, .Wgsl]

    static fn vertex(_ dialects: ShaderDialect) -> U8[] => pick(dialects, vertexBase64, metalVertexBase64, wgslVertexBase64)

    // The vertex shader of quads that are turned (`GpuTurn`).
    static fn turned(_ dialects: ShaderDialect) -> U8[] => pick(dialects, turnedBase64, metalTurnedBase64, wgslTurnedBase64)

    static fn fragment(_ dialects: ShaderDialect) -> U8[] => pick(dialects, fragmentBase64, metalFragmentBase64, wgslFragmentBase64)

    // WGSL first: a WebGPU that takes SPIR-V too has no push constants, which
    // the SPIR-V here has, and what is pushed is a uniform block in the WGSL.
    static fn pick(_ dialects: ShaderDialect, _ spirV: String, _ metal: String, _ wgsl: String) -> U8[] {
        return decode(dialects.contains(.Wgsl) ? wgsl : dialects.contains(.SpirV) ? spirV : metal)
    }

    static fn decode(_ text: String) -> U8[] => try! Base64.decode(text)
SABLE
    constant "$made/spirv-false/Ui.vert.spv" vertex
    constant "$made/spirv-true/Ui.vert.spv" turned
    constant "$made/spirv-false/Ui.frag.spv" fragment
    constant "$made/metal-false/Ui.vert.metal" metalVertex
    constant "$made/metal-true/Ui.vert.metal" metalTurned
    constant "$made/metal-false/Ui.frag.metal" metalFragment
    constant "$made/wgsl-false/UiUniform.vert.wgsl" wgslVertex
    constant "$made/wgsl-true/UiUniform.vert.wgsl" wgslTurned
    constant "$made/wgsl-false/UiUniform.frag.wgsl" wgslFragment
    echo "}"
} >"$out.new"
mv "$out.new" "$out"
