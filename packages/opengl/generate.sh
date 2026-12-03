#!/bin/sh
# Writes src/OpenGL.sb, the binding of OpenGL's glcorearb.h, and
# src/EGL/EglBinding.sb, the binding of EGL's egl.h and eglext.h, with
# `sable bindgen`, from Khronos' registries at the commits pinned here, so
# that the bindings change only when a pin does.
#
#     packages/opengl/generate.sh
#     KHRONOS_REGISTRIES=/path/with/OpenGL-Registry/and/EGL-Registry packages/opengl/generate.sh
#
# KHRONOS_REGISTRIES names a directory holding clones of OpenGL-Registry and
# EGL-Registry, each checked out at its pin; without it, they are fetched at
# the pins. SABLE names the sable to run (default: the one on the path).
#
# One binding serves desktop OpenGL and OpenGL ES alike. Every OpenGL ES 3.2
# entry point graphics-opengl calls is in glcorearb.h under the same name and
# signature (Khronos generates both headers from one gl.xml), and a function
# is found through the context's own procAddress, so which library it lives
# in is the context's business, not the binding's.
#
# Two things `sable bindgen` does not do yet are done here, and both are
# SableLang/Platform#35 (Rikarin/Sable#491, #498):
#
# - It binds what the header it is given declares, not what that header
#   includes, so khrplatform.h, eglplatform.h, egl.h and eglext.h are written
#   one after another into a header of their own, which is what is bound.
# - It writes a table of functions found as the program runs only for a
#   `...Get<Handle>ProcAddr(handle, name)` whose handle is defined as
#   Vulkan defines its own (`..._DEFINE_HANDLE`), which neither API has. So
#   one is declared at the end of each: GLLoaderDispatch is every GL
#   function, looked up through a context's procAddress, and
#   EGLLibraryDispatch every EGL one, looked up in libEGL.
#
# EGL's platform types are its portable ones (EGL_NO_PLATFORM_SPECIFIC_TYPES):
# a native display, window and pixmap are each a pointer, which is what every
# platform's are as EGL is called.
set -eu
cd "$(dirname "$0")"

gl_pin=6af574a14089ccfee87efe230ebcdd8742859813   # OpenGL-Registry, 2026-10-06
egl_pin=aa39a34729e6d20b0b982e279c351976a5c91075  # EGL-Registry, 2026-11-23
sable=${SABLE:-sable}
registries=${KHRONOS_REGISTRIES:-}
fetched=""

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
done

gl="$registries/OpenGL-Registry/api"
egl="$registries/EGL-Registry/api"
work=$(mktemp -d)
trap 'rm -rf "$work"; if [ -n "$fetched" ]; then rm -rf "$fetched"; fi' EXIT

{
    echo '#define GL_GLEXT_PROTOTYPES 1'
    cat "$egl/KHR/khrplatform.h"
    grep -v -E '#include <KHR/' "$gl/GL/glcorearb.h"
    cat <<'C'

/* What GLLoaderDispatch is filled by: each function, by name, from the
   context's procAddress. */
#define GL_DEFINE_HANDLE(object) typedef struct object##_T *object;
GL_DEFINE_HANDLE(GLLoader)
typedef void (*PFN_GLLoaderFunction)(void);
PFN_GLLoaderFunction glGetLoaderProcAddr(GLLoader loader, const char *name);
C
} > "$work/gl.h"

{
    echo '#define EGL_EGLEXT_PROTOTYPES 1'
    echo '#define EGL_NO_PLATFORM_SPECIFIC_TYPES 1'
    cat "$egl/KHR/khrplatform.h"
    for header in eglplatform egl eglext; do
        grep -v -E '#include <(KHR|EGL)/' "$egl/EGL/$header.h"
    done
    cat <<'C'

/* What EGLLibraryDispatch is filled by: each function, by name, from libEGL. */
#define EGL_DEFINE_HANDLE(object) typedef struct object##_T *object;
EGL_DEFINE_HANDLE(EGLLibrary)
typedef void (*PFN_EGLLibraryFunction)(void);
PFN_EGLLibraryFunction eglGetLibraryProcAddr(EGLLibrary library, const char *name);
C
} > "$work/egl.h"

"$sable" bindgen "$work/gl.h" --module OpenGL -o src/OpenGL.sb
"$sable" bindgen "$work/egl.h" --module OpenGL.EGL -o src/EGL/EglBinding.sb
# The headers bound are the work directory's; say which they were made of.
sed -i.orig "1s|from gl.h:|from glcorearb.h (OpenGL-Registry ${gl_pin%"${gl_pin#???????}"}):|" src/OpenGL.sb
sed -i.orig "1s|from egl.h:|from egl.h and eglext.h (EGL-Registry ${egl_pin%"${egl_pin#???????}"}):|" src/EGL/EglBinding.sb
rm -f src/OpenGL.sb.orig src/EGL/EglBinding.sb.orig
"$sable" fmt src/OpenGL.sb
"$sable" fmt src/EGL/EglBinding.sb
