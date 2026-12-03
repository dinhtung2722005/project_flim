"""Stdlib notebook bridge. Runs trusted bundled cells in a private venv over pipes.
No HTTP listener, serialization of Python objects, or dependencies in the Colab kernel.
This is a process boundary for dependency isolation, not a code security sandbox.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import traceback

TORCH_VERSION = "2.9.1+cpu"
DEPENDENCIES = ("langchain-core", "langchain-ollama", "pydantic", "httpx", "numpy",
                "faiss-cpu", "sentence-transformers", "ddgs", "torch")
PROBE = """
import importlib.metadata, json
import numpy, faiss, torch
from sentence_transformers import SentenceTransformer
from langchain_ollama import ChatOllama
import ddgs
versions = {n: importlib.metadata.version(n) for n in DEPENDENCIES}
assert numpy.__version__ == versions["numpy"]
assert torch.version.cuda is None, "Embedding environment must use CPU torch"
assert faiss.IndexFlatIP(384).d == 384
print(json.dumps({"versions": versions, "embedding_device": "cpu", "imports_ok": True}))
"""


def _environment():
    env = {k: v for k, v in os.environ.items()
           if k not in ("PYTHONPATH", "PYTHONHOME", "VIRTUAL_ENV", "OMDB_API_KEY",
                        "TMDB_API_READ_TOKEN", "LANGCHAIN_API_KEY", "LANGSMITH_API_KEY")}
    env.update({"PYTHONNOUSERSITE": "1", "LANGCHAIN_TRACING_V2": "false",
                "LANGSMITH_TRACING": "false", "HF_HUB_DISABLE_TELEMETRY": "1",
                "TOKENIZERS_PARALLELISM": "false"})
    return env


def _ensure_private_pip(python, env, log):
    """Repair pip only after proving that the target is this private venv."""
    python = Path(python)
    identity = subprocess.run(
        [str(python), "-I", "-c",
         "import json,sys; print(json.dumps({'prefix':sys.prefix,'base':sys.base_prefix}))"],
        env=env, capture_output=True, text=True, timeout=30, check=True)
    identity = json.loads(identity.stdout)
    if (Path(identity["prefix"]).resolve() != python.parent.parent.resolve()
            or Path(identity["prefix"]).resolve() == Path(identity["base"]).resolve()):
        raise RuntimeError("DEPENDENCY_VENV_INVALID: refusing to change the kernel environment")
    command = [str(python), "-I", "-m", "pip", "--version"]
    if subprocess.run(command, env=env, stdout=log, stderr=subprocess.STDOUT,
                      timeout=30).returncode == 0:
        return "existing"
    log.write("\n[pj-flim] pip missing; trying venv ensurepip\n")
    log.flush()
    result = subprocess.run([str(python), "-I", "-m", "ensurepip", "--upgrade"],
                            env=env, stdout=log, stderr=subprocess.STDOUT, timeout=120)
    bootstrap = "ensurepip"
    if result.returncode:
        # Colab may omit ensurepip. Kernel pip can target an interpreter with no pip.
        # --python chooses the private venv; no kernel packages are installed or upgraded.
        log.write("\n[pj-flim] ensurepip unavailable; bootstrapping private pip via --python\n")
        log.flush()
        subprocess.run([sys.executable, "-I", "-m", "pip", "--python", str(python),
                        "install", "--disable-pip-version-check", "pip==25.3"],
                       env=env, stdout=log, stderr=subprocess.STDOUT, timeout=180, check=True)
        bootstrap = "kernel-pip"
    subprocess.run(command, env=env, stdout=log, stderr=subprocess.STDOUT,
                   timeout=30, check=True)
    return bootstrap


def prepare_environment(workspace, source):
    """Never changes packages already loaded by the Colab kernel."""
    if platform.system() != "Linux" or not Path("/content").is_dir():
        raise RuntimeError("COLAB_LINUX_REQUIRED")
    if not (3, 11) <= sys.version_info[:2] <= (3, 13):
        raise RuntimeError("PYTHON_VERSION_UNSUPPORTED: use Python 3.11–3.13")
    workspace, source = Path(workspace).resolve(), Path(source).resolve()
    workspace.mkdir(parents=True, exist_ok=True)
    venv = workspace / "venv"
    python = venv / "bin/python"
    requirements = b"".join((source / n).read_bytes()
                            for n in ("requirements-test.txt", "requirements-colab.txt"))
    signature = hashlib.sha256(requirements + TORCH_VERSION.encode()
                               + str(sys.version_info[:2]).encode()).hexdigest()
    stamp = workspace / "dependency-stamp.json"
    env = _environment()
    phase = "venv"
    log_path = workspace / "dependency-install.log"

    def probe():
        command = "DEPENDENCIES=" + repr(DEPENDENCIES) + "\n" + PROBE
        result = subprocess.run([str(python), "-I", "-c", command], env=env,
                                capture_output=True, text=True, timeout=120)
        if result.returncode:
            with log_path.open("a", encoding="utf-8") as log:
                log.write(result.stderr[-12000:])
            raise subprocess.CalledProcessError(result.returncode, "dependency-import-probe")
        return json.loads(result.stdout.strip().splitlines()[-1])

    try:
        with log_path.open("a", encoding="utf-8") as log:
            log.write("\n[pj-flim] preparing private environment\n")
            log.flush()
            if not python.exists() or not (venv / "pyvenv.cfg").is_file():
                # Creating without pip also works where the distro omits ensurepip.
                subprocess.run([sys.executable, "-m", "venv", "--without-pip", str(venv)],
                               env=env, stdout=log, stderr=subprocess.STDOUT,
                               timeout=120, check=True)
            phase = "pip-bootstrap"
            bootstrap = _ensure_private_pip(python, env, log)
        if stamp.exists():
            try:
                if json.loads(stamp.read_text()).get("signature") == signature:
                    phase = "cached-import-probe"
                    report = probe()
                    return {**report, "reused": True, "python": str(python),
                            "pip_bootstrap": bootstrap}
            except (OSError, ValueError, subprocess.SubprocessError):
                pass
        with log_path.open("a", encoding="utf-8") as log:
            for phase, arguments in (
                ("pip-install", ["install", "--disable-pip-version-check", "pip==25.3"]),
                ("torch-install", ["install", "--disable-pip-version-check", "--index-url",
                                   "https://download.pytorch.org/whl/cpu", "torch==" + TORCH_VERSION]),
                ("requirements-install", ["install", "--disable-pip-version-check", "-r",
                                          str(source / "requirements-colab.txt")]),
            ):
                log.write("\n[pj-flim] stage=" + phase + "\n")
                log.flush()
                subprocess.run([str(python), "-I", "-m", "pip", *arguments], env=env,
                               stdout=log, stderr=subprocess.STDOUT, timeout=1200, check=True)
            phase = "pip-check"
            subprocess.run([str(python), "-I", "-m", "pip", "check"], env=env,
                           stdout=log, stderr=subprocess.STDOUT, timeout=60, check=True)
        phase = "import-probe"
        report = probe()
        phase = "pip-freeze"
        frozen = subprocess.run([str(python), "-I", "-m", "pip", "freeze"], env=env,
                                capture_output=True, text=True, timeout=60, check=True)
        (workspace / "dependency-freeze.txt").write_text(frozen.stdout, encoding="utf-8")
        stamp.write_text(json.dumps({"signature": signature, **report}), encoding="utf-8")
        return {**report, "reused": False, "python": str(python), "pip_bootstrap": bootstrap}
    except subprocess.TimeoutExpired:
        raise RuntimeError("DEPENDENCY_TIMEOUT: stage=" + phase
                           + "; retry cell 3; inspect dependency-install.log privately") from None
    except (OSError, ValueError, subprocess.SubprocessError):
        raise RuntimeError("DEPENDENCY_INSTALL_OR_IMPORT_FAILED: stage=" + phase
                           + "; inspect dependency-install.log privately") from None


class NotebookSession:
    """One sequential child retains model/search/client state between notebook cells."""
    def __init__(self, python, source, workspace, output=None):
        self.source, self.workspace = Path(source).resolve(), Path(workspace).resolve()
        self.output = output or self._default_output
        self._log = (self.workspace / "agent-process.log").open("a", encoding="utf-8")
        self.process = subprocess.Popen(
            [str(python), "-I", "-u", str(Path(__file__).resolve()), "--worker"],
            cwd=str(self.workspace), env=_environment(), stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=self._log, text=True, bufsize=1)
        self.execute("import sys\nfrom pathlib import Path\n"
                     "sys.path.insert(0, SOURCE)\nWORKSPACE=Path(WORKSPACE)\nSOURCE=Path(SOURCE)",
                     {"SOURCE": str(self.source), "WORKSPACE": str(self.workspace)})

    @staticmethod
    def _default_output(event):
        if event["kind"] == "text":
            print(event["value"], end="")
        else:
            print(json.dumps(event["value"], ensure_ascii=False, indent=2))

    def execute(self, code, bindings=None):
        if self.process.poll() is not None:
            raise RuntimeError("AGENT_PROCESS_STOPPED: rerun cell 3, then cells 4–8")
        try:
            self.process.stdin.write(json.dumps({"code": code, "bindings": bindings or {}}, ensure_ascii=False) + "\n")
            self.process.stdin.flush()
            for line in self.process.stdout:
                event = json.loads(line)
                if event["kind"] == "done":
                    if not event["ok"]:
                        where = event.get("where", "")
                        raise RuntimeError(event["code"] + (" (" + where + ")" if where else ""))
                    return event.get("value")
                self.output(event)
            raise RuntimeError("AGENT_PROCESS_STOPPED: rerun cell 3, then cells 4–8")
        except (KeyboardInterrupt, BrokenPipeError, json.JSONDecodeError):
            self.close()
            raise RuntimeError("AGENT_PROCESS_INTERRUPTED: rerun cell 3, then cells 4–8") from None

    def close(self):
        if self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5)
        for stream in (self.process.stdin, self.process.stdout, self._log):
            if stream:
                stream.close()


def _worker():
    from contextlib import redirect_stdout
    output = sys.stdout

    def emit(value):
        output.write(json.dumps(value, ensure_ascii=False, default=str) + "\n")
        output.flush()

    class ForwardText:
        def write(self, text):
            if text:
                emit({"kind": "text", "value": text})
            return len(text)

        def flush(self):
            pass

    def display(*values):
        for value in values:
            emit({"kind": "display", "value": value})

    state = {"__name__": "__notebook__", "display": display}
    for raw in sys.stdin:
        state.pop("__reply__", None)
        try:
            request = json.loads(raw)
            state.update(request.get("bindings", {}))
            with redirect_stdout(ForwardText()):
                exec(compile(request["code"], "<colab-cell>", "exec"), state)
            emit({"kind": "done", "ok": True, "value": state.pop("__reply__", None)})
        except Exception as error:
            # No traceback source text, local variables, arbitrary exception message, or secrets.
            code = getattr(error, "code", "NOTEBOOK_CELL_FAILED")
            if isinstance(error, RuntimeError):
                match = re.match(r"^([A-Z][A-Z0-9_]{2,80})(?::|$)", str(error))
                if match:
                    code = match[1]
            frames = traceback.extract_tb(error.__traceback__)
            last = frames[-1] if frames else None
            emit({"kind": "done", "ok": False, "code": code,
                  "where": Path(last.filename).name + ":" + str(last.lineno) if last else ""})
        finally:
            state.pop("__reply__", None)
            request = None


if __name__ == "__main__":
    _worker()
