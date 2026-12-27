import { dlopen, ptr } from "bun:ffi";

// The decoder has already loaded its bundle and opened its pipes. Apply to
// every Bun thread. Default EPERM also covers unknown future syscalls.
export function restrictLinuxDecoder() {
  const api = dlopen("libseccomp.so.2", {
    seccomp_init: { args: ["u32"], returns: "ptr" },
    seccomp_attr_set: { args: ["ptr", "i32", "u32"], returns: "i32" },
    seccomp_syscall_resolve_name: { args: ["ptr"], returns: "i32" },
    seccomp_rule_add_array: {
      args: ["ptr", "u32", "i32", "u32", "ptr"],
      returns: "i32",
    },
    seccomp_load: { args: ["ptr"], returns: "i32" },
  }).symbols;
  const filter = api.seccomp_init(0x50001); // SCMP_ACT_ERRNO(EPERM)
  if (!filter || api.seccomp_attr_set(filter, 4, 1) !== 0)
    // SCMP_FLTATR_CTL_TSYNC
    throw Error("Cannot synchronize decoder restrictions");
  const allowed = [
    "read",
    "write",
    "readv",
    "writev",
    "close",
    "fstat",
    "lseek",
    "fcntl",
    "recvfrom",
    "sendto",
    "getsockopt",
    "shutdown",
    "epoll_ctl",
    "epoll_wait",
    "epoll_pwait",
    "epoll_pwait2",
    "poll",
    "ppoll",
    "pselect6",
    "eventfd2",
    "timerfd_create",
    "timerfd_settime",
    "brk",
    "mmap",
    "mremap",
    "munmap",
    "madvise",
    "mprotect",
    "mincore",
    "rt_sigaction",
    "rt_sigpending",
    "futex_waitv",
    "getcpu",
    "gettid",
    "set_robust_list",
    "rseq",
    "membarrier",
    "rt_sigprocmask",
    "rt_sigreturn",
    "sigaltstack",
    "futex",
    "sched_yield",
    "sched_getaffinity",
    "getpid",
    "getuid",
    "getrandom",
    "clock_gettime",
    "gettimeofday",
    "nanosleep",
    "clock_nanosleep",
    "getrusage",
    "restart_syscall",
    "exit",
    "exit_group",
  ];
  for (const name of allowed) {
    const id = api.seccomp_syscall_resolve_name(ptr(Buffer.from(name + "\0")));
    if (
      id >= 0 &&
      api.seccomp_rule_add_array(filter, 0x7fff0000, id, 0, null) !== 0
    )
      throw Error("Cannot allow decoder operation");
  }
  // libc tries clone3 first. Force its legacy fallback so seccomp can
  // check the scalar flags. Only threads sharing this process are allowed.
  const clone3 = api.seccomp_syscall_resolve_name(ptr(Buffer.from("clone3\0")));
  if (
    clone3 >= 0 &&
    api.seccomp_rule_add_array(filter, 0x50026, clone3, 0, null) !== 0
  )
    throw Error("Cannot restrict clone3");
  const clone = api.seccomp_syscall_resolve_name(ptr(Buffer.from("clone\0")));
  const thread = Buffer.alloc(24); // struct scmp_arg_cmp, arg 0, SCMP_CMP_MASKED_EQ
  thread.writeUInt32LE(7, 4);
  thread.writeBigUInt64LE(0x10900n, 8); // CLONE_THREAD | CLONE_SIGHAND | CLONE_VM
  thread.writeBigUInt64LE(0x10900n, 16);
  if (
    clone < 0 ||
    api.seccomp_rule_add_array(filter, 0x7fff0000, clone, 1, ptr(thread)) !== 0
  )
    throw Error("Cannot restrict clone");
  if (api.seccomp_load(filter) !== 0)
    throw Error("Cannot apply decoder filter");
}
