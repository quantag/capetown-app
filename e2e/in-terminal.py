# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
"""Runs a program in a terminal of its own, on Linux, macOS and FreeBSD alike.   python3 in-terminal.py COLS ROWS program args..."""
import fcntl, os, pty, select, struct, sys, termios

cols, rows = int(sys.argv[1]), int(sys.argv[2])
go, ready = os.pipe()
pid, tty = pty.fork()
if pid == 0:
    os.close(ready)
    os.read(go, 1)  # starts only when the terminal has its size
    os.close(go)
    os.execvp(sys.argv[3], sys.argv[3:])
os.close(go)
fcntl.ioctl(tty, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
os.write(ready, b"x")
os.close(ready)
inputs = [0, tty]
while True:
    for fd in select.select(inputs, [], [])[0]:
        try:
            data = os.read(fd, 65536)
        except OSError:
            data = b""
        if fd == 0:
            if not data:
                inputs.remove(0)
            while data:
                data = data[os.write(tty, data):]
        elif data:
            while data:
                data = data[os.write(1, data):]
        else:
            status = os.waitpid(pid, 0)[1]
            sys.exit(os.waitstatus_to_exitcode(status) & 255)
