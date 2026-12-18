#!/bin/sh
# Writes src/Metal.sb, the binding of the messages graphics-metal sends to
# Metal, to CAMetalLayer and to the few Foundation classes they speak through,
# with `sable bindgen --objc`.
#
#     packages/metal/generate.sh
#
# Runs on macOS, over the SDK `xcrun --show-sdk-path` names (the macOS 27 SDK
# when last run); SABLE names the sable to run.
#
# --bind names the messages one by one, so that nothing else of the
# frameworks is bound: to send another, add it to its class below and run
# this again. The headers are the frameworks' umbrellas, and --bind-from
# binds every enum, struct and constant of Metal's own; of the others, only
# the headers whose types the messages take are named (NSRange.h, CFCGTypes.h
# for CGSize and CGRect, CGColorSpace.h). A message is sent through
# Sable.Interop's ObjCRuntime, which opens libobjc as the program runs, and
# MetalFrameworks opens the frameworks: nothing links with either, and the
# binding compiles on every system. `sable fix` takes out the types it writes
# and inference gives.
#
# What bindgen cannot do yet (Sable 0.20.0, SableLang/Platform#117):
# - It drops the messages of a class's interface when a generic forward
#   declaration ('@class NSArray<ObjectType>;') comes before it, as
#   NSEnumerator.h's does NSArray's (Rikarin/Sable#1218). So NSArray's count
#   and objectAtIndex: are declared again, in a category of a header of its
#   own named after Foundation's. Undo: drop `missing` and its header.
#
set -eu
cd "$(dirname "$0")"
sable=${SABLE:-sable}
frameworks=$(xcrun --show-sdk-path)/System/Library/Frameworks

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

. ./messages.sh

missing=$(mktemp -d)
trap 'rm -rf "$missing"' EXIT
cat >"$missing/NSArrayMessages.h" <<'OBJC'
#import <Foundation/NSArray.h>
@interface NSArray<ObjectType> (Rikarin_Sable_1218)
@property (readonly) NSUInteger count;
- (ObjectType)objectAtIndex:(NSUInteger)index;
@end
OBJC

"$sable" bindgen --objc "$frameworks/Metal.framework/Headers/Metal.h" \
    "$frameworks/QuartzCore.framework/Headers/CAMetalLayer.h" "$frameworks/Foundation.framework/Headers/Foundation.h" \
    "$frameworks/Foundation.framework/Headers/NSRange.h" "$frameworks/CoreFoundation.framework/Headers/CFCGTypes.h" \
    "$frameworks/CoreGraphics.framework/Headers/CGColorSpace.h" \
    "$missing/NSArrayMessages.h" --bind-from "$frameworks/Metal.framework/Headers" \
    --dynamic MetalFunctions --bind "${messages#,}" --module Metal -o src/Metal.sb
"$sable" fix src/Metal.sb
"$sable" fmt src/Metal.sb
