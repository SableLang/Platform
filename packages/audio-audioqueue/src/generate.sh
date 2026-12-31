#!/bin/sh
# Writes AudioQueueBinding.sb and AudioSessionBinding.sb, beside it, with
# `sable bindgen`: Audio Queue Services and Core Audio's hardware functions,
# and the messages sent to the audio session and the strings that go with them.
#
#     packages/audio-audioqueue/src/generate.sh
#     packages/audio-audioqueue/src/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS, over the SDKs `xcrun` names (tools/apple-sdk.sh): macOS's for the
# functions, as iOS has no AudioHardware.h, and iOS's for the messages, as macOS
# has no AVAudioSession. A function a system does not have is none in the
# table, which AudioFrameworks fills as the program runs. SABLE names the sable
# to run. CI has no such check, as the SDK changes with the runner.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/audio-audioqueue/src/generate.sh packages/audio-audioqueue/src/AudioQueueBinding.sb packages/audio-audioqueue/src/AudioSessionBinding.sb
fi
sable=${SABLE:-sable}
frameworks=$("$here/../../../tools/apple-sdk.sh" macosx 27.3)/System/Library/Frameworks

"$sable" bindgen "$frameworks/AudioToolbox.framework/Headers/AudioQueue.h" "$frameworks/CoreAudio.framework/Headers/AudioHardware.h" \
    --bind-from "$frameworks/CoreAudioTypes.framework/Headers" --bind-from "$frameworks/CoreAudio.framework/Headers" \
    --dynamic AudioFunctions --internal --module Platform.Audio.AudioQueue -o "$here/AudioQueueBinding.sb"

sdk=$("$here/../../../tools/apple-sdk.sh" iphonesimulator 27.2)
messages="+[NSString stringWithUTF8String:],-[NSString UTF8String],-[NSArray count],-[NSArray objectAtIndex:],-[NSError localizedDescription]"
messages="$messages,+[AVCaptureDevice authorizationStatusForMediaType:],+[NSBundle mainBundle],-[NSBundle objectForInfoDictionaryKey:]"
messages="$messages,+[AVAudioSession sharedInstance],-[AVAudioSession setCategory:withOptions:error:],-[AVAudioSession setActive:error:]"
messages="$messages,-[AVAudioSession sampleRate],-[AVAudioSession currentRoute],-[AVAudioSessionRouteDescription inputs],-[AVAudioSessionRouteDescription outputs]"
messages="$messages,-[AVAudioSessionPortDescription portName]"
"$sable" bindgen --objc "$sdk/System/Library/Frameworks/AVFoundation.framework/Headers/AVFoundation.h" \
    --bind "$messages" --internal --module Platform.Audio.AudioQueue -o "$here/AudioSessionBinding.sb" \
    -- --target=arm64-apple-ios17.0-simulator -isysroot "$sdk"
"$sable" fix "$here/AudioQueueBinding.sb" "$here/AudioSessionBinding.sb"
exec "$sable" fmt "$here/AudioQueueBinding.sb" "$here/AudioSessionBinding.sb"
