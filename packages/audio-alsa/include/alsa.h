/* What Platform.Audio.Alsa calls of ALSA's library: its cards and what they
   play and record, and a PCM opened, set up, written and read. Only
   src/generate.sh reads this; no C is compiled into the package.

   ALSA's headers are not on the machines this package is written on, and
   asoundlib.h is some thousands of declarations of which these are wanted. So
   this stands in for it, as packages/platform-terminal/include/win32.h does for
   the Windows SDK's. On Linux, with PLATFORM_ALSA_HEADERS defined, ALSA's own
   is included first, and the compiler then checks every function and constant
   here against it (generate.sh check-headers; CI's ALSA job runs it). */
#pragma once

#ifdef PLATFORM_ALSA_HEADERS
#include <alsa/asoundlib.h>
#define CONSTANT(name, value) _Static_assert((int)(name) == (value), #name " is not " #value)
#else
#define CONSTANT(name, value) static const int name = value
/* The last is a va_list, which no system passes as anything but a pointer;
   nothing here reads it. */
typedef void (*snd_local_error_handler_t)(const char *file, int line, const char *function, int error, const char *format, void *arguments);
typedef struct _snd_pcm snd_pcm_t;
typedef struct _snd_ctl snd_ctl_t;
typedef struct _snd_pcm_info snd_pcm_info_t;
typedef struct _snd_pcm_hw_params snd_pcm_hw_params_t;
typedef struct _snd_pcm_sw_params snd_pcm_sw_params_t;
typedef struct _snd_ctl_card_info snd_ctl_card_info_t;
typedef unsigned long snd_pcm_uframes_t;
typedef long snd_pcm_sframes_t;
typedef enum _snd_pcm_stream {
    SND_PCM_STREAM_PLAYBACK = 0,
    SND_PCM_STREAM_CAPTURE = 1
} snd_pcm_stream_t;
typedef enum _snd_pcm_access {
    SND_PCM_ACCESS_RW_INTERLEAVED = 3
} snd_pcm_access_t;
typedef enum _snd_pcm_format {
    SND_PCM_FORMAT_FLOAT_LE = 14
} snd_pcm_format_t;
#endif

CONSTANT(SND_PCM_NONBLOCK, 1);
#ifdef PLATFORM_ALSA_HEADERS
CONSTANT(SND_PCM_STREAM_PLAYBACK, 0);
CONSTANT(SND_PCM_STREAM_CAPTURE, 1);
CONSTANT(SND_PCM_ACCESS_RW_INTERLEAVED, 3);
CONSTANT(SND_PCM_FORMAT_FLOAT_LE, 14);
#endif

const char *snd_strerror(int errnum);
snd_local_error_handler_t snd_lib_error_set_local(snd_local_error_handler_t func);

int snd_card_next(int *card);
int snd_ctl_open(snd_ctl_t **ctl, const char *name, int mode);
int snd_ctl_close(snd_ctl_t *ctl);
int snd_ctl_card_info(snd_ctl_t *ctl, snd_ctl_card_info_t *info);
int snd_ctl_card_info_malloc(snd_ctl_card_info_t **ptr);
void snd_ctl_card_info_free(snd_ctl_card_info_t *obj);
const char *snd_ctl_card_info_get_id(const snd_ctl_card_info_t *obj);
const char *snd_ctl_card_info_get_name(const snd_ctl_card_info_t *obj);
int snd_ctl_pcm_next_device(snd_ctl_t *ctl, int *device);
int snd_ctl_pcm_info(snd_ctl_t *ctl, snd_pcm_info_t *info);
int snd_pcm_info_malloc(snd_pcm_info_t **ptr);
void snd_pcm_info_free(snd_pcm_info_t *obj);
const char *snd_pcm_info_get_name(const snd_pcm_info_t *obj);
void snd_pcm_info_set_device(snd_pcm_info_t *obj, unsigned int val);
void snd_pcm_info_set_subdevice(snd_pcm_info_t *obj, unsigned int val);
void snd_pcm_info_set_stream(snd_pcm_info_t *obj, snd_pcm_stream_t val);

int snd_pcm_open(snd_pcm_t **pcm, const char *name, snd_pcm_stream_t stream, int mode);
int snd_pcm_close(snd_pcm_t *pcm);
int snd_pcm_nonblock(snd_pcm_t *pcm, int nonblock);
int snd_pcm_set_params(snd_pcm_t *pcm, snd_pcm_format_t format, snd_pcm_access_t access,
                       unsigned int channels, unsigned int rate, int soft_resample, unsigned int latency);
int snd_pcm_get_params(snd_pcm_t *pcm, snd_pcm_uframes_t *buffer_size, snd_pcm_uframes_t *period_size);
int snd_pcm_hw_params_malloc(snd_pcm_hw_params_t **ptr);
void snd_pcm_hw_params_free(snd_pcm_hw_params_t *obj);
int snd_pcm_hw_params_any(snd_pcm_t *pcm, snd_pcm_hw_params_t *params);
int snd_pcm_hw_params_set_rate_resample(snd_pcm_t *pcm, snd_pcm_hw_params_t *params, unsigned int val);
int snd_pcm_hw_params_set_access(snd_pcm_t *pcm, snd_pcm_hw_params_t *params, snd_pcm_access_t access);
int snd_pcm_hw_params_set_format(snd_pcm_t *pcm, snd_pcm_hw_params_t *params, snd_pcm_format_t val);
int snd_pcm_hw_params_set_channels(snd_pcm_t *pcm, snd_pcm_hw_params_t *params, unsigned int val);
int snd_pcm_hw_params_set_rate(snd_pcm_t *pcm, snd_pcm_hw_params_t *params, unsigned int val, int dir);
int snd_pcm_hw_params_set_period_size_near(snd_pcm_t *pcm, snd_pcm_hw_params_t *params, snd_pcm_uframes_t *val, int *dir);
int snd_pcm_hw_params_set_buffer_size_near(snd_pcm_t *pcm, snd_pcm_hw_params_t *params, snd_pcm_uframes_t *val);
int snd_pcm_hw_params(snd_pcm_t *pcm, snd_pcm_hw_params_t *params);
int snd_pcm_sw_params_malloc(snd_pcm_sw_params_t **ptr);
void snd_pcm_sw_params_free(snd_pcm_sw_params_t *obj);
int snd_pcm_sw_params_current(snd_pcm_t *pcm, snd_pcm_sw_params_t *params);
int snd_pcm_sw_params_set_avail_min(snd_pcm_t *pcm, snd_pcm_sw_params_t *params, snd_pcm_uframes_t val);
int snd_pcm_sw_params(snd_pcm_t *pcm, snd_pcm_sw_params_t *params);
int snd_pcm_start(snd_pcm_t *pcm);
int snd_pcm_drop(snd_pcm_t *pcm);
int snd_pcm_wait(snd_pcm_t *pcm, int timeout);
int snd_pcm_recover(snd_pcm_t *pcm, int err, int silent);
snd_pcm_sframes_t snd_pcm_writei(snd_pcm_t *pcm, const void *buffer, snd_pcm_uframes_t size);
snd_pcm_sframes_t snd_pcm_readi(snd_pcm_t *pcm, void *buffer, snd_pcm_uframes_t size);
