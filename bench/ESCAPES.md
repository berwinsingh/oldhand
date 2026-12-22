# From an escape to a benchmark task

An escape is a bug a user found after Oldhand printed VERIFIED. `ledger.py escapes` lists
the ones recorded in a project. Each says what a real run missed, which makes it a better
task than one somebody imagined.

This repository is public and the projects are not. Rebuild the kind of mistake and copy
nothing else: no code, names, addresses, screenshots or wording from the project. If the bug
cannot be explained without them, it does not become a task.

1. Write the kind of mistake in one sentence. For `js-invite-dialog`: "every check looked at
   the server and the email, and none at the screen after the button was pressed".
2. Build the smallest project where that mistake is easy to make, in the layout `README.md`
   describes: `repo/`, `prompt.md`, `check.py`, `naive/`, `reference/`, `task.json`.
3. Put every rule the hidden check enforces in `prompt.md`.
4. `naive/` is the fix that would have been called done the first time.
5. The check drives the real entry point and looks at what the user looks at.
6. Run `python3 bench/run.py selftest --task <id>`: the project as given and the naive fix fail the
   check, the reference passes, and the project's own tests pass in all three.

| task | what escaped | why no check caught it |
| --- | --- | --- |
| `js-invite-dialog` | A dialog stayed open after a successful send | 27 end-to-end checks passed; they covered the email, the link and the account, and none said what the screen shows after Send |

One task from one escape shows the mistake can be tested. It is not a failure rate.
