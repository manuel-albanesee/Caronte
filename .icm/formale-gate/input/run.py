#!/usr/bin/env python3
"""Run genuine TLC and enforce expected outcomes, preserving all traces."""
import os, re, sys, json, hashlib, subprocess, tempfile
from pathlib import Path
base = Path(__file__).resolve().parent
jar = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else None
if not jar or not jar.is_file():
    raise SystemExit("usage: python run.py /absolute/path/tla2tools.jar")
logs = base / "logs"
logs.mkdir(exist_ok=True)
cases = {
    "NONE": (0, "No error has been found"),
    "LIVE": (0, "No error has been found"),
    "EXPANDED": (0, "No error has been found"),
    "EXPANDED_LIVE": (0, "No error has been found"),
    "SPLIT": (12, "Invariant UniqueOwner is violated"),
    "REPLAY": (12, "Invariant NoReplay is violated"),
    "SESSION": (12, "Invariant NoForeignSession is violated"),
    "REVOKE": (12, "Invariant NoAfterRevocation is violated"),
    "POLICY": (12, "Invariant CurrentPolicy is violated"),
    "SCOPE": (12, "Invariant ScopeOK is violated"),
    "FREEZE": (12, "Invariant Drained is violated"),
    "EVIDENCE": (12, "Invariant ApplyEvidence is violated"),
    "RECOVERY": (12, "Invariant JournalOK is violated"),
    "RECOVERY_ONCE": (12, "Invariant ApplyOnce is violated"),
    "UNFAIR": (13, "Temporal properties were violated"),
}
# The following deliberately false invariants are witnesses, not expected successes
# of a safety assertion. Their violation demonstrates a path to the named state.
for p in ("NeverApplied", "NeverRecovered", "NeverSuspendedWithPending", "NeverSecondGen"):
    cases["PROBE_"+p] = (12, f"Invariant {p} is violated")
for mode, prop in {"BLIND":"ApplyOnce","PARTIAL":"AppliedExact","ROLLBACK":"AbortExact","STALE":"CurrentProof","FOREIGN":"ForeignUnchanged"}.items():
    cases["AB_"+mode] = (12, f"Invariant {prop} is violated")
cases["AB_NONE"] = (0, "No error has been found")
for prop in ("NeverSuspendedPartial","NeverSuspendedTarget"):
    cases["AB_PROBE_"+prop] = (12, f"Invariant {prop} is violated")
summary = {
    "source": "official tlaplus/tlaplus release v1.7.4",
    "jarSha256": hashlib.sha256(jar.read_bytes()).hexdigest(),
    "modelsSha256": {name: hashlib.sha256((base/name).read_bytes()).hexdigest()
                     for name in ("Lifecycle.tla","ApplyBoundary.tla")},
    "commit": "a5e3d1cc95df73bc476996b1d322475850488f9c",
    "cases": []
}
for name, (exit_code, marker) in cases.items():
    module = "ApplyBoundary.tla" if name.startswith("AB_") else "Lifecycle.tla"
    with tempfile.TemporaryDirectory(prefix="caronte-lifecycle-") as tmp:
        proc = subprocess.run(["java", "-XX:+UseParallelGC", "-cp", str(jar),
                               "tlc2.TLC", "-workers", "1", "-config", name + ".cfg",
                               "-metadir", tmp, module], cwd=base,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               encoding="utf-8", errors="replace", timeout=120)
    out = proc.stdout
    (logs / (name+".log")).write_text(out, encoding="utf-8")
    matches = re.findall(r"([0-9,]+) states generated, ([0-9,]+) distinct states found, ([0-9,]+) states left on queue", out)
    stats = tuple(int(x.replace(",", "")) for x in matches[-1]) if matches else None
    depth = re.search(r"depth of the complete state graph search is (\d+)", out)
    case = dict(name=name, expectedExit=exit_code, exit=proc.returncode,
                expectedMarker=marker, matchedExpected=proc.returncode==exit_code and marker in out,
                tlcVersion=out.splitlines()[0] if out else "",
                generated=stats[0] if stats else None, distinct=stats[1] if stats else None,
                remaining=stats[2] if stats else None, depth=int(depth[1]) if depth else None)
    if exit_code == 0:
        case["matchedExpected"] &= case["remaining"] == 0
    summary["cases"].append(case)
    print(f"{name:28} {proc.returncode:2}  {case['distinct']} states   {case['matchedExpected']}",flush=True)
(base/"results.json").write_text(json.dumps(summary, indent=2)+"\n", encoding="utf-8")
if not all(c["matchedExpected"] for c in summary["cases"]):
    raise SystemExit(1)
