#!/bin/sh
# Regenerates GameControllerBinding.sb, beside it, the binding of the messages
# the package sends to Game Controller, Core Haptics and Foundation, with `sable
# bindgen --objc`.
#
#     packages/game-controller/src/generate.sh
#     packages/game-controller/src/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS with Xcode, over the SDK `xcrun` names (tools/apple-sdk.sh); SABLE names the sable
# to run. iOS has the same messages. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/game-controller/src/generate.sh packages/game-controller/src/GameControllerBinding.sb
fi
sable=${SABLE:-sable}
frameworks=$("$here/../../../tools/apple-sdk.sh" macosx 27.3)/System/Library/Frameworks

# The first is no "-": it would be an option.
messages="+[NSArray array],-[NSString UTF8String],-[NSArray arrayByAddingObject:],-[NSArray count],-[NSArray objectAtIndex:],-[NSDictionary objectForKey:]"
messages="$messages,+[GCController controllers],+[GCController setShouldMonitorBackgroundEvents:],+[GCController controllerWithExtendedGamepad]"
messages="$messages,-[GCController extendedGamepad],-[GCController vendorName],-[GCController productCategory],-[GCController playerIndex],-[GCController setPlayerIndex:]"
messages="$messages,-[GCController battery],-[GCController light],-[GCController haptics],-[GCController motion],-[GCController physicalInputProfile],-[GCPhysicalInputProfile buttons]"
messages="$messages,-[GCExtendedGamepad leftThumbstick],-[GCExtendedGamepad rightThumbstick],-[GCExtendedGamepad dpad],-[GCExtendedGamepad leftTrigger],-[GCExtendedGamepad rightTrigger]"
messages="$messages,-[GCExtendedGamepad buttonA],-[GCExtendedGamepad buttonB],-[GCExtendedGamepad buttonX],-[GCExtendedGamepad buttonY],-[GCExtendedGamepad leftShoulder],-[GCExtendedGamepad rightShoulder]"
messages="$messages,-[GCExtendedGamepad leftThumbstickButton],-[GCExtendedGamepad rightThumbstickButton],-[GCExtendedGamepad buttonMenu],-[GCExtendedGamepad buttonOptions],-[GCExtendedGamepad buttonHome]"
messages="$messages,-[GCControllerDirectionPad xAxis],-[GCControllerDirectionPad yAxis],-[GCControllerDirectionPad up],-[GCControllerDirectionPad down],-[GCControllerDirectionPad left],-[GCControllerDirectionPad right]"
messages="$messages,-[GCControllerDirectionPad setValueForXAxis:yAxis:],-[GCControllerButtonInput setValue:],-[GCControllerAxisInput value],-[GCControllerButtonInput value],-[GCControllerButtonInput isPressed]"
messages="$messages,-[GCControllerElement isBoundToSystemGesture],-[GCControllerElement setPreferredSystemGestureState:],-[GCDeviceBattery batteryLevel],-[GCDeviceBattery batteryState]"
messages="$messages,-[GCDeviceLight setColor:],-[GCColor initWithRed:green:blue:],-[GCMotion hasRotationRate],-[GCMotion sensorsRequireManualActivation],-[GCMotion setSensorsActive:],-[GCMotion rotationRate],-[GCMotion acceleration]"
messages="$messages,-[GCDeviceHaptics supportedLocalities],-[GCDeviceHaptics createEngineWithLocality:],-[NSSet containsObject:]"
messages="$messages,-[CHHapticEngine startAndReturnError:],-[CHHapticEngine createPlayerWithPattern:error:],-[CHHapticEngine setPlaysHapticsOnly:],-[CHHapticEngine setAutoShutdownEnabled:],-[CHHapticEventParameter initWithParameterID:value:]"
messages="$messages,-[CHHapticEvent initWithEventType:parameters:relativeTime:duration:],-[CHHapticPattern initWithEvents:parameters:error:],-[CHHapticPatternPlayer startAtTime:error:],-[CHHapticPatternPlayer stopAtTime:error:]"

"$sable" bindgen --objc "$frameworks/GameController.framework/Headers/GameController.h" \
    "$frameworks/GameController.framework/Headers/GCMotion.h" \
    "$frameworks/CoreHaptics.framework/Headers/CoreHaptics.h" \
    --bind "$messages" --internal --module GameController -o "$here/GameControllerBinding.sb"
"$sable" fix "$here/GameControllerBinding.sb"
exec "$sable" fmt "$here/GameControllerBinding.sb"
