"""Private-venv pip recovery contract checks; no installer/network/model calls."""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from pjflim_agent import colab_bridge as bridge


class PrivatePipChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.python = self.root / "venv/bin/python"
        self.log = io.StringIO()
        self.env = bridge._environment()

    def tearDown(self):
        self.temp.cleanup()

    def identity(self, prefix=None, base="/kernel"):
        return subprocess.CompletedProcess([], 0, json.dumps({
            "prefix": str(prefix or self.python.parent.parent), "base": base}))

    @staticmethod
    def result(code=0, stdout=""):
        return subprocess.CompletedProcess([], code, stdout)

    def test_existing_pip_is_not_reinstalled(self):
        with patch.object(bridge.subprocess, "run", side_effect=[
                self.identity(), self.result()]) as run:
            self.assertEqual(bridge._ensure_private_pip(self.python, self.env, self.log), "existing")
        self.assertEqual(run.call_count, 2)
        self.assertTrue(all("install" not in c.args[0] for c in run.call_args_list))

    def test_missing_pip_recovered_with_ensurepip(self):
        with patch.object(bridge.subprocess, "run", side_effect=[
                self.identity(), self.result(1), self.result(), self.result()]) as run:
            self.assertEqual(bridge._ensure_private_pip(self.python, self.env, self.log), "ensurepip")
        self.assertEqual(run.call_args_list[2].args[0],
                         [str(self.python), "-I", "-m", "ensurepip", "--upgrade"])

    def test_missing_ensurepip_uses_kernel_pip_with_explicit_private_target(self):
        with patch.object(bridge.subprocess, "run", side_effect=[
                self.identity(), self.result(1), self.result(1), self.result(), self.result()]) as run:
            self.assertEqual(bridge._ensure_private_pip(self.python, self.env, self.log), "kernel-pip")
        command = run.call_args_list[3].args[0]
        self.assertEqual(command[:6], [sys.executable, "-I", "-m", "pip", "--python", str(self.python)])
        self.assertIn("pip==25.3", command)
        self.assertTrue(run.call_args_list[3].kwargs["check"])
        self.assertNotIn("--user", command)

    def test_kernel_interpreter_is_never_modified(self):
        with patch.object(bridge.subprocess, "run", return_value=self.identity(
                prefix=self.python.parent.parent, base=str(self.python.parent.parent))) as run:
            with self.assertRaisesRegex(RuntimeError, "DEPENDENCY_VENV_INVALID"):
                bridge._ensure_private_pip(self.python, self.env, self.log)
        self.assertEqual(run.call_count, 1)

    def test_mismatched_target_prefix_is_rejected(self):
        with patch.object(bridge.subprocess, "run", return_value=self.identity(prefix="/another-venv")) as run:
            with self.assertRaisesRegex(RuntimeError, "DEPENDENCY_VENV_INVALID"):
                bridge._ensure_private_pip(self.python, self.env, self.log)
        self.assertEqual(run.call_count, 1)

    def test_recovery_requires_working_pip_after_bootstrap(self):
        failed = subprocess.CalledProcessError(1, "private-pip-check")
        with patch.object(bridge.subprocess, "run", side_effect=[
                self.identity(), self.result(1), self.result(), failed]):
            with self.assertRaises(subprocess.CalledProcessError):
                bridge._ensure_private_pip(self.python, self.env, self.log)

    def source(self):
        for name in ("requirements-test.txt", "requirements-colab.txt"):
            (self.root / name).write_text("", encoding="utf-8")
        self.python.parent.mkdir(parents=True)
        self.python.touch()
        (self.python.parent.parent / "pyvenv.cfg").write_text("home = fixture", encoding="utf-8")

    def test_cached_environment_still_repairs_pip_before_import_probe(self):
        self.source()
        signature = hashlib.sha256(bridge.TORCH_VERSION.encode()
                                   + str(sys.version_info[:2]).encode()).hexdigest()
        (self.root / "dependency-stamp.json").write_text(json.dumps({"signature": signature}))
        with patch.object(bridge.platform, "system", return_value="Linux"), \
                patch.object(bridge, "_ensure_private_pip", return_value="kernel-pip") as repair, \
                patch.object(bridge.subprocess, "run", return_value=self.result(
                    stdout=json.dumps({"versions": {}, "imports_ok": True}))):
            report = bridge.prepare_environment(self.root, self.root)
        repair.assert_called_once()
        self.assertTrue(report["reused"])
        self.assertEqual(report["pip_bootstrap"], "kernel-pip")

    def test_bootstrap_failure_reports_safe_stage_without_raw_exception(self):
        self.source()
        failed = subprocess.CalledProcessError(1, ["PRIVATE_TOKEN_FIXTURE"])
        with patch.object(bridge.platform, "system", return_value="Linux"), \
                patch.object(bridge, "_ensure_private_pip", side_effect=failed):
            with self.assertRaisesRegex(RuntimeError, "stage=pip-bootstrap") as raised:
                bridge.prepare_environment(self.root, self.root)
        self.assertNotIn("PRIVATE_TOKEN_FIXTURE", str(raised.exception))

    def test_fresh_venv_creation_does_not_require_ensurepip(self):
        for name in ("requirements-test.txt", "requirements-colab.txt"):
            (self.root / name).write_text("", encoding="utf-8")
        with patch.object(bridge.platform, "system", return_value="Linux"), \
                patch.object(bridge.subprocess, "run", return_value=self.result()) as run, \
                patch.object(bridge, "_ensure_private_pip",
                             side_effect=subprocess.CalledProcessError(1, "bootstrap")):
            with self.assertRaisesRegex(RuntimeError, "stage=pip-bootstrap"):
                bridge.prepare_environment(self.root, self.root)
        self.assertEqual(run.call_args_list[0].args[0],
                         [sys.executable, "-m", "venv", "--without-pip", str(self.root / "venv")])
