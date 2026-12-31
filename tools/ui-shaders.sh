#!/bin/sh
# Writes packages/platform-ui/shaders/compiled from packages/platform-ui/shaders/ui.rvn,
# which Raven (https://github.com/SableLang/Raven) compiles to SPIR-V, to
# Metal's source, since Metal compiles source as the program runs, and to WGSL
# for WebGPU, from UiUniform. The vertex stage is compiled as it is and with
# Turns. UiShaders.sb embeds each in the program. Run it after changing the
# shaders, and commit both.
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
    cd ../..
    RAVEN=$raven exec tools/check-generated.sh tools/ui-shaders.sh packages/platform-ui/shaders/compiled/*
fi
made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT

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

out=shaders/compiled
mkdir -p "$out"
# Those of one language: keep <target> <shader> <ending>
keep() {
    cp "$made/$1-false/$2.vert.$3" "$out/vertex.$3"
    cp "$made/$1-true/$2.vert.$3" "$out/turned.$3"
    cp "$made/$1-false/$2.frag.$3" "$out/fragment.$3"
}
keep spirv Ui spv
keep metal Ui metal
keep wgsl UiUniform wgsl
