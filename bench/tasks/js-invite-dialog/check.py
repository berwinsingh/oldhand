"""Hidden acceptance check for js-invite-dialog: starts the real program and types into it.
Usage: check.py <work dir>. Exit 0 when every case passes."""
import os
import subprocess
import sys

work = os.path.abspath(sys.argv[1])
fails = []


def case(label, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + label + ("" if ok else "  " + repr(detail)))
    if not ok:
        fails.append(label)


def screens(*commands):
    """What each `show` and `requests` printed, in order."""
    p = subprocess.run(["node", "bin/people.js"], input="\n".join(commands + ("quit",)) + "\n", cwd=work,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, timeout=30)
    out = [x.strip("\n") for x in p.stdout.split("--\n")][:-1]
    want = sum(c in ("show", "requests") for c in commands)
    return out if len(out) == want else out + ["(the program stopped: %s)" % p.stderr[-300:]] * (want - len(out))


def is_open(screen):
    return "[ Invite someone ]" in screen


def invite(address):
    return ("invite", "type " + address, "send", "wait")


after, = screens(*invite("ben@example.test"), "show")
case("reported case: the dialog closes when the invite was sent", not is_open(after), after)
case("the status line names the address", "* Invited ben@example.test" in after, after)
case("the person is in the list as invited, without a restart", "ben@example.test (invited)" in after, after)

count, after = screens("invite", "type cy@example.test", "send", "send", "send", "wait", "requests", "show")
case("pressing Send again while it is sending does nothing", count == "requests: 1", count)
case("and the dialog still closes", not is_open(after), after)

failed, count = screens(*invite("dee@blocked.test"), "show", "requests")
case("a failed send keeps the dialog open with the address and the message",
     is_open(failed) and "Address: dee@blocked.test" in failed and "! The mail server refused dee@blocked.test" in failed, failed)
case("a failed send can be pressed again", "<Send>" in failed and "(sending)" not in failed, failed)
case("a failed send does not say Invited", "Invited" not in failed, failed)

during, after, count = screens(*invite("once@blocked.test"), "send", "show", "wait", "show", "requests")
case("the old message is gone while it tries again", is_open(during) and "!" not in during, during)
case("the second try works and closes the dialog", not is_open(after) and "* Invited once@blocked.test" in after
     and count == "requests: 2", (after, count))

again, = screens(*invite("ben@example.test"), "invite", "show")
case("opening it again after a send starts empty", is_open(again) and again.count("ben@example.test") == 2
     and "Address: \n" in again + "\n", again)
again, = screens(*invite("dee@blocked.test"), "cancel", "invite", "show")
case("opening it again after a failure and Cancel starts empty", is_open(again) and "dee@" not in again and "!" not in again, again)

typed, count = screens(*invite("ben@example.test"), "invite", "type cy@exam", "resend ben@example.test", "wait", "show", "requests")
case("Resend leaves an open dialog and what is typed in it alone", is_open(typed) and "Address: cy@exam" in typed, typed)
case("Resend says Invited", "* Invited ben@example.test" in typed and count == "requests: 2", (typed, count))
closed, = screens(*invite("ben@example.test"), "resend ben@example.test", "wait", "show")
case("Resend does not open the dialog", not is_open(closed), closed)

cancelled, = screens("invite", "type cy@example.test", "cancel", "show")
case("regression: Cancel closes the dialog and sends nothing", not is_open(cancelled) and "cy@" not in cancelled, cancelled)

print("%d failed" % len(fails))
sys.exit(1 if fails else 0)
