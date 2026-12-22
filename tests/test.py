import json, pathlib, subprocess, tempfile
exe = pathlib.Path(__file__).resolve().parents[1] / "dist/PocketMCP.exe"

def rpc(method, **params):
    p.stdin.write(json.dumps(dict(jsonrpc="2.0", method=method, params=params, id=1), ensure_ascii=False) + "\n")
    p.stdin.flush()
    return json.loads(p.stdout.readline())["result"]

def call(name, fail=False, **args):
    r = rpc("tools/call", name=name, arguments=args)
    assert r["isError"] == fail, r
    return r["content"][0]["text"]

with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp) / "Тест папки"
    root.mkdir()
    (root / "чай.txt").write_text("Привет", encoding="utf-8")
    (root / "big").write_bytes(b"a" * 262145)
    (root.parent / "outside.txt").write_text("outside")
    for notes in [False, True]:
        with subprocess.Popen([exe, "--stdio", root] + (["--notes"] if notes else []),
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf-8") as p:
            rpc("initialize", protocolVersion="2025-11-25")
            assert len(rpc("tools/list")["tools"]) == 3 + notes
            assert "чай.txt" in call("list_files")
            assert "чай.txt" in call("find_files", query="ЧА")
            assert call("read_text", path="чай.txt") == "Привет"
            for bad in ["../outside.txt", str(root.parent / "outside.txt"), "big", "чай.txt:stream", "NUL"]:
                call("read_text", True, path=bad)
            call("create_note", not notes, path="new.md", text="текст")
            assert (root / "new.md").exists() == notes
            call("create_note", True, path="чай.txt", text="oops")
            call("create_note", True, path="test.cmd", text="oops")
            call("create_note", True, path="../escape.txt", text="oops")
            assert call("read_text", path="чай.txt") == "Привет"
            p.stdin.close()
            assert p.wait(timeout=5) == 0
print("OK")
