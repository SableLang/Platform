#!/bin/sh
# Compiles the GLSL in shaders/ to the SPIR-V beside it, with glslc (shaderc).
# TriangleShaders.sb embeds it, and Metal's source as it is.
#
# `check`, as its argument, writes nothing, and fails where what is committed
# is not what it would write (tools/check-generated.sh). Another glslc may
# write other SPIR-V.
set -e
cd "$(dirname "$0")"
if [ "${1:-}" = check ]; then
    cd ../..
    exec tools/check-generated.sh examples/metal-window/shaders.sh examples/metal-window/shaders/*.spv
fi
for stage in vert frag; do
    glslc -O "shaders/triangle.$stage" -o "shaders/triangle.$stage.spv"
done
