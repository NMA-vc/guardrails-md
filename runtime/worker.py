"""One Linux process per computation. Never import or parse guest code before lock()."""
import ctypes as c
import errno
import json
import math
import os
import resource
import socket  # Preload so tests can exercise socket creation itself after the lock.
import sys


def lock():
    if not sys.flags.isolated or not sys.flags.no_site or os.uname().sysname != "Linux":
        raise RuntimeError("unsupported interpreter")
    lib = c.CDLL("libseccomp.so.2")
    os.environ.clear()
    os.closerange(3, 2**31 - 1)
    for limit, ceiling in (
        (resource.RLIMIT_CORE, 0), (resource.RLIMIT_FSIZE, 0),
        (resource.RLIMIT_NOFILE, 3), (resource.RLIMIT_AS, 128 * 1024**2),
        (resource.RLIMIT_CPU, 2),
    ):
        resource.setrlimit(limit, (ceiling, ceiling))

    libc = c.CDLL(None)
    if libc.prctl(4, 0, 0, 0, 0) or libc.prctl(38, 1, 0, 0, 0):  # dumpable, no_new_privs
        raise RuntimeError("prctl")
    lib.seccomp_init.restype = c.c_void_p
    lib.seccomp_rule_add_array.argtypes = [c.c_void_p, c.c_uint, c.c_int, c.c_uint, c.c_void_p]
    lib.seccomp_load.argtypes = [c.c_void_p]
    ctx = lib.seccomp_init(0x00050000 | errno.EPERM)  # SCMP_ACT_ERRNO
    if not ctx:
        raise RuntimeError("seccomp_init")

    class Compare(c.Structure):
        _fields_ = [('arg', c.c_uint), ('op', c.c_int), ('a', c.c_uint64), ('b', c.c_uint64)]

    def allow(name, *conditions):
        number = lib.seccomp_syscall_resolve_name(name.encode('ascii'))
        args = (Compare * len(conditions))(*conditions)
        if number < 0 or lib.seccomp_rule_add_array(ctx, 0x7fff0000, number, len(args), args):
            raise RuntimeError("seccomp_rule")

    # SCMP_CMP_EQ = 4, SCMP_CMP_MASKED_EQ = 7. Only private anonymous,
    # non-executable mappings. No open, socket, clone, exec, kill or IPC.
    allow("read", Compare(0, 4, 0, 0))
    allow("write", Compare(0, 4, 1, 0))
    allow("mmap", Compare(2, 7, 4, 0), Compare(3, 7, 0x23, 0x22))
    for name in ("exit", "exit_group", "brk", "munmap", "futex", "rt_sigreturn"):
        allow(name)
    if lib.seccomp_load(ctx):
        raise RuntimeError("seccomp_load")
    # The supervisor waits for a check on a path that would otherwise be readable.
    try:
        os.open("/dev/null", os.O_RDONLY)
    except PermissionError as exc:
        if exc.errno == errno.EPERM:
            return
    raise RuntimeError("self-test")


def main():
    lock()
    os.write(1, b'LOCKED\n')
    payload = json.loads(sys.stdin.buffer.read(98305))
    scope = {'data': payload['data'], 'math': math}
    exec(compile(payload['program'], '<compute>', 'exec'), scope)
    output = json.dumps(scope['result'], allow_nan=False, ensure_ascii=True).encode('ascii')
    if len(output) > 65536:
        os._exit(3)
    while output:
        output = output[os.write(1, output):]
    os._exit(0)


if __name__ == '__main__':
    try:
        main()
    except BaseException:
        os._exit(1)
