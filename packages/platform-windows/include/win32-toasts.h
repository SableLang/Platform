/* What WindowsRuntime, WindowsToasts and WindowsToastHandler call of the
   Windows Runtime: its functions, and the interfaces of a toast. Only
   src/generate-win32-toasts.sh reads this; no C is compiled into the package.

   It stands in for the Windows SDK, as win32-clipboard.h does: with
   PLATFORM_WINDOWS_SDK defined, the SDK's own headers are included and clang
   checks each function and each method's place here against them
   (generate-win32-toasts.sh check; CI's Windows job runs it). The interfaces'
   names are this package's own, each has its methods as far as the last that is
   called, and one that is not called is a void *. */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_WINDOWS_SDK
#include <windows.h>
#include <roapi.h>
#include <winstring.h>
#include <windows.foundation.h>
#include <windows.data.xml.dom.h>
#include <windows.ui.notifications.h>
#define SAME(ours, field, theirs, its) \
    _Static_assert(offsetof(ours, field) == offsetof(theirs, its), #ours "." #field " is not where " #its " is")
#else
#define SAME(ours, field, theirs, its) _Static_assert(1, "")
#define WINAPI
typedef int HRESULT;
typedef int RO_INIT_TYPE;
typedef unsigned int UINT32;
typedef const unsigned short *PCNZWCH;
typedef const unsigned short *PCWSTR;
typedef void *HSTRING;
typedef const void *REFIID;
typedef void IInspectable;
#endif

/* combase */
HRESULT WINAPI RoInitialize(RO_INIT_TYPE type);
void WINAPI RoUninitialize(void);
HRESULT WINAPI RoGetActivationFactory(HSTRING name, REFIID id, void **factory);
HRESULT WINAPI RoActivateInstance(HSTRING name, IInspectable **made);
HRESULT WINAPI WindowsCreateString(PCNZWCH text, UINT32 units, HSTRING *made);
HRESULT WINAPI WindowsDeleteString(HSTRING text);
PCWSTR WINAPI WindowsGetStringRawBuffer(HSTRING text, UINT32 *units);

/* IUnknown, which each of the others begins with. */
typedef struct WinObject WinObject;
typedef struct WinObjectCalls {
    int (WINAPI *QueryInterface)(WinObject *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinObject *self);
    unsigned int (WINAPI *Release)(WinObject *self);
} WinObjectCalls;

struct WinObject {
    const WinObjectCalls *calls;
};

SAME(WinObjectCalls, Release, IUnknownVtbl, Release);

/* IXmlDocumentIO. */
typedef struct WinXmlText WinXmlText;
typedef struct WinXmlTextCalls {
    void *inspectable[6];
    int (WINAPI *LoadXml)(WinXmlText *self, void *text);
} WinXmlTextCalls;

struct WinXmlText {
    const WinXmlTextCalls *calls;
};

SAME(WinXmlTextCalls, LoadXml, __x_ABI_CWindows_CData_CXml_CDom_CIXmlDocumentIOVtbl, LoadXml);

/* IToastNotificationManagerStatics. */
typedef struct WinToastNotifier WinToastNotifier;
typedef struct WinToastManager WinToastManager;
typedef struct WinToastManagerCalls {
    void *inspectable[6];
    void *CreateToastNotifier;
    int (WINAPI *CreateToastNotifierWithId)(WinToastManager *self, void *application, WinToastNotifier **made);
} WinToastManagerCalls;

struct WinToastManager {
    const WinToastManagerCalls *calls;
};

SAME(WinToastManagerCalls, CreateToastNotifierWithId, __x_ABI_CWindows_CUI_CNotifications_CIToastNotificationManagerStaticsVtbl, CreateToastNotifierWithId);

/* IToastNotificationManagerStatics2. */
typedef struct WinToastHistory WinToastHistory;
typedef struct WinToastManager2 WinToastManager2;
typedef struct WinToastManager2Calls {
    void *inspectable[6];
    int (WINAPI *History)(WinToastManager2 *self, WinToastHistory **history);
} WinToastManager2Calls;

struct WinToastManager2 {
    const WinToastManager2Calls *calls;
};

SAME(WinToastManager2Calls, History, __x_ABI_CWindows_CUI_CNotifications_CIToastNotificationManagerStatics2Vtbl, get_History);

/* IToastNotificationHistory. */
typedef struct WinToastHistoryCalls {
    void *inspectable[6];
    void *RemoveGroup;
    void *RemoveGroupWithId;
    int (WINAPI *RemoveGroupedTagWithId)(WinToastHistory *self, void *tag, void *group, void *application);
} WinToastHistoryCalls;

struct WinToastHistory {
    const WinToastHistoryCalls *calls;
};

SAME(WinToastHistoryCalls, RemoveGroupedTagWithId, __x_ABI_CWindows_CUI_CNotifications_CIToastNotificationHistoryVtbl, RemoveGroupedTagWithId);

/* IToastNotification. */
typedef struct WinToast WinToast;
typedef struct WinToastCalls {
    void *inspectable[6];
    void *Content;
    void *SetExpirationTime;
    void *ExpirationTime;
    void *AddDismissed;
    void *RemoveDismissed;
    int (WINAPI *AddActivated)(WinToast *self, void *handler, long long *token);
} WinToastCalls;

struct WinToast {
    const WinToastCalls *calls;
};

SAME(WinToastCalls, AddActivated, __x_ABI_CWindows_CUI_CNotifications_CIToastNotificationVtbl, add_Activated);

/* IToastNotification2. */
typedef struct WinToast2 WinToast2;
typedef struct WinToast2Calls {
    void *inspectable[6];
    int (WINAPI *SetTag)(WinToast2 *self, void *tag);
    void *Tag;
    int (WINAPI *SetGroup)(WinToast2 *self, void *group);
} WinToast2Calls;

struct WinToast2 {
    const WinToast2Calls *calls;
};

SAME(WinToast2Calls, SetTag, __x_ABI_CWindows_CUI_CNotifications_CIToastNotification2Vtbl, put_Tag);
SAME(WinToast2Calls, SetGroup, __x_ABI_CWindows_CUI_CNotifications_CIToastNotification2Vtbl, put_Group);

/* IToastNotificationFactory. */
typedef struct WinToastFactory WinToastFactory;
typedef struct WinToastFactoryCalls {
    void *inspectable[6];
    int (WINAPI *CreateToastNotification)(WinToastFactory *self, void *content, WinToast **made);
} WinToastFactoryCalls;

struct WinToastFactory {
    const WinToastFactoryCalls *calls;
};

SAME(WinToastFactoryCalls, CreateToastNotification, __x_ABI_CWindows_CUI_CNotifications_CIToastNotificationFactoryVtbl, CreateToastNotification);

/* IToastNotifier. */
typedef struct WinToastNotifierCalls {
    void *inspectable[6];
    int (WINAPI *Show)(WinToastNotifier *self, WinToast *toast);
    void *Hide;
    int (WINAPI *Setting)(WinToastNotifier *self, int *setting);
} WinToastNotifierCalls;

struct WinToastNotifier {
    const WinToastNotifierCalls *calls;
};

SAME(WinToastNotifierCalls, Show, __x_ABI_CWindows_CUI_CNotifications_CIToastNotifierVtbl, Show);
SAME(WinToastNotifierCalls, Setting, __x_ABI_CWindows_CUI_CNotifications_CIToastNotifierVtbl, get_Setting);

/* IToastActivatedEventArgs, IToastActivatedEventArgs2. */
typedef struct WinToastPress WinToastPress;
typedef struct WinToastPressCalls {
    void *inspectable[6];
    int (WINAPI *Arguments)(WinToastPress *self, void **text);
} WinToastPressCalls;

struct WinToastPress {
    const WinToastPressCalls *calls;
};

SAME(WinToastPressCalls, Arguments, __x_ABI_CWindows_CUI_CNotifications_CIToastActivatedEventArgsVtbl, get_Arguments);

typedef struct WinToastPress2 WinToastPress2;
typedef struct WinToastPress2Calls {
    void *inspectable[6];
    int (WINAPI *UserInput)(WinToastPress2 *self, void **fields);
} WinToastPress2Calls;

struct WinToastPress2 {
    const WinToastPress2Calls *calls;
};

SAME(WinToastPress2Calls, UserInput, __x_ABI_CWindows_CUI_CNotifications_CIToastActivatedEventArgs2Vtbl, get_UserInput);

/* IMap of a string to anything. */
typedef struct WinFields WinFields;
typedef struct WinFieldsCalls {
    void *inspectable[6];
    int (WINAPI *Lookup)(WinFields *self, void *name, void **value);
} WinFieldsCalls;

struct WinFields {
    const WinFieldsCalls *calls;
};

SAME(WinFieldsCalls, Lookup, __FIMap_2_HSTRING_IInspectableVtbl, Lookup);

/* IPropertyValue. */
typedef struct WinValue WinValue;
typedef struct WinValueCalls {
    void *inspectable[6];
    void *numbers[13];
    int (WINAPI *GetString)(WinValue *self, void **text);
} WinValueCalls;

struct WinValue {
    const WinValueCalls *calls;
};

SAME(WinValueCalls, GetString, __x_ABI_CWindows_CFoundation_CIPropertyValueVtbl, GetString);

/* ITypedEventHandler of a toast and anything, which WindowsToastHandler is. */
typedef struct WinToastHandler WinToastHandler;
typedef struct WinToastHandlerCalls {
    int (WINAPI *QueryInterface)(WinToastHandler *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinToastHandler *self);
    unsigned int (WINAPI *Release)(WinToastHandler *self);
    int (WINAPI *Invoke)(WinToastHandler *self, void *toast, void *press);
} WinToastHandlerCalls;

struct WinToastHandler {
    const WinToastHandlerCalls *calls;
};

SAME(WinToastHandlerCalls, Invoke, __FITypedEventHandler_2_Windows__CUI__CNotifications__CToastNotification_IInspectableVtbl, Invoke);
