# Lean mode

One agent, no sub-agents, no stage files beyond the contract and the report. It keeps
what makes the verdict mean something: numbered criteria, a regression check proven by
mutation, the lead's own end-to-end run, and the verdict `ledger.py` computes. It drops
the trace, rca, research and plan files, the review panel and the QA fan-out. Because nobody else
reviewed the change, the verdict reads `VERIFIED (lean: no independent review)`: pass that on as it is.

## When

- The user asks for it: `/oldhand --lean ...`, "lean", "quick run", "no sub-agents".
- The request is small: one or two files, and the cause is shown by a failing test or
  a short read of one code path.

Switch to the full route, and say so in one line (`Switching to the full route: <why>`),
when any of these shows up: the change needs more than three files; the cause is
still unclear after reading the code path the request names and its callers; a
criterion can only be proved in a browser or on a desktop; or the change touches
auth, permissions, money, data deletion, migrations, secrets, a public API, or who can see,
export or receive personal data. `LEDGER sync` refuses `Route: lean` for those. A fix that only
reads, matches or cleans personal data, such as emails in an import, can stay lean. Switching is one edit, `Route: full` in the
contract, then `LEDGER sync`.

## Steps

LEDGER is `python3 "${CLAUDE_SKILL_DIR}/scripts/ledger.py"` and MUTATE is
`python3 "${CLAUDE_SKILL_DIR}/../oldhand-build/scripts/mutate.py"`, where
`${CLAUDE_SKILL_DIR}` is the oldhand skill folder. Run them one at a time, from the
repository root. These steps replace the conductor's Steps 2 to 4 and its checklist; still
run `LEDGER where` first, to continue a task or to record an escape on an earlier one
(`LEDGER escape --help`).

1. **Contract.** No need to read oldhand-contract. Write `.oldhand/<task>/contract.md`:

   ```markdown
   # <title>
   Source: prompt  ·  Mode: implement  ·  Route: lean
   Touches: none
   <the request in two lines>
   - AC1: <a behaviour the request asks for> (proof: e2e)
   - R1: <a behaviour that must keep working> (proof: e2e)
   ```

   Each one is observable; a pure helper may be `(proof: unit)`. Every rule the request
   states is its own criterion: a stated edge case is not optional. Run `LEDGER init
   --dir .oldhand/<task> --title "<title>"`, then `LEDGER sync`, and tell the user the
   criteria in a few lines.
2. **Build.** Read the code path the request names and every caller of what you
   change. Make the smallest change at the shared point. Write one focused regression
   check that fails without the fix, run the project's tests, and break the
   fixed line, once per separate fix:
   `MUTATE --file <path> --find "<the fixed text>" --replace "<the broken text>" --test
   "<that check>" --ledger .oldhand/<task> --id <criterion>`; it must say KILLED. After SURVIVED,
   strengthen the test and run the same break again; when the line is gone or the break changes
   nothing, `LEDGER void --check C<n> --reason "<why>"`. Record the
   test runs with `LEDGER run --id <criterion> --kind unit --by lead:<model> -- <the real
   command>` (or `--kind integration`): the ledger runs it and sets pass or fail itself.
3. **Review, by you.** Read the whole diff once against every criterion and ask: which
   input would still break it, did any caller's behaviour change, is every stated rule
   covered. Record a high or medium problem with `LEDGER finding add`, fix it, and
   resolve it; list lows in the report.
4. **QA, by you.** Run every criterion through the real entry point (the CLI, the HTTP
   endpoint, the page) with the input the request names, plus the edge cases it states for
   that criterion, and record each one: `LEDGER run --id <AC> --kind e2e --by lead:<model> --lead
   -- <the exact command>` when the command's exit code decides it, else `LEDGER record
   --id <AC> --kind e2e --status pass|fail --evidence <file> --by lead:<model> --cmd
   "<what you did>" --lead` with the output you relied on saved under `.oldhand/<task>/qa/`.
5. **Verdict.** Run `LEDGER verdict`. NOT YET goes back to step 2 for the named
   criterion, inside the round caps. Write a short `report.md` from `LEDGER report`
   (verdict, criteria, what was not verified, lessons or "none worth keeping") and end with
   the verdict line it printed.

Never write VERIFIED, done or fixed by hand: the verdict is the script's.
