#!/usr/bin/env python3
"""Runs the real ledger.py on 32 copies of the example project, one per
combination of the five shortcuts on the page, and saves what it printed.

    python3 site/scripts/make-verdicts.py      writes site/src/verdicts.json

Each copy is a fresh git repository in a temporary folder. The fix is broken on
purpose by mutate.py and the example's own review is recorded, then the bug goes
back in for the setting that asks for it, then the checks run. The checks are real
commands against the real importer, run and recorded by `ledger.py run`. The
page only looks the answers up; it computes no verdict of its own.
"""
import concurrent.futures
import datetime
import hashlib
import itertools
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
EXAMPLE = os.path.join(ROOT, "examples", "csv-import-dupes")
LEDGER = os.path.join(ROOT, "skills", "oldhand", "scripts", "ledger.py")
MUTATE = os.path.join(ROOT, "skills", "oldhand-build", "scripts", "mutate.py")
TEST = "python3 -m unittest tests.test_importer.WriteBatchTest.test_retry_after_failure_after_insert_stores_batch_once"
TASK = ".oldhand/csv-import-dupes"
FLAGS = ["bug", "messy", "finding", "lead", "edit"]
PY = "python3 -m importer"
DB = TASK + "/qa/%s.db"

CHECKS = [
    ("AC1", "IMPORTER_FAULTS=progress:1 {py} import samples/products.csv --db {db} --batch-size 2 --retries 3"
            " && {py} list --db {db} | grep 'rows=5.stored=5'"),
    ("AC2", "IMPORTER_FAULTS=progress:1 {py} import %s/qa/messy.tsv --db {db} --batch-size 2 --retries 3"
            " && {py} list --db {db} | grep 'rows=3.stored=3'" % TASK),
    ("R1", "{py} import samples/products.csv --db {db} --batch-size 2 | grep '5 rows in 3 batches'"),
    ("R2", "{py} import samples/products.csv --db {db} --dry-run | grep 'nothing written' && test ! -e {db}"),
    ("R3", "{py} import samples/products.csv --db {db} --retries 1 --batch-size 5 && {py} list --db {db}"),
    ("R4", "{py} import %s/qa/bad.csv --db {db}; test $? -eq 2" % TASK),
]


def sh(argv, cwd, ok=(0,), **kw):
    env = dict(os.environ, GIT_AUTHOR_DATE="2026-10-10T19:00:00Z", GIT_COMMITTER_DATE="2026-10-10T19:00:00Z",
               PYTHONDONTWRITEBYTECODE="1")
    r = subprocess.run(argv, cwd=cwd, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kw)
    if r.returncode not in ok:
        raise SystemExit("%s\n%s" % (argv, r.stdout))
    return r


def one(on):
    tmp = tempfile.mkdtemp(prefix="oldhand-verdict-")
    try:
        repo = os.path.join(tmp, "importer")
        shutil.copytree(EXAMPLE, repo, ignore=shutil.ignore_patterns("oldhand", "__pycache__"))
        with open(os.path.join(EXAMPLE, "oldhand", "build", "diff.patch"), encoding="utf-8") as fh:
            fix = fh.read().split("diff --git a/tests/")[0]
        task = os.path.join(repo, TASK)
        os.makedirs(os.path.join(task, "qa"))
        shutil.copy(os.path.join(EXAMPLE, "oldhand", "contract.md"), task)
        with open(os.path.join(task, "qa", "messy.tsv"), "wb") as fh:
            fh.write(b"\xef\xbb\xbfsku\tname\tqty\r\n A-1 \t Mug \t 4 \r\nB-2\tCaf\xc3\xa9 cup\t2\r\nC-3\tTray \t1\r\n")
        with open(os.path.join(task, "qa", "bad.csv"), "w", encoding="utf-8") as fh:
            fh.write("sku,name,qty\nA-1,Mug,4\nB-2,Cup,lots\n")
        led = lambda *a, **kw: sh([sys.executable, LEDGER, *a], repo, **kw)
        git = lambda *a, **kw: sh(["git", "-c", "user.name=example", "-c", "user.email=example@example.com", *a], repo, **kw)
        git("init", "-q")
        git("apply", "-R", "-p1", "-", input=fix)
        git("add", "-A")
        git("commit", "-qm", "before the fix")
        git("apply", "-p1", "-", input=fix)
        led("init", "--dir", TASK, "--title", "Fix duplicate batches on CSV import retry")
        led("sync", "--dir", TASK)
        sh([sys.executable, MUTATE, "--file", "importer/batches.py", "--find", "conn.rollback()", "--replace", "pass",
            "--test", TEST, "--ledger", TASK, "--id", "AC1"], repo)
        shutil.copy(os.path.join(EXAMPLE, "oldhand", "review.md"), task)
        led("record", "--dir", TASK, "--id", "AC1", "--kind", "review", "--status", "pass", "--evidence", TASK + "/review.md",
            "--by", "agent", "--cmd", "oldhand-review")
        if "bug" in on:
            git("apply", "-R", "-p1", "-", input=fix)
        for cid, line in CHECKS:
            if cid == "AC2" and "messy" in on:
                continue
            lead = ["--lead"] if cid == "AC1" and "lead" not in on else []
            led("run", "--dir", TASK, "--id", cid, "--kind", "e2e", "--by", "agent", *lead, "--",
                line.format(py=PY, db=DB % cid), ok=(0, 1))
        led("finding", "add", "--dir", TASK, "--sev", "medium", "--lens", "correctness", "--where",
            "tests/test_importer.py:85", "--text", "regression check does not guard the failed COMMIT")
        if "finding" not in on:
            led("finding", "resolve", "--dir", TASK, "--id", "F1", "--how", "fixed", "--note", "second focused check added")
        if "edit" in on:
            with open(os.path.join(repo, "importer", "cli.py"), "a", encoding="utf-8") as fh:
                fh.write("\n# one more tweak\n")
        r = led("verdict", "--dir", TASK, ok=(0, 1, 2, 3))
        text = r.stdout.replace(os.path.realpath(tmp), "~").replace(tmp, "~")
        reasons = re.findall(r"^  - (.*)$", text.split("Reasons:")[1].split("Notes:")[0], re.M)
        return {"on": [f for f in FLAGS if f in on], "verdict": re.match(r"VERDICT: (.+)", text).group(1),
                "exit": r.returncode, "reasons": reasons}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    combos = [set(c) for n in range(len(FLAGS) + 1) for c in itertools.combinations(FLAGS, n)]
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        results = list(pool.map(one, combos))
    with open(LEDGER, "rb") as fh:
        digest = hashlib.sha256(fh.read()).hexdigest()
    with open(os.path.join(ROOT, ".claude-plugin", "plugin.json"), encoding="utf-8") as fh:
        version = json.load(fh)["version"]
    out = {"recorded": datetime.date.today().isoformat(), "version": version, "python": platform.python_version(),
           "ledger_sha256": digest,
           "results": {"+".join(r.pop("on")) or "none": r for r in results}}
    with open(os.path.join(HERE, "..", "src", "verdicts.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    count = {}
    for r in results:
        count[r["verdict"]] = count.get(r["verdict"], 0) + 1
    print(count)


if __name__ == "__main__":
    main()
