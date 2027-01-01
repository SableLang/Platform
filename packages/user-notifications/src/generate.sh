#!/bin/sh
# Regenerates UserNotificationsBinding.sb, beside it, the binding of the
# messages the package sends to UserNotifications and Foundation, with `sable
# bindgen --objc`.
#
#     packages/user-notifications/src/generate.sh
#     packages/user-notifications/src/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS with Xcode, over the SDK `xcrun` names (tools/apple-sdk.sh); SABLE names the sable
# to run. iOS has the same messages. The two that take a completion block are
# not bound (Sable has no blocks): ObjCBlock makes the block, and
# UserNotificationCenter sends them by hand. --internal keeps the declarations
# the module's own. `sable fix` takes out the types it writes and inference
# gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/user-notifications/src/generate.sh packages/user-notifications/src/UserNotificationsBinding.sb
fi
sable=${SABLE:-sable}
frameworks=$("$here/../../../tools/apple-sdk.sh" macosx 27.3)/System/Library/Frameworks

messages="+[NSString stringWithUTF8String:],-[NSString UTF8String],-[NSMutableArray addObject:]"
messages="$messages,-[NSError code],-[NSError domain],-[NSError localizedDescription]"
messages="$messages,+[NSBundle mainBundle],-[NSBundle bundleIdentifier],-[NSBundle bundlePath]"
messages="$messages,+[UNUserNotificationCenter currentNotificationCenter],-[UNUserNotificationCenter delegate]"
messages="$messages,-[UNUserNotificationCenter setDelegate:],-[UNMutableNotificationContent setTitle:]"
messages="$messages,-[UNMutableNotificationContent setBody:]"
messages="$messages,+[UNNotificationRequest requestWithIdentifier:content:trigger:],-[UNNotificationRequest identifier]"
messages="$messages,-[UNNotificationResponse notification],-[UNNotificationResponse actionIdentifier]"
messages="$messages,-[UNNotification request],-[UNUserNotificationCenter removePendingNotificationRequestsWithIdentifiers:]"
messages="$messages,-[UNUserNotificationCenter removeDeliveredNotificationsWithIdentifiers:]"
messages="$messages,+[UNNotificationSound defaultSound]"
messages="$messages,-[UNMutableNotificationContent setSound:],-[UNNotificationSettings authorizationStatus]"
messages="$messages,-[UNMutableNotificationContent setCategoryIdentifier:],-[UNMutableNotificationContent setAttachments:]"
messages="$messages,-[UNMutableNotificationContent setInterruptionLevel:],+[NSURL fileURLWithPath:],+[NSSet setWithArray:]"
messages="$messages,+[UNNotificationAttachment attachmentWithIdentifier:URL:options:error:]"
messages="$messages,+[UNNotificationAction actionWithIdentifier:title:options:]"
messages="$messages,+[UNTextInputNotificationAction actionWithIdentifier:title:options:textInputButtonTitle:textInputPlaceholder:]"
messages="$messages,+[UNNotificationCategory categoryWithIdentifier:actions:intentIdentifiers:options:]"
messages="$messages,-[UNNotificationCategory identifier],-[UNUserNotificationCenter setNotificationCategories:]"
messages="$messages,-[UNTextInputNotificationResponse userText]"

"$sable" bindgen --objc "$frameworks/UserNotifications.framework/Headers/UserNotifications.h" \
    --bind "$messages" --internal --module UserNotifications -o "$here/UserNotificationsBinding.sb"
"$sable" fix "$here/UserNotificationsBinding.sb"
exec "$sable" fmt "$here/UserNotificationsBinding.sb"
