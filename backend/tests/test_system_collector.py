"""evaluate_health 单元测试：覆盖 healthy / warning / critical 三档健康等级。

阈值（与架构约定 G 一致）：
- 磁盘严重 DISK_CRIT = 92.0 -> critical（不健康）
- 磁盘告警 DISK_WARN = 85.0 -> warning（亚健康）
- 内存告警 MEM_WARN = 85.0 -> warning（亚健康）
- CPU 告警 CPU_WARN = 90.0 -> warning（亚健康）

仅磁盘超严重阈值判定为 critical；内存 / CPU 超各自告警阈值判定为 warning。
"""

import pytest

from backend.utils.system_collector import evaluate_health


class TestEvaluateHealth:
    """验证 evaluate_health 对各类指标组合返回正确的 health_status / health_label / conclusion。"""

    def test_disk_critical(self):
        """磁盘 97.5% > 严重阈值 92% -> critical / 不健康。"""
        result = evaluate_health({"cpu": 10.0, "memory": 20.0, "disk": 97.5})
        assert result["health_status"] == "critical"
        assert result["health_label"] == "不健康"
        assert "磁盘" in result["conclusion"]

    def test_disk_below_warn_is_healthy(self):
        """磁盘 80% < 告警阈值 85% 且其余正常 -> healthy / 健康。"""
        result = evaluate_health({"cpu": 10.0, "memory": 20.0, "disk": 80.0})
        assert result["health_status"] == "healthy"
        assert result["health_label"] == "健康"
        assert "健康" in result["conclusion"]

    def test_memory_warning(self):
        """内存 88% > 85% -> warning / 亚健康（非 critical）。"""
        result = evaluate_health({"cpu": 10.0, "memory": 88.0, "disk": 30.0})
        assert result["health_status"] == "warning"
        assert result["health_label"] == "亚健康"
        assert "内存" in result["conclusion"]

    def test_cpu_warning(self):
        """CPU 92% > 90% -> warning / 亚健康（非 critical）。"""
        result = evaluate_health({"cpu": 92.0, "memory": 20.0, "disk": 30.0})
        assert result["health_status"] == "warning"
        assert result["health_label"] == "亚健康"
        assert "CPU" in result["conclusion"]

    def test_disk_warn_only_is_warning(self):
        """磁盘 90% 介于 85~92 之间 -> warning / 亚健康。"""
        result = evaluate_health({"cpu": 10.0, "memory": 20.0, "disk": 90.0})
        assert result["health_status"] == "warning"
        assert result["health_label"] == "亚健康"
        assert "磁盘" in result["conclusion"]

    def test_all_metrics_normal_is_healthy(self):
        """全部指标远低于阈值 -> healthy / 健康。"""
        result = evaluate_health({"cpu": 5.0, "memory": 10.0, "disk": 20.0})
        assert result["health_status"] == "healthy"
        assert result["health_label"] == "健康"

    def test_empty_metrics_defaults_healthy(self):
        """缺失字段时回退默认值 0 -> 无问题 -> healthy / 健康。"""
        result = evaluate_health({})
        assert result["health_status"] == "healthy"
        assert result["health_label"] == "健康"

    @pytest.mark.parametrize(
        "cpu,memory,disk,expected_status,expected_label",
        [
            (88.0, 88.0, 95.0, "critical", "不健康"),  # 磁盘超严重 -> critical
            (95.0, 20.0, 20.0, "warning", "亚健康"),   # CPU 超阈值 -> warning
            (20.0, 95.0, 20.0, "warning", "亚健康"),   # 内存超阈值 -> warning
            (20.0, 20.0, 88.0, "warning", "亚健康"),   # 磁盘告警档 -> warning
        ],
    )
    def test_health_levels_parametrized(self, cpu, memory, disk, expected_status, expected_label):
        """参数化覆盖多指标组合的健康等级映射。"""
        result = evaluate_health({"cpu": cpu, "memory": memory, "disk": disk})
        assert result["health_status"] == expected_status
        assert result["health_label"] == expected_label
