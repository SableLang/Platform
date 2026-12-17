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
# this again. Every header whose enums or classes the messages use is named
# (see the second gap). A message is sent through Sable.Interop's
# ObjCRuntime, which opens libobjc as the program runs, and MetalFrameworks
# opens the frameworks: nothing links with either, and the binding compiles
# on every system. `sable fix` takes out the types it writes and inference
# gives.
#
# What bindgen cannot do yet (Sable 0.17.0, SableLang/Platform#117):
# - It stops at a macro whose text is not UTF-8, and Carbon's
#   Multiprocessing.h has one. The two -D are that header's include guard and
#   MultiprocessingInfo.h's, so neither is read (Rikarin/Sable#1095).
#   Undo: drop both.
# - It drops the messages of a class or protocol that a later '@class' or
#   '@protocol' names again, as every one of Metal's is
#   (Rikarin/Sable#1096), and gives a type marked API_AVAILABLE or
#   NS_RETURNS_RETAINED as a RawPtr<Opaque> or nothing (Rikarin/Sable#1097).
#   So the headers are read from a copy with those lines moved into one
#   prelude, read first, and those marks taken out. Undo: drop `staged`, and
#   name the SDK's own headers.
# - It leaves out a message whose type is a generic class's parameter, and
#   names that parameter where it is a pointer's: NSArray's ObjectType is
#   read as id (Rikarin/Sable#1131). Undo: drop the line over NSArray.h.
# - Each message it sends opens Objective-C's runtime again, 47 ns where the
#   message itself takes 2 (Rikarin/Sable#1132): the last step keeps each typed
#   objc_msgSend in a constant. Undo: drop that step.
# - It binds an NS_ENUM of a header that is not named as a CInt, the wrong
#   width (Rikarin/Sable#1098), so every header whose enums the messages use
#   is named. Undo: name Metal.h, CAMetalLayer.h and Foundation.h alone.
# - It writes NSUIntegerMax and NSIntegerMax as their 64-bit values, which do
#   not fit a CUnsignedLong on Windows, where this is compiled as well
#   (Rikarin/Sable#1134): the second to last step writes them by the type's
#   own limit. Undo: drop that step.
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

staged=$(mktemp -d)
trap 'rm -rf "$staged"' EXIT
for framework in Metal QuartzCore Foundation; do
    mkdir -p "$staged/$framework.framework/Headers"
    cp "$frameworks/$framework.framework/Headers/"*.h "$staged/$framework.framework/Headers/"
done
chmod -R u+w "$staged"
forward='^\s*\@(class|protocol)\s+[\w\s,<>:]*;[^\n]*$'
perl -0777 -ne "while (/$forward/mg) { print \"\$&\\n\" }" "$staged"/*/Headers/*.h | sort -u >"$staged/prelude.h"
perl -0777 -pi -e "s/$forward//mg" "$staged"/*/Headers/*.h
perl -pi -e 'next if /^\s*#/; s/\b(API_AVAILABLE|API_UNAVAILABLE|API_DEPRECATED|API_DEPRECATED_WITH_REPLACEMENT)\((?:[^()]|\([^()]*\))*\)//g; s/\bNS_RETURNS_RETAINED\b//g' \
    "$staged"/*/Headers/*.h
perl -pi -e 's/\bObjectType\b(?!>)/id/ if /objectAtIndex:|arrayWithObjects:.*count:/; s/\bObjectType\b/id/ if /arrayWithObjects:.*count:/' \
    "$staged/Foundation.framework/Headers/NSArray.h"
# CoreGraphics names MTLDevice forward too: read before Metal.
echo '#import <CoreGraphics/CoreGraphics.h>' >>"$staged/prelude.h"

headers=""
for header in MTLResource MTLAllocation MTLTypes MTLPixelFormat MTLBuffer MTLTexture MTLSampler MTLLibrary MTLFence MTLEvent \
    MTLArgument MTLPipeline MTLDepthStencil MTLVertexDescriptor MTLRenderPass MTLRenderPipeline MTLComputePass \
    MTLComputePipeline MTLBlitPass MTLCounters MTLBinaryArchive MTLResidencySet MTLAccelerationStructureTypes \
    MTLAccelerationStructure MTLCommandEncoder MTLRenderCommandEncoder MTLComputeCommandEncoder \
    MTLBlitCommandEncoder MTLAccelerationStructureCommandEncoder MTLDrawable MTLCommandBuffer MTLCommandQueue \
    MTLFunctionLog MTLDevice; do
    headers="$headers $staged/Metal.framework/Headers/$header.h"
done
for header in NSRange NSString NSURL NSError NSArray NSData NSProcessInfo; do
    headers="$headers $staged/Foundation.framework/Headers/$header.h"
done

# shellcheck disable=SC2086
"$sable" bindgen --objc $headers "$staged/QuartzCore.framework/Headers/CALayer.h" \
    "$staged/QuartzCore.framework/Headers/CAMetalLayer.h" "$frameworks/CoreFoundation.framework/Headers/CFCGTypes.h" \
    "$frameworks/CoreGraphics.framework/Headers/CGColorSpace.h" \
    --dynamic MetalFunctions --bind "${messages#,}" --module Metal -o src/Metal.sb -- \
    -D __MULTIPROCESSING__ -D __MULTIPROCESSINGINFO__ -F "$staged" -include "$staged/prelude.h"
"$sable" fix src/Metal.sb
"$sable" fmt src/Metal.sb
# The limits of a CUnsignedLong, by name.
perl -pi -e 's/(: CUnsignedLong = )18446744073709551615$/$1CUnsignedLong.max/; s/\(rawValue: 9223372036854775807\)/(rawValue: CUnsignedLong.max >> 1)/' src/Metal.sb
# Each objcSend<n>'s typed objc_msgSend, kept in a constant.
perl -0777 -pi -e 's/unsafe fn objcSend(\d+)(\([^\n]*\{\n    unsafe \{\n)        let send: ([^\n]*) = objcRuntime\(\)\.(\w+)\(\)\n((?:[^\n}]+\n)+?)    \}\n\}\n/
    my ($n, $head, $type, $sender, $body) = ($1, $2, $3, ucfirst $4, $5);
    $body =~ s{\bsend\(}{objcSender$n!(};
    "let objcSender$n: ($type)? = objc$sender()\n\nunsafe fn objcSend$n$head$body    }\n}\n"/ge' src/Metal.sb
cat >>src/Metal.sb <<'SABLE'

// objc_msgSend as a function of this type, and the one for a struct too big
// for registers; none where there is no Objective-C.
fn objcMessageSender<F>() -> F? {
    unsafe {
        guard let objc = try? ObjCRuntime.load() else {
            return none
        }

        let send: F = objc.messageSender()
        return send
    }
}

fn objcStructureMessageSender<F>() -> F? {
    unsafe {
        guard let objc = try? ObjCRuntime.load() else {
            return none
        }

        let send: F = objc.structureMessageSender()
        return send
    }
}
SABLE
"$sable" fmt src/Metal.sb
