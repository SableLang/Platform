/* The COM interfaces of Windows' spell checker, which WindowsSpellChecker
   calls. Only src/generate-win32-spelling.sh reads this; no C is compiled into
   the package.

   It stands in for the Windows SDK's spellcheck.h, as win32-clipboard.h does
   for its: with PLATFORM_WINDOWS_SDK defined, spellcheck.h itself is included
   and clang checks each method's place here against it
   (generate-win32-spelling.sh check; CI's Windows job runs it). The names are
   this package's own, and the types plain C's, so that nothing here is in
   Win32Binding.sb too. What a method's argument is that nothing here gives is
   a void *. */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_WINDOWS_SDK
#include <windows.h>
#include <spellcheck.h>
#define SAME(ours, field, theirs, its) \
    _Static_assert(offsetof(ours, field) == offsetof(theirs, its), #ours "." #field " is not where " #its " is")
#define SIZED(ours, theirs) _Static_assert(sizeof(ours) == sizeof(theirs), #ours " is not a " #theirs)
#define VALUE(name, value) _Static_assert((name) == (value), #name " is not " #value)
#else
#define SAME(ours, field, theirs, its) _Static_assert(1, "")
#define SIZED(ours, theirs) _Static_assert(1, "")
#define VALUE(name, value) _Static_assert(1, "")
#define WINAPI
#endif

/* IEnumString. */
typedef struct SpellingStrings SpellingStrings;
typedef struct SpellingStringsCalls {
    int (WINAPI *QueryInterface)(SpellingStrings *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(SpellingStrings *self);
    unsigned int (WINAPI *Release)(SpellingStrings *self);
    int (WINAPI *Next)(SpellingStrings *self, unsigned int count, unsigned short **strings, unsigned int *given);
    int (WINAPI *Skip)(SpellingStrings *self, unsigned int count);
    int (WINAPI *Reset)(SpellingStrings *self);
    int (WINAPI *Clone)(SpellingStrings *self, SpellingStrings **made);
} SpellingStringsCalls;

struct SpellingStrings {
    const SpellingStringsCalls *calls;
};

SIZED(SpellingStringsCalls, IEnumStringVtbl);
SAME(SpellingStringsCalls, Release, IEnumStringVtbl, Release);
SAME(SpellingStringsCalls, Next, IEnumStringVtbl, Next);

/* ISpellingError. */
typedef struct SpellingMistake SpellingMistake;
typedef struct SpellingMistakeCalls {
    int (WINAPI *QueryInterface)(SpellingMistake *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(SpellingMistake *self);
    unsigned int (WINAPI *Release)(SpellingMistake *self);
    int (WINAPI *StartIndex)(SpellingMistake *self, unsigned int *start);
    int (WINAPI *Length)(SpellingMistake *self, unsigned int *length);
    int (WINAPI *CorrectiveAction)(SpellingMistake *self, int *action);
    int (WINAPI *Replacement)(SpellingMistake *self, unsigned short **text);
} SpellingMistakeCalls;

struct SpellingMistake {
    const SpellingMistakeCalls *calls;
};

SIZED(SpellingMistakeCalls, ISpellingErrorVtbl);
SAME(SpellingMistakeCalls, Release, ISpellingErrorVtbl, Release);
SAME(SpellingMistakeCalls, StartIndex, ISpellingErrorVtbl, get_StartIndex);
SAME(SpellingMistakeCalls, Length, ISpellingErrorVtbl, get_Length);
SAME(SpellingMistakeCalls, CorrectiveAction, ISpellingErrorVtbl, get_CorrectiveAction);

/* IEnumSpellingError. */
typedef struct SpellingMistakes SpellingMistakes;
typedef struct SpellingMistakesCalls {
    int (WINAPI *QueryInterface)(SpellingMistakes *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(SpellingMistakes *self);
    unsigned int (WINAPI *Release)(SpellingMistakes *self);
    int (WINAPI *Next)(SpellingMistakes *self, SpellingMistake **mistake);
} SpellingMistakesCalls;

struct SpellingMistakes {
    const SpellingMistakesCalls *calls;
};

SIZED(SpellingMistakesCalls, IEnumSpellingErrorVtbl);
SAME(SpellingMistakesCalls, Release, IEnumSpellingErrorVtbl, Release);
SAME(SpellingMistakesCalls, Next, IEnumSpellingErrorVtbl, Next);

/* ISpellChecker. */
typedef struct SpellingDictionary SpellingDictionary;
typedef struct SpellingDictionaryCalls {
    int (WINAPI *QueryInterface)(SpellingDictionary *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(SpellingDictionary *self);
    unsigned int (WINAPI *Release)(SpellingDictionary *self);
    int (WINAPI *LanguageTag)(SpellingDictionary *self, unsigned short **tag);
    int (WINAPI *Check)(SpellingDictionary *self, const unsigned short *text, SpellingMistakes **mistakes);
    int (WINAPI *Suggest)(SpellingDictionary *self, const unsigned short *word, SpellingStrings **words);
    int (WINAPI *Add)(SpellingDictionary *self, const unsigned short *word);
    int (WINAPI *Ignore)(SpellingDictionary *self, const unsigned short *word);
    int (WINAPI *AutoCorrect)(SpellingDictionary *self, const unsigned short *from, const unsigned short *to);
    int (WINAPI *GetOptionValue)(SpellingDictionary *self, const unsigned short *option, unsigned char *value);
    int (WINAPI *OptionIds)(SpellingDictionary *self, SpellingStrings **ids);
    int (WINAPI *Id)(SpellingDictionary *self, unsigned short **id);
    int (WINAPI *LocalizedName)(SpellingDictionary *self, unsigned short **name);
    int (WINAPI *AddChanged)(SpellingDictionary *self, void *handler, unsigned int *cookie);
    int (WINAPI *RemoveChanged)(SpellingDictionary *self, unsigned int cookie);
    int (WINAPI *GetOptionDescription)(SpellingDictionary *self, const unsigned short *option, void **description);
    int (WINAPI *ComprehensiveCheck)(SpellingDictionary *self, const unsigned short *text, SpellingMistakes **mistakes);
} SpellingDictionaryCalls;

struct SpellingDictionary {
    const SpellingDictionaryCalls *calls;
};

SIZED(SpellingDictionaryCalls, ISpellCheckerVtbl);
SAME(SpellingDictionaryCalls, Release, ISpellCheckerVtbl, Release);
SAME(SpellingDictionaryCalls, Check, ISpellCheckerVtbl, Check);
SAME(SpellingDictionaryCalls, Suggest, ISpellCheckerVtbl, Suggest);
SAME(SpellingDictionaryCalls, Add, ISpellCheckerVtbl, Add);
SAME(SpellingDictionaryCalls, Ignore, ISpellCheckerVtbl, Ignore);

/* ISpellCheckerFactory. */
typedef struct SpellingFactory SpellingFactory;
typedef struct SpellingFactoryCalls {
    int (WINAPI *QueryInterface)(SpellingFactory *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(SpellingFactory *self);
    unsigned int (WINAPI *Release)(SpellingFactory *self);
    int (WINAPI *SupportedLanguages)(SpellingFactory *self, SpellingStrings **languages);
    int (WINAPI *IsSupported)(SpellingFactory *self, const unsigned short *language, int *supported);
    int (WINAPI *CreateSpellChecker)(SpellingFactory *self, const unsigned short *language, SpellingDictionary **made);
} SpellingFactoryCalls;

struct SpellingFactory {
    const SpellingFactoryCalls *calls;
};

SIZED(SpellingFactoryCalls, ISpellCheckerFactoryVtbl);
SAME(SpellingFactoryCalls, Release, ISpellCheckerFactoryVtbl, Release);
SAME(SpellingFactoryCalls, SupportedLanguages, ISpellCheckerFactoryVtbl, get_SupportedLanguages);
SAME(SpellingFactoryCalls, CreateSpellChecker, ISpellCheckerFactoryVtbl, CreateSpellChecker);

/* A word written twice, which is no misspelled one. */
static const int spellingRepeated = 3;
VALUE(CORRECTIVE_ACTION_DELETE, 3);
