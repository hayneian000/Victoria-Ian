#!/usr/bin/env python3
"""Push the working tree to hayneian000/Victoria-Ian main via Git Data API (ghp).
Usage: python3 tools/push.py "commit message" [file ...]
With no files, pushes all tracked source files under the repo root.
"""
import base64, json, os, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GHP = os.path.expanduser("~/workspace/custom-connectors/custom.legacy-github-pat/bin/ghp")
REPO = "/repos/hayneian000/Victoria-Ian"
SKIP_DIRS = {".git", "node_modules", "screenshots", "__pycache__"}
SKIP_EXT = {".png", ".jpg", ".jpeg", ".gif", ".log", ".webm", ".mp4"}

def api(method, path, body=None):
    cmd = [GHP, "api", method, path]
    tmp = None
    if body is not None:
        tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump(body, tmp); tmp.close()
        cmd += ["--input", tmp.name]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if tmp: os.unlink(tmp.name)
    if r.returncode != 0:
        raise SystemExit(f"ghp {method} {path} failed: {r.stderr.strip()} {r.stdout.strip()[:500]}")
    return json.loads(r.stdout) if r.stdout.strip() else {}

def collect(files):
    if files:
        return files
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for f in sorted(filenames):
            if os.path.splitext(f)[1].lower() in SKIP_EXT: continue
            out.append(os.path.relpath(os.path.join(dirpath, f), ROOT))
    return sorted(out)

def main():
    msg = sys.argv[1] if len(sys.argv) > 1 else "Update Victoria-Ian"
    files = collect(sys.argv[2:])
    print(f"Pushing {len(files)} files: {msg}")
    tree_entries = []
    for rel in files:
        with open(os.path.join(ROOT, rel), "rb") as fh:
            content = base64.b64encode(fh.read()).decode()
        blob = api("POST", f"{REPO}/git/blobs", {"content": content, "encoding": "base64"})
        tree_entries.append({"path": rel, "mode": "100644", "type": "blob", "sha": blob["sha"]})
        print(f"  blob {rel} ({len(content)//1024} KiB b64)")
    # existing head?
    head_sha = base_tree = None
    try:
        ref = api("GET", f"{REPO}/git/refs/heads/main")
        head_sha = ref["object"]["sha"]
        commit = api("GET", f"{REPO}/git/commits/{head_sha}")
        base_tree = commit["tree"]["sha"]
    except SystemExit:
        print("  (empty repo, creating first commit)")
    tree_body = {"tree": tree_entries}
    if base_tree: tree_body["base_tree"] = base_tree
    tree = api("POST", f"{REPO}/git/trees", tree_body)
    commit_body = {"message": msg, "tree": tree["sha"], "parents": [head_sha] if head_sha else []}
    commit = api("POST", f"{REPO}/git/commits", commit_body)
    if head_sha:
        api("PATCH", f"{REPO}/git/refs/heads/main", {"sha": commit["sha"], "force": False})
    else:
        api("POST", f"{REPO}/git/refs", {"ref": "refs/heads/main", "sha": commit["sha"]})
    print(f"COMMIT {commit['sha']}")

if __name__ == "__main__":
    main()
