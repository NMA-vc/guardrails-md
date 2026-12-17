"""Linux test probe. Watch a synthetic file without opening it."""
import ctypes
import os
import sys

libc = ctypes.CDLL(None, use_errno=True)
fd = libc.inotify_init1(os.O_NONBLOCK)
if fd < 0 or libc.inotify_add_watch(fd, os.fsencode(sys.argv[1]), 0x20) < 0:
    raise OSError(ctypes.get_errno(), "Cannot watch fixture")
print("ready", flush=True)
sys.stdin.readline()
try:
    if os.read(fd, 65536):
        sys.exit("IN_OPEN observed on .env")
except BlockingIOError:
    pass
