/* What Platform.Linux calls of Enchant 2: its dictionaries, a word checked,
   what it may have been meant to be, and one learned. Only
   src/generate-enchant.sh reads this; no C is compiled into the package.

   Enchant's header is not on the machines this package is written on, so this
   stands in for it, as packages/audio-alsa/include/alsa.h does for ALSA's.
   With PLATFORM_ENCHANT_HEADERS defined, Enchant's own is included first, and
   the compiler then checks every function here against it (generate-enchant.sh
   check-headers; CI's display job runs it). */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_ENCHANT_HEADERS
#include <enchant.h>
#else
typedef struct _EnchantBroker EnchantBroker;
typedef struct _EnchantDict EnchantDict;
typedef void (*EnchantDictDescribeFn)(const char *lang_tag, const char *provider_name, const char *provider_desc, const char *provider_file, void *user_data);
#endif

EnchantBroker *enchant_broker_init(void);
void enchant_broker_free(EnchantBroker *broker);
void enchant_broker_list_dicts(EnchantBroker *broker, EnchantDictDescribeFn fn, void *user_data);
EnchantDict *enchant_broker_request_dict(EnchantBroker *broker, const char *tag);
void enchant_broker_free_dict(EnchantBroker *broker, EnchantDict *dict);

/* Zero for a word that is right, more for one that is not, less for a failure.
   A length is in bytes; Enchant has it as a ssize_t. */
int enchant_dict_check(EnchantDict *dict, const char *word, long len);
char **enchant_dict_suggest(EnchantDict *dict, const char *word, long len, size_t *out_n_suggs);
void enchant_dict_free_string_list(EnchantDict *dict, char **string_list);

/* Why the last call on the dictionary failed, the dictionary's own until the
   next; null for one that did not. */
const char *enchant_dict_get_error(EnchantDict *dict);
void enchant_dict_add(EnchantDict *dict, const char *word, long len);
