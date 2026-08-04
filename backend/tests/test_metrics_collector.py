"""metrics_collector 单元测试（pytest）。

覆盖目标（对应任务要求）：
1. 工厂函数 ``get_metrics_collector`` 在不同 scope / 可用性条件下返回正确类型的采集器。
2. 降级路径：eBPF/bcc 不可用（monkeypatch ``is_ebpf_available`` 为 False，或 bcc 不可 import，
   或 BPF 创建失败）时，采集器正确降级到 psutil 并返回结构合法的指标字典。
3. psutil 分支：``PsutilMetricsCollector`` 返回含 cpu/mem/disk/load 等字段的合法指标，且不抛异常。

环境说明：当前为 Windows 开发机，``is_ebpf_available()`` 恒为 False，psutil 为实际生效分支。
对 eBPF 可用分支，通过 monkeypatch ``is_ebpf_available`` 为 True 并 stub 掉 ``bcc.BPF``，
避免依赖真实 Linux 内核，使测试可跨平台稳定通过。
"""

import ast
import json
import sys
import types

import pytest

from backend.services import metrics_collector as mc
from backend.services import ebpf_probes
from backend.services.ebpf_probes import render_remote_ebpf_script
from backend.services.ssh_ebpf_runner import RemoteEbpfRunner
from backend.services.metrics_collector import (
    EBPFMetricsCollector,
    EBPFRemoteMetricsCollector,
    HostMetrics,
    MetricsCollector,
    PsutilMetricsCollector,
    SshMetricsCollector,
    get_metrics_collector,
    is_ebpf_available,
    is_ebpf_enabled,
    is_remote_ebpf_available,
    is_remote_ebpf_enabled,
)


# ---------------------------------------------------------------------------
# Stub fixtures：模拟 bcc 模块（无需真实 Linux 内核）
# ---------------------------------------------------------------------------

class _Cell:
    """模拟 BPF 表中某一行（含 .value 属性）。"""

    def __init__(self, value: float):
        self.value = value


class _FakeBPF:
    """模拟 bcc.BPF：首读返回 start(0)，次读返回 end(123)，提供 cleanup()。

    ``b["syscall_count"][0].value`` 的访问链：
      b["syscall_count"] -> self（表名查找）
      self[0]            -> _Cell(next_value)（行索引）
      .value             -> 数值
    """

    def __init__(self, text=None):
        self._seq = [0, 123]  # start, end -> syscall_rate = 123
        self._i = 0
        self.cleaned = False

    def __getitem__(self, key):
        if isinstance(key, int):
            val = self._seq[min(self._i, len(self._seq) - 1)]
            self._i += 1
            return _Cell(val)
        # 表名查找 -> 返回自身，使后续 [0].value 生效
        return self

    def cleanup(self):
        self.cleaned = True


@pytest.fixture
def fake_bcc_module(monkeypatch):
    """向 sys.modules 注入 stub ``bcc`` 模块，使 ``import bcc`` 成功。"""
    fake = types.ModuleType("bcc")
    fake.BPF = _FakeBPF
    monkeypatch.setitem(sys.modules, "bcc", fake)
    yield fake
    # teardown 时移除（monkeypatch 会自动还原 sys.modules 项）


@pytest.fixture
def bcc_import_raises(monkeypatch):
    """使 ``import bcc`` 抛 ImportError（模拟 bcc 未安装）。"""

    def _raise(name, *args, **kwargs):
        if name == "bcc":
            raise ImportError("No module named 'bcc'")
        return original_import(name, *args, **kwargs)

    original_import = __builtins__["__import__"]
    monkeypatch.setattr(__builtins__, "__import__", _raise)
    yield


# ---------------------------------------------------------------------------
# 1. 工厂函数 get_metrics_collector
# ---------------------------------------------------------------------------


class TestFactory:
    """验证 get_metrics_collector 依据 scope 与可用性返回正确采集器类型。"""

    def test_default_scope_returns_collector(self):
        """默认调用返回 MetricsCollector 抽象子类实例。"""
        collector = get_metrics_collector()
        assert isinstance(collector, MetricsCollector)

    def test_local_default_ebpf_unavailable_returns_psutil(self, monkeypatch):
        """local 且 eBPF 不可用 -> PsutilMetricsCollector。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: False)
        collector = get_metrics_collector("local")
        assert isinstance(collector, PsutilMetricsCollector)

    def test_local_ebpf_available_returns_ebpf(self, monkeypatch, fake_bcc_module):
        """local 且 eBPF 可用 -> EBPFMetricsCollector（stub bcc 已注入）。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        collector = get_metrics_collector("local")
        assert isinstance(collector, EBPFMetricsCollector)

    def test_remote_ebpf_unavailable_returns_ssh(self, monkeypatch):
        """remote 且远程 eBPF 不可用 -> SshMetricsCollector。"""
        monkeypatch.setattr(mc, "is_remote_ebpf_available", lambda executor=None: False)
        collector = get_metrics_collector("remote", executor=object())
        assert isinstance(collector, SshMetricsCollector)

    def test_remote_ebpf_available_returns_ebpf_remote(self, monkeypatch):
        """remote 且远程 eBPF 可用 -> EBPFRemoteMetricsCollector。"""
        monkeypatch.setattr(mc, "is_remote_ebpf_available", lambda executor=None: True)
        collector = get_metrics_collector("remote", executor=object())
        assert isinstance(collector, EBPFRemoteMetricsCollector)

    def test_unknown_scope_falls_back_to_psutil(self, monkeypatch):
        """未知 scope 走 local 默认分支（eBPF 不可用 -> psutil）。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: False)
        collector = get_metrics_collector("cloud")
        assert isinstance(collector, PsutilMetricsCollector)


# ---------------------------------------------------------------------------
# 2. 可用性探测函数
# ---------------------------------------------------------------------------


class TestAvailabilityProbes:
    """验证 is_ebpf_available / is_remote_ebpf_available 的基本行为。"""

    def test_is_ebpf_available_returns_false_on_windows(self):
        """Windows 平台下 is_ebpf_available 恒为 False（且不抛异常）。"""
        assert is_ebpf_available() is False

    def test_is_remote_ebpf_available_no_executor(self):
        """executor 为空 -> 远程 eBPF 不可用（返回 False）。"""
        assert is_remote_ebpf_available(None) is False


# ---------------------------------------------------------------------------
# 3. 降级路径（eBPF 不可用 -> psutil）
# ---------------------------------------------------------------------------


class TestDegradation:
    """验证 eBPF 采集器在各种失败条件下均安全降级到 psutil。"""

    def test_ebpf_collector_degrades_when_ebpf_unavailable(self, monkeypatch):
        """is_ebpf_available() 为 False 时，EBPFMetricsCollector.collect() 降级 psutil。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: False)
        m = EBPFMetricsCollector().collect()
        assert isinstance(m, HostMetrics)
        assert m.source == "exec"  # 走的是 PsutilMetricsCollector
        assert isinstance(m.cpu_percent, float)

    def test_ebpf_collector_degrades_when_bcc_not_importable(
        self, monkeypatch
    ):
        """eBPF 可用标记为真，但真实 bcc 不可 import -> 内部异常被捕获并降级。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        # 不注入 fake bcc -> import bcc 抛 ImportError -> 降级 psutil
        m = EBPFMetricsCollector().collect()
        assert isinstance(m, HostMetrics)
        assert m.source == "exec"
        assert isinstance(m.to_dict(), dict)

    def test_ebpf_collector_degrades_when_bpf_creation_fails(
        self, monkeypatch, fake_bcc_module
    ):
        """bcc 可 import，但 BPF(text=...) 创建失败 -> 优雅降级：基础指标仍由
        psutil 提供（不抛异常），source 维持 ebpf，syscall_rate 回退为 0。

        说明：源码设计上 _collect_via_ebpf 先以 psutil 采集基础指标并置
        source='ebpf'，随后 eBPF 探针失败被内层 try 吞掉；因此基础指标保留、
        syscall_rate=0，而非整体回退到 PsutilMetricsCollector(source='exec')。
        这是预期的容错行为，测试据此断言。
        """

        class _BrokenBPF:
            def __init__(self, text=None):
                raise RuntimeError("kernel probe init failed")

        fake_bcc_module.BPF = _BrokenBPF
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        m = EBPFMetricsCollector().collect()
        assert isinstance(m, HostMetrics)
        # 基础指标仍由 psutil 提供且不抛异常
        assert isinstance(m.cpu_percent, float)
        assert 0 <= m.cpu_percent <= 100
        # eBPF 探针失败：source 维持 ebpf，syscall_rate 回退为 0
        assert m.source == "ebpf"
        assert m.syscall_rate == 0.0


# ---------------------------------------------------------------------------
# 4. psutil 分支（实际生效路径）
# ---------------------------------------------------------------------------


def _assert_metrics_structure(m: HostMetrics):
    """断言 HostMetrics 拥有合法的基础结构（不依赖具体平台数值）。"""
    assert isinstance(m, HostMetrics)
    d = m.to_dict()
    assert isinstance(d, dict)

    expected_keys = {
        "server_id", "name", "host", "status", "cpu_percent", "mem_percent",
        "disk_percent", "load_1m", "uptime", "hostname", "kernel", "cpu_model",
        "cpu_cores", "mem_total_gb", "mem_used_gb", "disk_total_gb",
        "disk_used_gb", "os", "source", "syscall_rate",
        # 本期新增 eBPF 增量字段：psutil 降级路径下结构合法、默认值为 0/False
        "ebpf_active", "disk_read_bps", "disk_write_bps", "disk_io_ps",
        "disk_io_latency_ms",
    }
    assert expected_keys <= set(d.keys())

    assert m.source == "exec"
    assert m.status == "online"
    assert m.name == "本机"
    assert m.host == "localhost"
    assert isinstance(m.cpu_percent, float)
    assert isinstance(m.mem_percent, float)
    assert isinstance(m.disk_percent, float)
    # psutil 分支不设置 syscall_rate 与 eBPF 增量字段（保持默认 0/False）
    assert m.syscall_rate == 0.0
    assert m.ebpf_active is False
    assert m.disk_read_bps == 0.0
    assert m.disk_write_bps == 0.0
    assert m.disk_io_ps == 0.0
    assert m.disk_io_latency_ms == 0.0
    # 0~100 区间合理性
    assert 0.0 <= m.cpu_percent <= 100.0
    assert 0.0 <= m.mem_percent <= 100.0
    assert 0.0 <= m.disk_percent <= 100.0


class TestPsutilBranch:
    """验证 PsutilMetricsCollector 返回结构合法且稳定不抛异常。"""

    def test_psutil_collect_returns_valid_metrics(self):
        """psutil 采集返回结构合法、字段完整的主机指标。"""
        m = PsutilMetricsCollector().collect()
        _assert_metrics_structure(m)

    def test_psutil_collect_does_not_raise(self):
        """多次采集均不抛异常（鲁棒性）。"""
        collector = PsutilMetricsCollector()
        for _ in range(3):
            m = collector.collect()
            assert isinstance(m, HostMetrics)

    def test_psutil_loadavg_absent_on_windows(self):
        """Windows 无 getloadavg，load_1m 应安全回退为 0.0。"""
        m = PsutilMetricsCollector().collect()
        import os

        if not hasattr(os, "getloadavg"):
            assert m.load_1m == 0.0

    def test_psutil_cpu_cores_is_int(self):
        """cpu_cores 应为 int 且 >= 0。"""
        m = PsutilMetricsCollector().collect()
        assert isinstance(m.cpu_cores, int)
        assert m.cpu_cores >= 0


# ---------------------------------------------------------------------------
# 5. eBPF 可用分支（stub bcc，验证 syscall_rate 增量与 source 标记）
# ---------------------------------------------------------------------------


class TestEbpfAvailableBranch:
    """monkeypatch is_ebpf_available 为 True 并 stub bcc，验证 eBPF 增量指标路径。"""

    def test_ebpf_collect_sets_syscall_rate_and_source(
        self, monkeypatch, fake_bcc_module
    ):
        """stub bcc 下 eBPF 采集：source=ebpf，syscall_rate 为有效浮点增量。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        # 避免真实 1 秒 sleep，加速测试
        monkeypatch.setattr(mc.time, "sleep", lambda *a, **k: None)

        m = EBPFMetricsCollector().collect()
        assert isinstance(m, HostMetrics)
        assert m.source == "ebpf"
        # 基础指标仍由 psutil 提供
        assert 0.0 <= m.cpu_percent <= 100.0
        assert m.syscall_rate == 123.0  # stub BPF 返回 123 - 0


# ---------------------------------------------------------------------------
# 5b. eBPF 全量指标（T1 探针 + 字段 + 开关，T2 指标级降级）
# ---------------------------------------------------------------------------


class TestEbpfFullMetrics:
    """验证 eBPF 全量指标：CPU/内存/磁盘 I/O/syscall 经 eBPF 采集，新增字段与
    指标级降级行为。stub bcc 使测试跨平台稳定通过。
    """

    def test_ebpf_full_metrics_collect_sets_new_fields_and_ebpf_active(
        self, monkeypatch, fake_bcc_module
    ):
        """本机 eBPF 全量采集：source=ebpf、ebpf_active=True、syscall_rate=123，
        并产出磁盘 I/O 增量字段（均为 float）。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        monkeypatch.setattr(mc.time, "sleep", lambda *a, **k: None)

        m = EBPFMetricsCollector().collect()
        assert isinstance(m, HostMetrics)
        assert m.source == "ebpf"
        assert m.ebpf_active is True
        assert m.syscall_rate == 123.0
        # 新增磁盘 I/O 字段存在且为非负 float
        for field in ("disk_read_bps", "disk_write_bps", "disk_io_ps", "disk_io_latency_ms"):
            assert isinstance(getattr(m, field), float)
            assert getattr(m, field) >= 0.0

    def test_ebpf_disabled_returns_psutil(self, monkeypatch):
        """ebpf.enabled=False -> 完全回退 psutil（source=exec，新增字段归零）。"""
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        monkeypatch.setattr(mc, "is_ebpf_enabled", lambda: False)

        m = EBPFMetricsCollector().collect()
        assert isinstance(m, HostMetrics)
        assert m.source == "exec"
        assert m.ebpf_active is False
        assert m.syscall_rate == 0.0
        assert m.disk_read_bps == 0.0
        assert m.disk_write_bps == 0.0
        assert m.disk_io_ps == 0.0
        assert m.disk_io_latency_ms == 0.0

    def test_ebpf_metric_level_degradation_when_disk_probe_fails(
        self, monkeypatch, fake_bcc_module
    ):
        """仅磁盘 I/O 探针失败时，该类回退（字段归零），其余 eBPF 指标仍生效
        （syscall_rate=123、ebpf_active=True）。"""

        class _FailDiskIoProbe(ebpf_probes.DiskIoProbe):
            def load(self):  # 模拟 block 探针加载失败
                self.ok = False
                return False

        monkeypatch.setattr(ebpf_probes, "DiskIoProbe", _FailDiskIoProbe)
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        monkeypatch.setattr(mc.time, "sleep", lambda *a, **k: None)

        m = EBPFMetricsCollector().collect()
        assert m.source == "ebpf"
        assert m.ebpf_active is True  # syscall 探针仍成功
        assert m.syscall_rate == 123.0
        # 失败的磁盘 I/O 探针 -> 字段保持默认 0
        assert m.disk_read_bps == 0.0
        assert m.disk_io_ps == 0.0

    def test_ebpf_all_probes_fail_sets_ebpf_active_false(
        self, monkeypatch, fake_bcc_module
    ):
        """全部 eBPF 探针创建失败：基础指标由 psutil 兜底、source 维持 ebpf，
        ebpf_active=False、syscall_rate=0。"""

        class _BrokenBPF:
            def __init__(self, text=None):
                raise RuntimeError("kernel probe init failed")

        fake_bcc_module.BPF = _BrokenBPF
        monkeypatch.setattr(mc, "is_ebpf_available", lambda: True)
        m = EBPFMetricsCollector().collect()
        assert isinstance(m, HostMetrics)
        assert m.source == "ebpf"  # collector 层级语义
        assert m.ebpf_active is False  # 真实内核采集未成功
        assert m.syscall_rate == 0.0
        assert isinstance(m.cpu_percent, float)
        assert 0 <= m.cpu_percent <= 100


class TestHostMetricsEbpfFields:
    """验证 HostMetrics 新增 eBPF 字段的默认值与契约。"""

    def test_defaults_include_ebpf_fields(self):
        m = HostMetrics()
        assert m.ebpf_active is False
        assert m.disk_read_bps == 0.0
        assert m.disk_write_bps == 0.0
        assert m.disk_io_ps == 0.0
        assert m.disk_io_latency_ms == 0.0

    def test_to_dict_includes_ebpf_fields(self):
        d = HostMetrics(server_id=2).to_dict()
        assert "ebpf_active" in d
        assert "disk_read_bps" in d
        assert "disk_write_bps" in d
        assert "disk_io_ps" in d
        assert "disk_io_latency_ms" in d


class TestEbpfConfigSwitch:
    """验证 ebpf.enabled 配置开关读取（默认 True）。"""

    def test_is_ebpf_enabled_defaults_true(self):
        """config.yaml 含 ebpf.enabled=true 时返回 True。"""
        assert is_ebpf_enabled() is True


# ---------------------------------------------------------------------------
# 6. 远程采集（SSH / 解析分支）
# ---------------------------------------------------------------------------


class _RemoteExecutor:
    """输出 KEY=VALUE 行的伪远程 executor，用于 SSH 采集解析测试。"""

    def __init__(self, collect_stdout: str, exit_code: int = 0):
        self._collect_stdout = collect_stdout
        self._exit = exit_code

    def exec_sync(self, cmd, timeout=30, cwd=None, use_sudo=True, retries=1):
        if "__sp_probe_ok__" in cmd:
            return {"stdout": "__sp_probe_ok__", "stderr": "", "exit_code": 0}
        return {"stdout": self._collect_stdout, "stderr": "", "exit_code": self._exit}


_REMOTE_OUTPUT = "\n".join(
    [
        "CPU=12.50",
        "MEM=69.90 16000000000 11000000000",
        "DISK=66.50 1000000000000 660000000000",
        "LOAD=1.25",
        "HOST=web01",
        "KERNEL=5.15.0-generic",
        "OS=Ubuntu 22.04 LTS",
        "UPTIME=up 3 days",
        "CPU_MODEL=Intel Xeon",
        "CORES=8",
    ]
)


class TestRemoteSshBranch:
    """验证 SshMetricsCollector 的连通性判定与输出解析。"""

    def test_ssh_collector_offline_without_executor(self):
        """executor 为空 -> 直接返回 offline 的基础 HostMetrics。"""
        m = SshMetricsCollector(None).collect()
        assert isinstance(m, HostMetrics)
        assert m.status == "offline"

    def test_ssh_collector_parses_remote_output(self):
        """连通且输出 KEY=VALUE -> 解析为正确的 online 指标。"""
        exec_ = _RemoteExecutor(_REMOTE_OUTPUT)
        m = SshMetricsCollector(exec_).collect()
        assert m.status == "online"
        assert m.cpu_percent == 12.50
        assert m.mem_percent == 69.90
        assert m.disk_percent == 66.50
        assert m.load_1m == 1.25
        assert m.hostname == "web01"
        assert m.kernel == "5.15.0-generic"
        assert m.os == "Ubuntu 22.04 LTS"
        assert m.cpu_cores == 8
        assert m.source == "exec"

    def test_ssh_collector_offline_when_probe_fails(self):
        """连通性探测失败（exit_code != 0）-> offline。"""

        class _FailExecutor:
            def exec_sync(self, cmd, timeout=30, cwd=None, use_sudo=True, retries=1):
                return {"stdout": "", "stderr": "boom", "exit_code": 1}

        m = SshMetricsCollector(_FailExecutor()).collect()
        assert m.status == "offline"


# ---------------------------------------------------------------------------
# 7. HostMetrics 数据模型
# ---------------------------------------------------------------------------


class TestHostMetricsModel:
    """验证 HostMetrics 默认值与 to_dict 行为。"""

    def test_defaults(self):
        """默认字段符合契约（status=online, source=exec, syscall_rate=0）。"""
        m = HostMetrics()
        assert m.status == "online"
        assert m.source == "exec"
        assert m.syscall_rate == 0.0
        assert m.cpu_percent == 0.0

    def test_to_dict_returns_all_fields(self):
        """to_dict 展开全部 dataclass 字段（前端字段稳定）。"""
        m = HostMetrics(server_id=1, name="s1", host="h1")
        d = m.to_dict()
        assert d["server_id"] == 1
        assert d["name"] == "s1"
        assert d["host"] == "h1"
        # 所有默认值字段均在字典中
        assert "disk_total_gb" in d and "cpu_cores" in d


# ---------------------------------------------------------------------------
# 8. 远程 eBPF 脚本生成（render_remote_ebpf_script）
# ---------------------------------------------------------------------------


class TestRenderRemoteEbpfScript:
    """验证远端 eBPF 合并脚本由同一份探针定义生成、语法合法、形态正确。"""

    def test_render_script_is_valid_python(self):
        """生成的脚本必须是合法 Python（跨平台 ast.parse 不抛异常）。"""
        script = render_remote_ebpf_script()
        # ast.parse 校验语法，无需真实 Linux 内核 / bcc。
        ast.parse(script)

    def test_render_script_contains_probes_and_json(self):
        """脚本应复用 syscall / cpu / disk 三类 tracepoint 并以单行 JSON 输出。"""
        script = render_remote_ebpf_script()
        assert "from bcc import BPF" in script
        assert "BPF(text=BPF_TEXT)" in script
        assert "print(json.dumps(out))" in script
        # 探针定义（与 ebpf_probes 同源）
        assert "syscalls" in script
        assert "sched_switch" in script
        assert "block_rq" in script
        # bcc 不可用时输出 _error 并 0 退出（降级而非崩溃）
        assert '"_error"' in script
        assert "sys.exit(0)" in script

    def test_render_script_disable_cpu_omits_cpu_probe(self):
        """enable_cpu=False 时脚本不含 CPU 探针，且 cpu_percent 置 None（保留 shell 基线）。"""
        script = render_remote_ebpf_script(enable_cpu=False)
        assert "sched:sched_switch" not in script
        assert "ENABLE_CPU = False" in script
        assert '"cpu_percent":' in script and "else None" in script


# ---------------------------------------------------------------------------
# 9. 远程 eBPF 执行器（RemoteEbpfRunner）
# ---------------------------------------------------------------------------


class _RunnerExecutor:
    """伪 executor：可控 stdout / exit_code / 异常，用于 runner 解析与降级测试。"""

    def __init__(self, stdout: str = "", stderr: str = "", exit_code: int = 0, raise_exc=None):
        self._stdout = stdout
        self._stderr = stderr
        self._exit = exit_code
        self._raise = raise_exc
        self.last_cmd = None

    def exec_sync(self, cmd, timeout=30, cwd=None, use_sudo=True, retries=1):
        self.last_cmd = cmd
        if self._raise is not None:
            raise self._raise
        return {"stdout": self._stdout, "stderr": self._stderr, "exit_code": self._exit}


class TestRemoteEbpfRunner:
    """验证 RemoteEbpfRunner 的 stdin 管道命令构造、JSON 解析与传输层降级。"""

    def test_build_cmd_pipes_script_via_stdin(self):
        """默认命令以 python3 - <<'MARKER' 管道喂入（不落盘）。"""
        cmd = RemoteEbpfRunner._build_cmd("print(1)")
        assert "python3 - <<'SP_EBPF_EOF'" in cmd
        assert "SP_EBPF_EOF" in cmd

    def test_build_cmd_adds_sudo_when_requested(self):
        """use_sudo=True 时加 sudo -n 前缀（非交互 NOPASSWD）。"""
        cmd = RemoteEbpfRunner._build_cmd("print(1)", use_sudo=True)
        assert "sudo -n python3 - <<'SP_EBPF_EOF'" in cmd

    def test_run_returns_dict_on_valid_json(self):
        """stdout 含单行 JSON -> 解析为 dict。"""
        out = json.dumps(
            {
                "syscall_rate": 5000.0,
                "cpu_percent": 23.4,
                "disk_read_bps": 100.0,
                "disk_write_bps": 50.0,
                "disk_io_ps": 10.0,
                "disk_io_latency_ms": 0.0,
            }
        )
        executor = _RunnerExecutor(stdout=out, exit_code=0)
        vals = RemoteEbpfRunner.run(executor, "script", timeout=20)
        assert isinstance(vals, dict)
        assert vals["syscall_rate"] == 5000.0
        assert vals["cpu_percent"] == 23.4

    def test_run_returns_none_on_nonzero_exit(self):
        """exit_code != 0 -> None（降级②，指标级）。"""
        executor = _RunnerExecutor(stdout="", exit_code=1)
        assert RemoteEbpfRunner.run(executor, "script") is None

    def test_run_returns_none_on_unparseable(self):
        """stdout 非 JSON -> None（降级③，指标级）。"""
        executor = _RunnerExecutor(stdout="this is not json", exit_code=0)
        assert RemoteEbpfRunner.run(executor, "script") is None

    def test_run_returns_none_on_exception(self):
        """executor 抛异常 -> None（绝不向上抛）。"""
        executor = _RunnerExecutor(raise_exc=RuntimeError("ssh boom"))
        assert RemoteEbpfRunner.run(executor, "script") is None

    def test_run_returns_error_dict_for_unavailable_bcc(self):
        """脚本输出 {"_error":...} 且 exit 0 -> 返回该 dict（调用方按无 eBPF 键降级）。"""
        executor = _RunnerExecutor(stdout=json.dumps({"_error": "bcc_unavailable"}), exit_code=0)
        vals = RemoteEbpfRunner.run(executor, "script")
        assert isinstance(vals, dict)
        assert "_error" in vals


# ---------------------------------------------------------------------------
# 10. 远程 eBPF 采集器（EBPFRemoteMetricsCollector）三层降级
# ---------------------------------------------------------------------------


class _RemoteEbpfExecutor:
    """综合伪 executor：按命令内容区分连通性 / bcc 可用性 / eBPF 脚本 / 基线采集。"""

    def __init__(
        self,
        ebpf_json: str = "",
        ebpf_exit_code: int = 0,
        collect_stdout: str = _REMOTE_OUTPUT,
        available: bool = True,
    ):
        self._ebpf_json = ebpf_json
        self._ebpf_exit = ebpf_exit_code
        self._collect_stdout = collect_stdout
        self._available = available
        self.last_cmd = None

    def exec_sync(self, cmd, timeout=30, cwd=None, use_sudo=True, retries=1):
        self.last_cmd = cmd
        if "__sp_probe_ok__" in cmd:
            return {"stdout": "__sp_probe_ok__", "stderr": "", "exit_code": 0}
        if "import bcc" in cmd:
            if self._available:
                return {"stdout": "__ebpf_ok__", "stderr": "", "exit_code": 0}
            return {"stdout": "__ebpf_no__", "stderr": "", "exit_code": 0}
        if "SP_EBPF_EOF" in cmd:  # 远端 eBPF 合并脚本（stdin 管道）
            return {"stdout": self._ebpf_json, "stderr": "", "exit_code": self._ebpf_exit}
        # 其余视作基础 SSH 采集命令（_REMOTE_COLLECT_CMD）
        return {"stdout": self._collect_stdout, "stderr": "", "exit_code": 0}


class TestRemoteEbpfCollector:
    """验证 EBPFRemoteMetricsCollector 的基线叠加与三层降级行为（保 28 例不破）。"""

    def _full_json(self) -> str:
        return json.dumps(
            {
                "syscall_rate": 5000.0,
                "cpu_percent": 23.4,
                "disk_read_bps": 100.0,
                "disk_write_bps": 50.0,
                "disk_io_ps": 10.0,
                "disk_io_latency_ms": 0.0,
            }
        )

    def test_collect_merges_ebpf_and_sets_source(self):
        """bcc 可用且脚本成功 -> 叠加 eBPF 字段，ebpf_active=True、source=ebpf。"""
        exec_ = _RemoteEbpfExecutor(ebpf_json=self._full_json(), available=True)
        m = EBPFRemoteMetricsCollector(exec_).collect()
        assert m.status == "online"
        assert m.ebpf_active is True
        assert m.source == "ebpf"
        # eBPF 叠加字段
        assert m.syscall_rate == 5000.0
        assert m.cpu_percent == 23.4
        assert m.disk_read_bps == 100.0
        assert m.disk_io_ps == 10.0
        # 基线（SSH/shell）字段保持来源正确
        assert m.disk_percent == 66.50
        assert m.mem_percent == 69.90

    def test_collect_falls_back_when_bcc_unavailable(self):
        """目标机无 bcc（运行期二次校验）-> 保留 SSH 基线，source=exec、ebpf_active=False。"""
        exec_ = _RemoteEbpfExecutor(available=False)
        m = EBPFRemoteMetricsCollector(exec_).collect()
        assert m.status == "online"
        assert m.source == "exec"
        assert m.ebpf_active is False
        assert m.cpu_percent == 12.50  # 保留 shell 基线
        assert m.syscall_rate == 0.0
        assert m.disk_read_bps == 0.0

    def test_collect_falls_back_when_script_fails(self):
        """eBPF 脚本执行失败（exit_code!=0）-> 指标级降级，保留基线。"""
        exec_ = _RemoteEbpfExecutor(ebpf_json="", ebpf_exit_code=1, available=True)
        m = EBPFRemoteMetricsCollector(exec_).collect()
        assert m.status == "online"
        assert m.source == "exec"
        assert m.ebpf_active is False
        assert m.cpu_percent == 12.50
        assert m.syscall_rate == 0.0

    def test_collect_falls_back_when_json_unparseable(self):
        """JSON 解析失败 -> 指标级降级，保留基线（降级③）。"""
        exec_ = _RemoteEbpfExecutor(ebpf_json="garbage not json", ebpf_exit_code=0, available=True)
        m = EBPFRemoteMetricsCollector(exec_).collect()
        assert m.status == "online"
        assert m.source == "exec"
        assert m.ebpf_active is False
        assert m.cpu_percent == 12.50

    def test_collect_error_json_keeps_baseline(self):
        """脚本输出 {"_error":...} -> 无 eBPF 键，全字段保留基线（降级③）。"""
        exec_ = _RemoteEbpfExecutor(
            ebpf_json=json.dumps({"_error": "bcc_unavailable: no module"}),
            ebpf_exit_code=0,
            available=True,
        )
        m = EBPFRemoteMetricsCollector(exec_).collect()
        assert m.source == "exec"
        assert m.ebpf_active is False
        assert m.syscall_rate == 0.0

    def test_collect_metric_level_cpu_degrade(self):
        """远端脚本不含 cpu_percent（如 enable_cpu=False）-> CPU 保留 shell 基线，
        其余 eBPF 字段仍生效（ebpf_active=True）。"""
        partial = json.dumps(
            {
                "syscall_rate": 5000.0,
                "disk_read_bps": 100.0,
                "disk_write_bps": 50.0,
                "disk_io_ps": 10.0,
                "disk_io_latency_ms": 0.0,
            }
        )
        exec_ = _RemoteEbpfExecutor(ebpf_json=partial, available=True)
        m = EBPFRemoteMetricsCollector(exec_).collect()
        assert m.ebpf_active is True
        assert m.source == "ebpf"
        assert m.syscall_rate == 5000.0
        assert m.cpu_percent == 12.50  # 缺失 -> 保留 shell 基线
        assert m.disk_read_bps == 100.0


# ---------------------------------------------------------------------------
# 11. 远程 eBPF 开关（is_remote_ebpf_enabled）
# ---------------------------------------------------------------------------


class TestRemoteEbpfEnabledSwitch:
    """验证 ebpf.remote_enabled 读取（默认继承 ebpf.enabled）。"""

    def test_is_remote_ebpf_enabled_defaults_true(self):
        """config.yaml 无 remote_enabled -> 继承 ebpf.enabled（True）。"""
        assert is_remote_ebpf_enabled() is True

    def test_is_remote_ebpf_enabled_inherits_disabled(self, monkeypatch):
        """ebpf.enabled=False 且 remote_enabled 缺省 -> 返回 False。"""
        monkeypatch.setattr(mc, "is_ebpf_enabled", lambda: False)
        assert is_remote_ebpf_enabled() is False


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-v"]))
