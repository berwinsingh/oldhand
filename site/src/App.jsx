import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@astryxdesign/core/Button";
import { Code } from "@astryxdesign/core/Code";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Switch } from "@astryxdesign/core/Switch";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Table, proportional } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import skillText from "../../skills/oldhand/SKILL.md?raw";
import reportText from "../../examples/csv-import-dupes/oldhand/report.md?raw";
import mutationText from "../../examples/csv-import-dupes/oldhand/build/mutation.txt?raw";
import batchesText from "../../examples/csv-import-dupes/importer/batches.py?raw";
import orchestrationText from "../../skills/oldhand/references/orchestration.md?raw";
import plugin from "../../.claude-plugin/plugin.json";
import verdicts from "./verdicts.json";
import { applyAnalyticsChoice, readAnalyticsChoice, saveAnalyticsChoice } from "./analytics.js";
import { BENCH_RUN } from "./bench-run.js";
import { benchData, mutationLog, pageData } from "./slices.js";

const benchRuns = import.meta.glob("../../bench/results/*/runs.jsonl", { query: "?raw", import: "default", eager: true });
const benchTasks = import.meta.glob("../../bench/tasks/*/task.json", { import: "default", eager: true });

const REPO = "https://github.com/berwinsingh/oldhand";
const BLOB = `${REPO}/blob/main/`;
const EXAMPLE_DIR = `${REPO}/tree/main/examples/csv-import-dupes`;
const REPORT = `${BLOB}examples/csv-import-dupes/oldhand/report.md`;
const TESTED = "2026-10-11";
const EXAMPLE = "Fix DOCQ-123. Prove: guest signup, reload, data persists.";
const NPX = "npx skills add berwinsingh/oldhand --skill '*' -g";
// ?live=1 lets the hand run on a software renderer and exposes it to the page tests.
const LIVE = new URLSearchParams(window.location.search).has("live");
const SOCIAL = new URLSearchParams(window.location.search).has("social-preview");

// Every command below was run on this date in a throwaway home folder, from a
// local checkout of this repository; the GitHub source serves the same files.
const installs = [
  {
    key: "any",
    label: "npx",
    blocks: [NPX],
    note:
      "Installs all eleven skills under ~/.agents/skills and links them for the agents it finds. Add -a cursor (or codex, github-copilot, gemini-cli, opencode, claude-code) to skip the picker.",
    tested: `Tested ${TESTED} on macOS with skills 1.7.2 for claude-code, codex, cursor, github-copilot, gemini-cli and opencode, from a local checkout of this repository.`,
    then: [
      ["Claude Code, Cursor, Copilot, Kiro, Antigravity", `/oldhand ${EXAMPLE}`],
      ["Codex", `$oldhand ${EXAMPLE}`],
      ["Gemini CLI, OpenCode, Amp, Goose", "Use the oldhand skill: fix DOCQ-123 and prove it end to end."],
    ],
  },
  {
    key: "claude",
    label: "Claude Code plugin",
    blocks: ["/plugin marketplace add berwinsingh/oldhand", "/plugin install oldhand@oldhand"],
    note: "Two separate prompts inside Claude Code, then a new session.",
    tested: `Tested ${TESTED} with Claude Code 2.1.274 (the claude plugin CLI, from a local checkout of this repository).`,
    then: [["Claude Code", `/oldhand:oldhand ${EXAMPLE}`]],
  },
  {
    key: "codex",
    label: "Codex plugin",
    blocks: ["codex plugin marketplace add berwinsingh/oldhand\ncodex plugin add oldhand@oldhand"],
    note: "Then restart Codex or start a new task.",
    tested: `Tested ${TESTED} with Codex CLI 0.146.0, from a local checkout of this repository.`,
    then: [["Codex", `$oldhand ${EXAMPLE}`]],
  },
  {
    key: "git",
    label: "git clone",
    blocks: [
      'git clone https://github.com/berwinsingh/oldhand ~/.oldhand\nmkdir -p ~/.agents/skills ~/.claude/skills\nfor s in ~/.oldhand/skills/*; do ln -sfn "$s" ~/.agents/skills/; ln -sfn "$s" ~/.claude/skills/; done',
    ],
    note:
      "~/.agents/skills is read by Codex, Cursor, Copilot, Gemini CLI, OpenCode, Amp, Roo, Goose, Droid and Junie; ~/.claude/skills by Claude Code. Update with git -C ~/.oldhand pull.",
    tested: `Tested ${TESTED} on macOS with git 2.55.0 and zsh 5.9 against a clone of this branch: eleven links in each folder, and running it twice changes nothing.`,
    then: [
      ["Claude Code, Cursor, Copilot", `/oldhand ${EXAMPLE}`],
      ["Codex", `$oldhand ${EXAMPLE}`],
    ],
  },
];

const stages = [
  ["contract", "The request becomes numbered criteria, each with the proof it needs."],
  ["trace", "The real code path, and every caller of what will change."],
  ["rca", "Root cause for bugs, with refuters trying to break it first."],
  ["research", "Looks for something to reuse in the codebase, the standard library, the platform, then dependencies."],
  ["plan", "The smallest complete change, with blast radius and rollback."],
  ["build", "The fix and one focused test, proven by breaking the fix on purpose and watching the test fail."],
  ["review", "Read-only reviewers, one lens each; the chair tries to refute every finding."],
  ["qa", "A sub-agent per scenario drives the real app and brings back evidence."],
  ["ship", "A script computes the verdict from the ledger."],
  ["learn", "The non-obvious lessons go where the project keeps its instructions."],
];

const tools = [
  ["ledger.py", "skills/oldhand/scripts/ledger.py", "records every check against the exact tree and computes the verdict"],
  ["qa.py", "skills/oldhand-qa/scripts/qa.py", "deals the scenario briefs and tallies the results"],
  ["mutate.py", "skills/oldhand-build/scripts/mutate.py", "breaks the fix on purpose and expects the test to fail"],
];

const data = pageData({ skill: skillText, report: reportText, orchestration: orchestrationText, plugin });
const bench = benchData(
  benchRuns[`../../bench/results/${BENCH_RUN}/runs.jsonl`],
  Object.fromEntries(Object.values(benchTasks).map((t) => [t.id, t.tier])),
);
const [benchDate, benchModel] = [BENCH_RUN.slice(0, 10), BENCH_RUN.slice(11)];
const plainArm = bench.arms.find((a) => a.key === "plain");
const criteriaIds = data.criteria.rows.map((row) => row[0]);
const diff = (data.diffStat || "").match(/(\d+) insertions?, (\d+) deletions? in (\d+) files?/) || [];
const proofLine = (re) => data.proof.find((item) => re.test(item)) || "";
const [f1Id, f1Sev, f1Lens, f1Status] = data.findings.rows[0] || [];
const skillLines = skillText.split("\n").length;
const mutation = mutationLog(mutationText);
const combos = Object.values(verdicts.results);
const verifiedCount = combos.filter((r) => r.verdict === "VERIFIED").length;

// The example run, step by step: every value is sliced from report.md.
const run = [
  ["contract", `${criteriaIds.length} criteria`, `${criteriaIds.join(", ")}, each proved end to end`],
  ["changed", `${diff[3]} files`, `${diff[1]} insertions, ${diff[2]} deletions`],
  ["tests", `${data.unitScore} OK`, proofLine(/unit suite/)],
  ["mutation", data.mutation, proofLine(/KILLED/)],
  ["review", `${f1Id} ${f1Sev}, ${f1Status}`, `${f1Lens} lens; ${data.findings.rows.length} finding in all`],
  ["qa", `${data.qaScore} pass`, proofLine(/QA \d+\/\d+ pass/)],
  ["lead", "own run", proofLine(/^lead's own run/)],
];

// The function the example fixed, as it is in the repository today.
const fixCode = batchesText.slice(batchesText.indexOf("    try:\n        faults.maybe_fail(\"insert\")")).trimEnd().split("\n");
const fixLine = fixCode.findIndex((l) => l.includes("conn.rollback()"));

// The five shortcuts, in the order make-verdicts.py names them.
const shortcuts = [
  ["bug", "Put the bug back", "The fix is reverted before the checks run."],
  ["messy", "Skip the messy file", "Nobody tries the file with odd spacing and Windows line endings."],
  ["finding", "Ignore the reviewer", "One medium finding stays open."],
  ["lead", "Skip the final look", "The lead’s own run of the main case is never recorded."],
  ["edit", "Tweak a file after testing", "One comment is added to cli.py after the checks have run."],
];

function inline(text) {
  return text.split(/(`[^`]*`)/g).map((part, i) =>
    part.startsWith("`") ? <Code key={i} size="inherit">{part.slice(1, -1)}</Code> : part,
  );
}

// The mark: an open hand, the old hand that signs the work off.
function Mark({ size = 26 }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="31" fill="currentColor" />
      <g className="mark-hand">
        <rect x="21" y="30" width="25" height="22" rx="7" />
        <rect x="21" y="17" width="5.6" height="20" rx="2.8" />
        <rect x="27.6" y="11" width="5.6" height="26" rx="2.8" />
        <rect x="34.2" y="13" width="5.6" height="24" rx="2.8" />
        <rect x="40.8" y="19" width="5.2" height="18" rx="2.6" />
        <rect x="11" y="33" width="5.6" height="16" rx="2.8" transform="rotate(-40 13.8 41)" />
      </g>
    </svg>
  );
}

// A markdown table slice from report.md or orchestration.md, as an Astryx Table.
function SliceTable({ data: tbl, label }) {
  if (!tbl) return null;
  const rows = tbl.rows.map((row, r) => ({ id: r, row }));
  const columns = tbl.header.map((h, c) => ({
    key: `c${c}`,
    header: h,
    width: proportional(c === 0 ? 1 : 2, { minWidth: 110 }),
    renderCell: (item) => <Text type="inherit">{inline(item.row[c] || "")}</Text>,
  }));
  return (
    <div className="table-wrap" role="region" aria-label={label}>
      <Table data={rows} columns={columns} idKey="id" density="compact" verticalAlign="top" />
    </div>
  );
}

function tabFromUrl() {
  const key = new URLSearchParams(window.location.search).get("agent");
  return installs.some((i) => i.key === key) ? key : installs[0].key;
}

function InstallSwitcher() {
  const [tab, setTab] = useState(tabFromUrl);
  const current = installs.find((i) => i.key === tab);

  // TabList moves focus on the arrow keys, Home and End; selection follows
  // focus (automatic activation, as in the WAI-ARIA tabs pattern).
  function onFocus(event) {
    const key = event.target.closest('[role="tab"]')?.id?.replace(/^tab-/, "");
    if (key && key !== tab && installs.some((i) => i.key === key)) setTab(key);
  }

  return (
    <div className="install">
      <div onFocus={onFocus}>
        <TabList value={tab} onChange={setTab} role="tablist" hasDivider aria-label="Install route">
          {installs.map((i) => (
            <Tab key={i.key} id={`tab-${i.key}`} value={i.key} label={i.label} panelId={`panel-${i.key}`} />
          ))}
        </TabList>
      </div>
      <div className="install-panel" role="tabpanel" id={`panel-${current.key}`} aria-labelledby={`tab-${current.key}`}>
        {current.blocks.map((block, n) => (
          <CodeBlock key={block} code={block} language="bash" title={`step ${n + 1}`} width="100%" />
        ))}
        <Text type="supporting" as="p" display="block">{current.note}</Text>
        <dl className="then">
          {current.then.map(([hosts, text]) => (
            <div key={hosts}>
              <dt>Then, in {hosts}</dt>
              <dd><Code>{text}</Code></dd>
            </div>
          ))}
        </dl>
        <Text type="supporting" as="p" display="block">
          {current.tested} Invocation per host:{" "}
          <Link href={`${BLOB}skills/oldhand/references/hosts.md`}>hosts.md</Link>.
        </Text>
      </div>
    </div>
  );
}

// Reads the visitor's motion wishes: the system setting first, then the page's own pause button.
function useStill() {
  const query = "(prefers-reduced-motion: reduce)";
  const [system, setSystem] = useState(() => matchMedia(query).matches);
  const [paused, setPaused] = useState(() => { try { return localStorage.getItem("oldhand-motion") === "paused"; } catch { return false; } });
  useEffect(() => {
    const list = matchMedia(query);
    const onChange = () => setSystem(list.matches);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, []);
  function toggle(e) {
    const next = !paused;
    // Pausing unpins the ten stages, so the page gets shorter: keep the pressed button where it was.
    const button = e.currentTarget;
    const before = button.getBoundingClientRect().top;
    flushSync(() => setPaused(next));
    document.documentElement.dataset.still = system || next ? "yes" : "no";
    window.scrollBy({ top: button.getBoundingClientRect().top - before, behavior: "instant" });
    try { localStorage.setItem("oldhand-motion", next ? "paused" : "on"); } catch { /* private window */ }
  }
  return { still: system || paused || SOCIAL, system, paused, toggle };
}

// The wordmark at the foot: each letter widens as the pointer comes near.
function StretchWord({ word, still }) {
  const ref = useRef(null);
  function onMove(e) {
    if (still) return;
    for (const el of ref.current.children) {
      const r = el.getBoundingClientRect();
      const near = Math.max(0, 1 - Math.abs(e.clientX - r.left - r.width / 2) / (window.innerWidth * 0.22));
      el.style.setProperty("--w", `${(window.innerWidth > 900 ? 62 : 54) + near * 74}%`);
    }
  }
  const onLeave = () => { for (const el of ref.current.children) el.style.removeProperty("--w"); };
  return (
    <p className="stretch" ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} aria-hidden="true">
      {[...word].map((c, i) => <span key={i}>{c}</span>)}
    </p>
  );
}

// Only the drumming hand loops, so the pause control sits beside it.
function MotionButton({ paused, onClick }) {
  return (
    <button type="button" className="motion" onClick={onClick}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
        {paused ? <path d="M3 1l11 7-11 7z" /> : <path d="M2 1h4v14H2zM10 1h4v14h-4z" />}
      </svg>
      {paused ? "Play motion" : "Pause motion"}
    </button>
  );
}

// "Break the fix": replays the recorded mutation run from the example.
function BreakIt({ still }) {
  const [broken, setBroken] = useState(false);
  const [shown, setShown] = useState(0);
  const lines = mutation.output;
  useEffect(() => {
    if (!broken) { setShown(0); return undefined; }
    if (still) { setShown(lines.length + 1); return undefined; }
    const timer = setInterval(() => setShown((n) => { if (n > lines.length) clearInterval(timer); return n + 1; }), 70);
    return () => clearInterval(timer);
  }, [broken, still, lines.length]);
  const done = shown > lines.length;
  return (
    <div className={`break ${broken ? "is-broken" : ""}`}>
      <div className="break-code">
        <p className="file">importer/batches.py</p>
        <pre data-lenis-prevent tabIndex={0} aria-label="The fixed function">
          {fixCode.map((l, i) => (
            <span key={i} className={i === fixLine ? "ln is-fix" : "ln"}>
              {i === fixLine
                ? <><span className="was">{l}</span>{broken && <span className="now">{l.replace("conn.rollback()", "pass")}</span>}</>
                : l || " "}
            </span>
          ))}
        </pre>
        <Button
          className="break-button"
          label={broken ? "Put the fix back" : "Break the fix"}
          variant="primary"
          size="lg"
          onClick={() => setBroken(!broken)}
        />
      </div>
      <div className="break-out">
        <p className="file">{broken ? "mutate.py, recorded output" : "mutate.py"}</p>
        <pre aria-label="Test output" tabIndex={0}>
          {broken
            ? lines.slice(0, shown).map((l, i) => <span key={i} className={/^(FAIL|AssertionError|FAILED)/.test(l) ? "ln is-bad" : "ln"}>{l || " "}</span>)
            : <span className="ln is-idle">The test passes. Break the line it is meant to guard and see whether it notices.</span>}
        </pre>
        <p className="killed" aria-live="polite">{done && <><b>{data.mutation}</b> <span>{mutation.verdict[0].replace(/^KILLED: /, "")}</span></>}</p>
      </div>
    </div>
  );
}

// Five switches, 32 settings. Each answer was printed by the real ledger.py
// (scripts/make-verdicts.py); the page only looks it up.
function VerdictMachine({ scene, motion }) {
  const [on, setOn] = useState(["messy", "finding"]);
  const key = shortcuts.map(([k]) => k).filter((k) => on.includes(k)).join("+") || "none";
  const result = verdicts.results[key];
  const sealed = result.verdict === "VERIFIED";
  const section = useRef(null);
  const print = useRef(null);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    let live = true;
    const s = scene.current;
    if (!sealed) { setLanded(false); s?.unseal(); return undefined; }
    if (!s) { setLanded(true); return undefined; }
    s.slap().then((hit) => {
      if (!live || !hit) return;
      const { picture, w, h, x, y } = hit;
      const box = section.current.getBoundingClientRect();
      const c = print.current;
      c.width = picture.width; c.height = picture.height;
      c.getContext("2d").drawImage(picture, 0, 0);
      // Sized against the slot, so the print stays over it when the window changes.
      c.style.height = `${(h / c.parentElement.clientHeight) * 100}%`;
      c.style.aspectRatio = `${w} / ${h}`;
      section.current.style.setProperty("--hit-x", `${x - box.left}px`);
      section.current.style.setProperty("--hit-y", `${y - box.top}px`);
      setLanded(true);
    });
    return () => { live = false; };
  }, [sealed, scene]);

  const flip = (k, yes) => setOn((was) => (yes ? [...was, k] : was.filter((x) => x !== k)));
  const extra = result.reasons.length - 3;
  return (
    <section id="verdict" ref={section} className={`night verdict ${landed ? "is-sealed" : ""}`} aria-labelledby="verdict-title">
      <div className="flood" aria-hidden="true" />
      <div className="wrap verdict-grid">
        <div className="verdict-copy">
          <Heading level={2} id="verdict-title" className="big">Try to cheat it.</Heading>
          <p className="say">
            Five shortcuts agents take. Turn them on and off and see what <Code size="inherit">ledger.py</Code> prints.
            There are {combos.length} ways to set these. {verifiedCount === 1 ? "One" : verifiedCount} of them gets VERIFIED.
          </p>
          <div className="switches" role="group" aria-label="Shortcuts">
            {shortcuts.map(([k, label, text]) => (
              <Switch key={k} label={label} description={text} value={on.includes(k)} onChange={(yes) => flip(k, yes)} />
            ))}
          </div>
        </div>
        <div className="verdict-slot" data-hand="verdict"><canvas ref={print} className="print" aria-hidden="true" /></div>
        <div className="verdict-out">
          <p className="word" data-word={result.verdict} role="status">{result.verdict}</p>
          <ul>
            {result.reasons.slice(0, 3).map((r) => <li key={r}>{inline(r)}</li>)}
            {extra > 0 && <li>and {extra} more {extra === 1 ? "reason" : "reasons"}</li>}
          </ul>
          <p className="from">
            Exit code {result.exit}. Printed by ledger.py {verdicts.version} on {verdicts.recorded}, one real run per
            setting (<Link href={`${BLOB}site/scripts/make-verdicts.py`}>make-verdicts.py</Link>).
          </p>
        </div>
        {motion}
      </div>
    </section>
  );
}

// Runs that cost about the same step up or down, so each one keeps its own mark.
function swarm(runs, top) {
  const placed = [];
  for (const run of [...runs].sort((a, b) => a.cost - b.cost)) {
    const lift = [0, 17, -17, 34, -34, 51, -51].find((y) => !placed.some((p) => p.lift === y && ((run.cost - p.cost) / top) * 100 < 5)) ?? 0;
    placed.push({ run, cost: run.cost, lift });
  }
  return placed;
}

// Every benchmark run as one mark: cost across, route down.
function BenchPlot() {
  const top = Math.ceil(Math.max(...bench.list.map((r) => r.cost)) * 2) / 2;
  const falseRun = bench.list.find((r) => r.falseDone);
  const [pick, setPick] = useState(falseRun || bench.list[0]);
  const ticks = Array.from({ length: Math.round(top / 0.5) + 1 }, (_, i) => i * 0.5);
  const nearest = (e, runs) => {
    const box = e.currentTarget.getBoundingClientRect();
    const far = (r) => Math.hypot((r.cost / top) * box.width - (e.clientX - box.left), box.height / 2 + r.lift - (e.clientY - box.top));
    setPick(runs.reduce((a, b) => (far(b) < far(a) ? b : a)).run);
  };
  const say = (r) => `${r.task}, ${bench.arms.find((a) => a.key === r.arm).label}: ${r.falseDone ? "said done, hidden check failed" : r.pass ? "hidden check passed" : "hidden check failed"}, $${r.cost.toFixed(2)}, ${r.minutes} min`;
  return (
    <figure className="plot">
      <div className="plot-rows">
        {bench.arms.map((a) => {
          const runs = swarm(bench.list.filter((r) => r.arm === a.key), top);
          return <div className="plot-row" key={a.key}>
            <div className="plot-label">
              <b>{a.label}</b>
              <span>{a.passed} of {a.runs} passed, {a.falseDone} false DONE</span>
              <span>${a.cost.toFixed(2)} median{a.key !== "plain" && plainArm ? `, ${(a.cost / plainArm.cost).toFixed(1)} times plain` : ""}</span>
            </div>
            <div className="plot-line" onPointerMove={(e) => nearest(e, runs)} onPointerDown={(e) => nearest(e, runs)}>
              <i className="median" style={{ left: `${(a.cost / top) * 100}%` }} aria-hidden="true" />
              {runs.map(({ run: r, lift }) => (
                <button
                  key={r.task}
                  type="button"
                  className={`dot ${r.falseDone ? "is-false" : ""} ${pick === r ? "is-picked" : ""}`}
                  style={{ left: `${(r.cost / top) * 100}%`, top: `calc(50% + ${lift}px)` }}
                  aria-label={say(r)}
                  onFocus={() => setPick(r)}
                />
              ))}
            </div>
          </div>;
        })}
        <div className="plot-axis" aria-hidden="true">{ticks.map((t) => <span key={t} style={{ left: `${(t / top) * 100}%` }}>${t.toFixed(2)}</span>)}</div>
      </div>
      <figcaption>{say(pick)}</figcaption>
    </figure>
  );
}

export function App() {
  const [analytics, setAnalytics] = useState(readAnalyticsChoice);
  const { still, system, paused, toggle } = useStill();
  const [locked, setLocked] = useState(0);
  const [open, setOpen] = useState(still);
  const [handless, setHandless] = useState(SOCIAL);
  const canvas = useRef(null);
  const scene = useRef(null);
  const stillNow = useRef(still);
  stillNow.current = still;

  useEffect(() => { applyAnalyticsChoice(analytics); }, [analytics]);

  useEffect(() => {
    if (SOCIAL) return undefined;
    let gone = false;
    let timer;
    // The browser can take the GPU away (a driver reset, a phone tab in the background): fall back to the prints.
    const onLost = () => { if (gone) return; scene.current?.destroy(); scene.current = null; setHandless(true); setOpen(true); };
    import("./hand/scene.js")
      .then(({ createScene }) => createScene(canvas.current, { onStage: setLocked, onLost, quiet: stillNow.current, software: LIVE }))
      .then((s) => {
        if (gone) { s.destroy(); return; }
        scene.current = s;
        if (LIVE) window.oldhand = s;
        s.quiet(stillNow.current);
        document.documentElement.dataset.live = "yes";
        timer = setTimeout(() => { s.open(true); setOpen(true); }, stillNow.current ? 0 : 900);
      })
      .catch((e) => { if (!gone) { console.info("The live hand needs WebGL 2; showing pictures instead.", e.message); setHandless(true); setOpen(true); } });
    return () => { gone = true; clearTimeout(timer); scene.current?.destroy(); scene.current = null; };
  }, []);

  useEffect(() => { scene.current?.quiet(still); if (still) setOpen(true); }, [still]);
  // Without a live hand nothing drives the pinned stages, so they lie flat like they do with motion off.
  const flat = still || handless;
  useEffect(() => { document.documentElement.dataset.still = flat ? "yes" : "no"; }, [flat]);

  const pressHand = useCallback(() => {
    if (!scene.current || stillNow.current) return;
    setOpen(scene.current.open());
  }, []);

  function toggleAnalytics() {
    const next = analytics === "granted" ? "denied" : "granted";
    saveAnalyticsChoice(next);
    setAnalytics(next);
  }

  const at = Math.max(0, locked - 1);
  return (
    <div className={`page ${handless ? "is-handless" : ""}`}>
      <a className="skip" href="#install">Skip to install</a>
      <canvas ref={canvas} className="stage" aria-hidden="true" />

      <header className="top">
        <a className="wordmark" href="#top"><Mark /> <span>oldhand</span></a>
        <nav aria-label="Sections" className="top-nav">
          <a href="#how">Ten stages</a>
          <a href="#verdict">Cheat it</a>
          <a href="#benchmark">Benchmark</a>
          <a href="#install">Install</a>
          <a href={REPO}>GitHub</a>
        </nav>
      </header>

      <main id="top">
        <section className="night hero" aria-labelledby="hero-title">
          <h1 id="hero-title">
            <span className={`done ${open ? "is-wide" : ""}`}>Done?</span>{" "}
            <span className="show">Show your hand.</span>
          </h1>
          <div className="hero-slot" data-hand="hero">
            {!flat && <button type="button" className="press" onClick={pressHand} aria-label={open ? "Close the hand" : "Open the hand"} />}
          </div>
          <div className="hero-copy">
            <p className="say">
              Coding agents say “done” when they aren’t. Oldhand makes yours prove it: eleven skills, ten stages, and a
              script that reads the evidence and prints the verdict.
            </p>
            <CodeBlock code={NPX} language="bash" title="install" width="100%" hasLanguageLabel={false} />
            <p className="hosts">Claude Code, Codex, Cursor, Copilot, Gemini CLI and any agent that reads <Code size="inherit">SKILL.md</Code>. MIT, v{data.version}.</p>
          </div>
        </section>

        <section className="night claim" aria-labelledby="claim-title">
          <div className="wrap claim-grid">
            <div>
              <Heading level={2} id="claim-title" className="big">“{bench.story.claim}.”</Heading>
              <p className="say">
                That is what a plain agent told me after a small bug fix. It had tested by writing its own data over the
                project’s <Code size="inherit">config.json</Code>, deleted the file, and shipped a program that
                crashes. Its last line was <Code size="inherit">{bench.story.result}</Code>.
              </p>
            </div>
            <div className="claim-slot" data-hand="claim" />
            <div className="claim-out">
              <p className="nine">{bench.story.total}</p>
              <ul>{bench.story.failed.map((l) => <li key={l}>{l}</li>)}</ul>
              <p className="from">
                The hidden check’s own output, from <Link href={`${BLOB}bench/README.md`}>my benchmark</Link>, task{" "}
                {bench.story.task}. Both Oldhand runs of the same task passed.
              </p>
            </div>
          </div>
        </section>

        <section id="how" className="night how" aria-labelledby="how-title">
          <div id="how-track" className="how-track">
            <div className="how-stick">
              <div className="wrap how-grid">
                <div className="how-copy">
                  <Heading level={2} id="how-title" className="big">Ten cuts before “done”.</Heading>
                  <ol className="stages">
                    {stages.map(([name, text], i) => (
                      <li key={name} className={flat || i === at ? "is-on" : i < at ? "is-past" : ""}>
                        <a href={`${BLOB}skills/oldhand-${name}/SKILL.md`}>{name}</a>
                        <div className="more"><p>{text}</p></div>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="how-slot" data-hand="how" />
              </div>
            </div>
          </div>
        </section>

        <section id="example" className="paper" aria-labelledby="example-title">
          <div className="wrap">
            <Heading level={2} id="example-title" className="big">Break it on purpose.</Heading>
            <p className="say">
              Oldhand sabotages its own fix and runs the test again. If the test still passes, the test was worthless.
              This one guards a real bug: a retry that saved the same rows twice.
            </p>
            <BreakIt still={still} />
            <div className="run">
              <Heading level={3} className="mid">The rest of that run</Heading>
              <dl>
                {run.map(([k, v, d]) => (
                  <div key={k}><dt>{k}</dt><dd><b>{v}</b><span>{inline(d)}</span></dd></div>
                ))}
              </dl>
              <p className="from">
                Read from <Link href={REPORT}>report.md</Link> when this page was built. The project and its full task
                folder are in <Link href={EXAMPLE_DIR}>examples/csv-import-dupes</Link>.
              </p>
            </div>
          </div>
        </section>

        <VerdictMachine scene={scene} motion={!system && !handless && <MotionButton paused={paused} onClick={toggle} />} />

        <section id="benchmark" className="paper" aria-labelledby="bench-title">
          <div className="wrap">
            <Heading level={2} id="bench-title" className="big">It costs more. Here is how much.</Heading>
            <p className="say">
              {bench.runs} runs on {bench.tasks} small bug-fix tasks, {bench.hard} of them harder than the rest. A hidden
              check drives the real program and decides who was telling the truth. Each mark is one run.
            </p>
            <BenchPlot />
            <div className="notes">
              <p>On small, clear fixes the model is already good, and Oldhand costs several times as much. Use <Code>--lean</Code>, or no skill at all, when little is at risk.</p>
              <p>One run per task and route is too few to measure a failure rate. It measures cost, and it caught one real false DONE.</p>
              <p>Every task was small, so <Code>/oldhand</Code> took its lean route each time. The full chain with review and QA sub-agents hasn’t been measured yet.</p>
            </div>
            <p className="from">
              ${bench.totalCost.toFixed(2)} for all {bench.runs} runs at API prices, {benchDate}, model alias {benchModel}.{" "}
              <Link href={`${BLOB}bench/README.md`}>Every run, and how to repeat it</Link>.
            </p>
          </div>
        </section>

        <section id="install" className="night install-section" aria-labelledby="install-title">
          <div className="wrap install-grid">
            <div>
              <Heading level={2} id="install-title" className="big">Paste this.</Heading>
              <p className="say">Then type <Code size="inherit">/oldhand</Code> and describe the work. Add <Code size="inherit">--lean</Code> to run it with one agent.</p>
              <InstallSwitcher />
            </div>
            <div className="install-slot" data-hand="install" />
          </div>
        </section>

        <section id="stops" className="paper fine" aria-labelledby="stops-title">
          <div className="wrap fine-grid">
            <Heading level={2} id="stops-title" className="big">Read this before you trust it.</Heading>
            <ul className="limits">
              <li>It is instructions and three small scripts. An agent can still ignore it, or fake the evidence if it is set on cheating. Every evidence file stays in the task folder, so you can check.</li>
              <li>It costs turns and tokens. Reviewers and QA are sub-agents, and it tells you the count before it starts more than ten.</li>
              <li>UI checks need a browser or computer-use tool. Without one they are reported as blocked, never as passed.</li>
              <li>Skip it for typos, lookups and one-line edits. The skill says so itself.</li>
              <li>The example ran on a host with no sub-agents, so one agent did its reviews and QA in turn. Its report says so.</li>
            </ul>
            <div className="drawers">
              <Collapsible defaultIsOpen={false} trigger={<Text weight="semibold">The {data.hardStops.length} hard stops, word for word</Text>}>
                <ol className="stops">{data.hardStops.map((item, i) => <li key={i}><span>{inline(item)}</span></li>)}</ol>
              </Collapsible>
              <Collapsible defaultIsOpen={false} trigger={<Text weight="semibold">The example’s criteria, findings and what was not verified</Text>}>
                <div className="drawer">
                  <SliceTable data={{ header: ["criterion", "outcome", "status"], rows: data.criteria.rows.map((r) => [r[0], r[1], r[3]]) }} label="Criteria" />
                  <SliceTable data={data.findings} label="Review findings" />
                  <p>{inline(data.rootCause || "")}</p>
                  <ul className="plain">{data.notVerified.map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>
                  <p className="from">{data.computed}</p>
                </div>
              </Collapsible>
              <Collapsible defaultIsOpen={false} trigger={<Text weight="semibold">Which model does what, {data.modelsDate}</Text>}>
                <div className="drawer">
                  <p>The lead owns the contract, the final check and the verdict. Workers build, investigate, review and drive QA. Scouts read files and logs.</p>
                  <SliceTable data={data.models} label="Models per host and role" />
                </div>
              </Collapsible>
              <Collapsible defaultIsOpen={false} trigger={<Text weight="semibold">The three scripts</Text>}>
                <ul className="plain drawer">{tools.map(([name, path, text]) => <li key={name}><Link href={BLOB + path}>{name}</Link> {text}</li>)}</ul>
              </Collapsible>
              <Collapsible defaultIsOpen={false} trigger={<Text weight="semibold">The conductor skill, all {skillLines} lines</Text>}>
                <div className="drawer">
                  <CodeBlock code={skillText} language="markdown" title="skills/oldhand/SKILL.md" width="100%" maxHeight={560} isWrapped />
                </div>
              </Collapsible>
            </div>
          </div>
        </section>
      </main>

      <footer className="night foot">
        <div className="wrap foot-grid">
          <div className="foot-copy">
            <p className="big">Used it? Tell me what broke.</p>
            <p className="say">Bug reports, hosts I haven’t tried and better checks are all welcome.</p>
            <div className="foot-actions">
              <Button label="Open an issue" href={`${REPO}/issues/new`} variant="primary" size="lg" />
              <Button label="Start a discussion" href={`${REPO}/discussions`} variant="secondary" size="lg" />
            </div>
          </div>
          <div className="foot-slot" data-hand="foot" />
        </div>
        <StretchWord word="oldhand" still={still} />
        <div className="wrap foot-row">
          <span>v{data.version}, MIT, by Berwin Singh</span>
          <Link href={`${BLOB}SECURITY.md`} color="secondary">Security</Link>
          <Link href="hand-license.txt" color="secondary">Hand model: WebXR Input Profiles, © 2019 Amazon, MIT</Link>
          {!system && !handless && <button type="button" className="link" onClick={toggle}>{paused ? "Play motion" : "Pause motion"}</button>}
          <span className="analytics">
            {analytics === "granted" ? "Google Analytics is on." : "Google Analytics is off; nothing is sent."}{" "}
            <button type="button" className="link" onClick={toggleAnalytics}>
              {analytics === "granted" ? "Turn it off" : "Turn on Google Analytics"}
            </button>{" "}
            <Link href="https://policies.google.com/technologies/partner-sites" color="secondary">How Google uses data</Link>
          </span>
        </div>
      </footer>

    </div>
  );
}
