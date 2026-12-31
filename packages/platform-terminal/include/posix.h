/* What Platform.Terminal.System calls of the C library on macOS and Linux,
   chosen from the system's own headers: `sable bindgen` binds a C header
   whole, and <stdlib.h>, <unistd.h> and <fcntl.h> are hundreds of functions
   of which some fifteen are called. Only src/generate-posix.sh reads this; no
   C is compiled into the package.

   Nothing is said here that the system's headers do not check: they are
   included, so a function declared otherwise than they declare it is clang's
   error, each constant is worked out from theirs, and each struct, given
   field names of its own, is asserted to be laid out as theirs. */
#pragma once

/* The system the binding is for, as the script was asked: with another's
   headers every number here would be the wrong system's. */
#if defined(PLATFORM_MACOS) && !defined(__APPLE__)
#error "The binding for macOS is made from macOS's headers."
#elif defined(PLATFORM_LINUX) && !defined(__linux__)
#error "The binding for Linux is made from Linux's headers: set LINUX_SYSROOT."
#endif

#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stddef.h>
#include <stdlib.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <termios.h>
#include <unistd.h>
#ifdef __APPLE__
#include <libproc.h>
#endif

#define SAME(ours, field, theirs, its) \
    _Static_assert(offsetof(ours, field) == offsetof(theirs, its), #ours "." #field " is not where " #its " is")

/* struct termios. */
typedef struct TerminalMode {
    tcflag_t input;
    tcflag_t output;
    tcflag_t control;
    tcflag_t local;
#ifndef __APPLE__
    cc_t line;
#endif
    cc_t controls[NCCS];
    speed_t inputSpeed;
    speed_t outputSpeed;
} TerminalMode;

_Static_assert(sizeof(TerminalMode) == sizeof(struct termios), "TerminalMode is not a struct termios");
SAME(TerminalMode, input, struct termios, c_iflag);
SAME(TerminalMode, output, struct termios, c_oflag);
SAME(TerminalMode, control, struct termios, c_cflag);
SAME(TerminalMode, local, struct termios, c_lflag);
SAME(TerminalMode, controls, struct termios, c_cc);
SAME(TerminalMode, inputSpeed, struct termios, c_ispeed);

/* struct winsize. */
typedef struct WindowSize {
    unsigned short rows;
    unsigned short columns;
    unsigned short pixelWidth;
    unsigned short pixelHeight;
} WindowSize;

_Static_assert(sizeof(WindowSize) == sizeof(struct winsize), "WindowSize is not a struct winsize");
SAME(WindowSize, rows, struct winsize, ws_row);
SAME(WindowSize, columns, struct winsize, ws_col);

/* struct pollfd. */
typedef struct PollEntry {
    int descriptor;
    short wanted;
    short found;
} PollEntry;

_Static_assert(sizeof(PollEntry) == sizeof(struct pollfd), "PollEntry is not a struct pollfd");
SAME(PollEntry, descriptor, struct pollfd, fd);
SAME(PollEntry, wanted, struct pollfd, events);
SAME(PollEntry, found, struct pollfd, revents);

/* Descriptors. */
int open(const char *path, int flags, ...);
int close(int descriptor);
ssize_t read(int descriptor, void *bytes, size_t count);
ssize_t write(int descriptor, const void *bytes, size_t count);
int pipe(int ends[2]);
int fcntl(int descriptor, int command, ...);
int ioctl(int descriptor, unsigned long request, ...);
int poll(struct pollfd *descriptors, nfds_t count, int milliseconds);

/* Terminals. */
int ttyname_r(int descriptor, char *name, size_t size);

/* tcgetattr and tcsetattr, by names of our own that take a TerminalMode: a
   struct termios would be bound with them, and its fields are written otherwise
   in glibc 2.42 (the speeds are in unions), though they lie as they did. */
#ifdef __APPLE__
#define CALLED(name) __asm__("_" name)
#else
#define CALLED(name) __asm__(name)
#endif
#define IS(function, type) _Static_assert(__builtin_types_compatible_p(__typeof__(function), type), #function " is declared otherwise")
IS(tcgetattr, int(int, struct termios *));
IS(tcsetattr, int(int, int, const struct termios *));
int getTerminalMode(int descriptor, TerminalMode *mode) CALLED("tcgetattr");
int setTerminalMode(int descriptor, int when, const TerminalMode *mode) CALLED("tcsetattr");

/* Pseudoterminals. */
int posix_openpt(int flags);
int grantpt(int descriptor);
int unlockpt(int descriptor);
int ptsname_r(int descriptor, char *name, size_t size);

/* A signal to every program of this one's group. */
int kill(pid_t process, int signal);

static const int openReadWrite = O_RDWR;
static const int openNoTerminal = O_NOCTTY;
static const int openNonblocking = O_NONBLOCK;
static const int openCloseOnExec = O_CLOEXEC;
static const int getStatusFlags = F_GETFL;
static const int setStatusFlags = F_SETFL;
static const int setDescriptorFlags = F_SETFD;
static const int closeOnExec = FD_CLOEXEC;

static const int errorInterrupted = EINTR;
static const int errorTryAgain = EAGAIN;
static const int errorInputOutput = EIO;
static const int errorNotFound = ENOENT;
static const int errorPermission = EACCES;
static const int errorNoTerminal = ENXIO;

static const short pollReadable = POLLIN;
static const short pollWritable = POLLOUT;
static const short pollRefused = POLLNVAL;

static const unsigned long getWindowSize = TIOCGWINSZ;
static const unsigned long setWindowSize = TIOCSWINSZ;

static const int setModeNow = TCSANOW;
static const tcflag_t inputCooking = BRKINT | PARMRK | ISTRIP | INLCR | IGNCR | ICRNL | IXON;
static const tcflag_t localLines = ICANON;
static const tcflag_t localEcho = ECHO | ECHONL;
/* Of the two, that what is typed is shown: the other shows line ends alone. */
static const tcflag_t localShown = ECHO;
static const tcflag_t localExtended = IEXTEN;
static const tcflag_t localSignals = ISIG;
static const int controlLeast = VMIN;
static const int controlTime = VTIME;

static const int signalTerminalStop = SIGTSTP;

/* The thread's errno. */
#ifdef __APPLE__
int *__error(void);

/* The controlling terminal's device, by its number: poll() takes no
   /dev/tty on macOS. The number is a field of what proc_pidinfo answers,
   whose others are not bound. */
int proc_pidinfo(int process, int flavor, uint64_t argument, void *buffer, int size);
char *devname_r(dev_t device, mode_t type, char *name, int size);
pid_t getpid(void);
static const int processInfoFlavor = PROC_PIDTBSDINFO;
static const int processInfoSize = sizeof(struct proc_bsdinfo);
static const int processInfoTerminal = offsetof(struct proc_bsdinfo, e_tdev);
static const mode_t characterDevice = S_IFCHR;
#else
int *__errno_location(void);
#endif
