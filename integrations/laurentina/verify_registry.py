"""Run real Laurentina ToolRegistry against a disposable SYNTHETIC data directory only."""
import argparse
import json
from pathlib import Path
import sys
import tempfile

parser = argparse.ArgumentParser()
parser.add_argument("--source", required=True, help="Existing Laurentina checkout root")
parser.add_argument("--node", required=True)
args = parser.parse_args()
source = Path(args.source).resolve() / "laurentina-core"
if not (source / "core_tools.py").is_file():
    raise SystemExit("Laurentina ToolRegistry source unavailable")
sys.path.insert(0, str(source))
from core_tools import ToolRegistry

with tempfile.TemporaryDirectory(prefix="SYNTHETIC-aetiva-registry-", dir="work") as directory:
    registry = ToolRegistry(directory)
    runtime = str(Path("work/assistant-runtime/stdio.cjs").resolve())
    record = {"id": "aetiva", "title": "SYNTHETIC AETIVA", "command": str(Path(args.node).resolve()),
              "args": [runtime, "--credential-name", "SYNTHETIC", "--metadata", str(Path(directory).resolve() / "aetiva-metadata.sqlite3")], "enabled": True}
    registry.set(record)
    assert registry.mcp_servers(["aetiva"])[0]["command"] == record["command"]
    assert registry.mcp_servers([]) == []
    registry.set({**record, "enabled": False})
    try:
        registry.mcp_servers(["aetiva"])
        raise AssertionError("Disabled tool must be rejected")
    except ValueError:
        pass
    print(json.dumps({"scenario": "SYNTHETIC", "actualLaurentinaRegistry": True, "explicitSelectionOnly": True,
                      "disabledRejected": True, "formalDataTouched": False, "agentOrModelStarted": False}))
