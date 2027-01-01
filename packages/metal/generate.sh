#!/bin/sh
# Writes src/Metal.sb, the binding of the messages graphics-metal sends to
# Metal, to CAMetalLayer and to the few Foundation classes they speak through,
# with `sable bindgen --objc`.
#
#     packages/metal/generate.sh
#     packages/metal/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS, over the SDK `xcrun --show-sdk-path` names
# (tools/apple-sdk.sh); SABLE names the sable to run.
#
# --bind names the messages one by one, so that nothing else of the
# frameworks is bound: to send another, add it to its class in messages.sh and
# run this again; tools/unused-messages.sh finds one that is sent no more. The
# headers are the frameworks' umbrellas, and --bind-from
# binds every enum and struct of Metal's own, and every constant that is no
# variable of C's (src/lib.sb says how those are read); of the others, only
# the headers whose types the messages take are named (NSRange.h, CFCGTypes.h
# for CGSize and CGRect, CGColorSpace.h). A message is sent through
# Sable.Interop's ObjCRuntime, which opens libobjc as the program runs, and
# MetalFrameworks opens the frameworks: nothing links with either, and the
# binding compiles on every system. `sable fix` takes out the types it writes
# and inference gives.

set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = check ]; then
    exec "../../tools/check-generated.sh" packages/metal/generate.sh packages/metal/src/Metal.sb
fi
sable=${SABLE:-sable}
frameworks=$(../../tools/apple-sdk.sh macosx 27.3)/System/Library/Frameworks

messages=""
# bind <class> <messages...>: instance messages, or a class's with a leading +.
bind() {
    class=$1
    shift
    for message in "$@"; do
        case $message in
            +*) messages="$messages,+[$class ${message#+}]" ;;
            *)  messages="$messages,-[$class $message]" ;;
        esac
    done
}

# each <class> <properties...>: a property's getter and setter.
each() {
    class=$1
    shift
    for property in "$@"; do
        rest=${property#?}
        first=$(printf '%s' "${property%"$rest"}" | tr '[:lower:]' '[:upper:]')
        messages="$messages,-[$class $property],-[$class set$first$rest:]"
    done
}

# put <class> <properties...>: a property's setter alone, as a descriptor is
# written and seldom read.
put() {
    class=$1
    shift
    for property in "$@"; do
        rest=${property#?}
        first=$(printf '%s' "${property%"$rest"}" | tr '[:lower:]' '[:upper:]')
        messages="$messages,-[$class set$first$rest:]"
    done
}

. ./messages.sh

"$sable" bindgen --objc "$frameworks/Metal.framework/Headers/Metal.h" \
    "$frameworks/QuartzCore.framework/Headers/CAMetalLayer.h" "$frameworks/Foundation.framework/Headers/Foundation.h" \
    "$frameworks/Foundation.framework/Headers/NSRange.h" "$frameworks/Foundation.framework/Headers/NSProcessInfo.h" \
    "$frameworks/CoreFoundation.framework/Headers/CFCGTypes.h" \
    "$frameworks/CoreGraphics.framework/Headers/CGColorSpace.h" \
    --bind-from "$frameworks/Metal.framework/Headers" \
    --dynamic MetalFunctions --bind="${messages#,}" --module Metal -o src/Metal.sb
"$sable" fix src/Metal.sb
"$sable" fmt src/Metal.sb
