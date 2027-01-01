#!/bin/sh
# Writes src/OpenGL.sb, the binding of OpenGL's glcorearb.h, and
# src/EGL/EglBinding.sb, the binding of EGL's egl.h and eglext.h, with
# `sable bindgen`, from Khronos' registries at the commits pinned here, so
# that the bindings change only when a pin does.
#
#     packages/opengl/generate.sh
#     KHRONOS_REGISTRIES=/path/with/OpenGL-Registry/and/EGL-Registry packages/opengl/generate.sh
#     packages/opengl/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# KHRONOS_REGISTRIES names a directory holding clones of OpenGL-Registry and
# EGL-Registry, each checked out at its pin; without it, they are fetched at
# the pins. A clone whose headers were changed is refused. SABLE names the
# sable to run (default: the one on the path).
#
# Runs on macOS: its int64_t is a long long, which is 64 bits everywhere, and
# Linux's a long, which Windows has 32 of.
#
# One binding serves desktop OpenGL and OpenGL ES alike. Every OpenGL ES 3.2
# entry point graphics-opengl calls is in glcorearb.h under the same name and
# signature (Khronos generates both headers from one gl.xml), and a function
# is found through the context's own procAddress, so which library it lives
# in is the context's business, not the binding's. What only OpenGL ES has, its
# own extensions above all, is not bound.
#
# Each binding is a table of every function, found by name as the program
# runs (`--dynamic`), so nothing links with libGL, libGLESv2 or libEGL:
# GLDispatch is made from a loader of a name (a context's procAddress), and
# EGLDispatch from libEGL opened as a DynamicLibrary, which finds EGL's own
# functions there, and from a loader that asks eglGetProcAddress too, which
# finds its extensions' (src/EGL/EGL.sb). khrplatform.h is read
# but not bound: its types are written as the C types they are, so neither
# module declares them.
#
# khrplatform.h spells the pointer-sized types 'signed long int' off Windows,
# and a C long is 32 bits on 64-bit Windows, where the binding is used too: so
# they are read as stdint.h's, which bindgen writes as Sable.Interop's CSize
# and CSignedSize, a pointer's width everywhere.
#
# EGL's platform types are its portable ones (EGL_NO_PLATFORM_SPECIFIC_TYPES):
# a native display, window and pixmap are each a pointer, which is what every
# platform's are as EGL is called.
set -eu
if [ "$(uname)" != Darwin ]; then
    echo "packages/opengl/generate.sh runs on macOS alone: a 64-bit integer is C's long elsewhere, which is 32 bits on Windows" >&2
    exit 1
fi

. "$(dirname "$0")/../../tools/absolute.sh"
absolute KHRONOS_REGISTRIES SABLE
cd "$(dirname "$0")"
if [ "${1:-}" = check ]; then
    exec "../../tools/check-generated.sh" packages/opengl/generate.sh packages/opengl/src/OpenGL.sb packages/opengl/src/EGL/EglBinding.sb
fi

gl_pin=6af574a14089ccfee87efe230ebcdd8742859813   # OpenGL-Registry, 2026-10-06
egl_pin=aa39a34729e6d20b0b982e279c351976a5c91075  # EGL-Registry, 2026-11-23
sable=${SABLE:-sable}
registries=${KHRONOS_REGISTRIES:-}
fetched=""
trap 'if [ -n "$fetched" ]; then rm -rf "$fetched"; fi' EXIT

if [ -z "$registries" ]; then
    fetched=$(mktemp -d)
    registries=$fetched
    for pair in "OpenGL-Registry $gl_pin" "EGL-Registry $egl_pin"; do
        set -- $pair
        git init --quiet "$registries/$1"
        git -C "$registries/$1" fetch --quiet --depth 1 "https://github.com/KhronosGroup/$1" "$2"
        git -C "$registries/$1" -c advice.detachedHead=false checkout --quiet FETCH_HEAD
    done
fi

for pair in "OpenGL-Registry $gl_pin" "EGL-Registry $egl_pin"; do
    set -- $pair
    found=$(git -C "$registries/$1" rev-parse HEAD)
    if [ "$found" != "$2" ]; then
        echo "$registries/$1 is at $found, not the pinned $2: unset KHRONOS_REGISTRIES to fetch it, or raise the pin" >&2
        exit 1
    fi

    # What bindgen reads is the files, and not the commit.
    changed=$(git -C "$registries/$1" status --porcelain -- api)
    if [ -n "$changed" ]; then
        echo "$registries/$1 has changed headers, which are not the pin's: take them back, or unset KHRONOS_REGISTRIES to fetch them" >&2
        echo "$changed" >&2
        exit 1
    fi
done

set -- -include stdint.h -D khronos_intptr_t=intptr_t -D khronos_ssize_t=intptr_t \
    -D khronos_uintptr_t=uintptr_t -D khronos_usize_t=uintptr_t
gl="$registries/OpenGL-Registry/api"
egl="$registries/EGL-Registry/api"
"$sable" bindgen "$gl/GL/glcorearb.h" --module OpenGL --dynamic GLDispatch -o src/OpenGL.sb \
    -- -I "$egl" -D GL_GLEXT_PROTOTYPES=1 "$@"
"$sable" bindgen "$egl/EGL/egl.h" "$egl/EGL/eglext.h" --module OpenGL.EGL --dynamic EGLDispatch -o src/EGL/EglBinding.sb \
    -- -I "$egl" -D EGL_EGLEXT_PROTOTYPES=1 -D EGL_NO_PLATFORM_SPECIFIC_TYPES=1 "$@"
# bindgen writes the null constants' type twice, which the lints say (S3340).
"$sable" fix src/EGL/EglBinding.sb
"$sable" fmt src/OpenGL.sb
"$sable" fmt src/EGL/EglBinding.sb
