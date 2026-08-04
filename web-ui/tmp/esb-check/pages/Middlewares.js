import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import {
  Boxes,
  Plus,
  Play,
  Square,
  RotateCw,
  RefreshCw,
  Terminal,
  Trash2,
  Server as ServerIcon,
  Server,
  AlertCircle,
  UploadCloud
} from "lucide-react";
import Button from "../components/ui/Button";
import Input from "../components/ui/Input";
import Card from "../components/ui/Card";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import StatusBadge from "../components/ui/StatusBadge";
import {
  MIDDLEWARE_TYPES,
  MIDDLEWARE_META,
  TYPE_LABEL,
  isServiceType,
  isRuntimeType,
  softwarePathDefault,
  dataDirDefault
} from "../constants/middlewareTypes";
import ResourceUploader from "../components/middleware/ResourceUploader";
const API_URL = "/api";
const EMPTY_TARGET = { host: "", ssh_port: 22, username: "root", password: "", deploy_path: "", auth_type: "password" };
function formatBytes(b) {
  if (b == null || b === "") return "-";
  const n = Number(b);
  if (Number.isNaN(n) || n < 0) return "-";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
const EMPTY_FORM = {
  type: "nginx",
  name: "",
  version: "",
  // 版本不再预填默认值；选类型后由安装包文件名自动识别（R2）
  port: 80,
  data_dir: "",
  // P1-4 / P1-5：高级安装路径（可选；留空则后端按 <type>-<name> 自动计算默认值）
  package_path: "",
  dependency_package_path: "",
  software_path: "",
  systemd_enabled: true,
  // 开机自启（systemctl enable）
  auto_start: true,
  // 部署后自动启动（systemctl start / nohup）
  redis_password: "123456",
  mongo_username: "",
  mongo_password: "",
  minio_user: "minioadmin",
  minio_password: "minioadmin",
  console_port: 9001,
  jdk_home: "",
  targetMode: "manual",
  // 'local' | 'server' | 'manual'
  serverId: "",
  targets: [{ ...EMPTY_TARGET }]
};
export default function Middlewares() {
  const [instances, setInstances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deployOpen, setDeployOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [logsOpen, setLogsOpen] = useState(false);
  const [logTitle, setLogTitle] = useState("");
  const [currentLogs, setCurrentLogs] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [systemdStatus, setSystemdStatus] = useState("unknown");
  const [resourceReady, setResourceReady] = useState(false);
  const [checkingResource, setCheckingResource] = useState(false);
  const [servers, setServers] = useState([]);
  const meta = MIDDLEWARE_META[form.type] || {};
  const runtime = isRuntimeType(form.type);
  const checkPreflight = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (form.targetMode === "local") {
        params.append("server_id", "");
      } else if (form.targetMode === "server" && form.serverId) {
        params.append("server_id", form.serverId);
      }
      if (form.type) params.append("type", form.type);
      if (form.version) params.append("version", form.version);
      if (form.name) params.append("name", form.name);
      if (form.port && !runtime) params.append("port", form.port);
      const res = await axios.get(`${API_URL}/middleware/preflight?${params.toString()}`);
      if (res.data && res.data.code === 0) {
        const d = res.data.data || {};
        setSystemdStatus(d.systemd_available ? "available" : "unavailable");
        setForm((f) => ({
          ...f,
          software_path: f.software_path || d.software_path_default || "",
          data_dir: f.data_dir || d.data_dir_default || ""
        }));
      } else {
        setSystemdStatus("unknown");
      }
    } catch (e) {
      setSystemdStatus("unknown");
    }
  }, [form.targetMode, form.serverId, form.type, form.version, form.name, form.port, runtime]);
  const checkResource = useCallback(async () => {
    if (!form.type || !form.version) {
      setResourceReady(false);
      return;
    }
    setCheckingResource(true);
    try {
      const res = await axios.get(
        `${API_URL}/middleware/resources?type=${encodeURIComponent(form.type)}&version=${encodeURIComponent(form.version)}`
      );
      if (res.data && res.data.code === 0) {
        const list = res.data.data || [];
        setResourceReady(Array.isArray(list) && list.length > 0);
      } else {
        setResourceReady(false);
      }
    } catch (e) {
      setResourceReady(false);
    } finally {
      setCheckingResource(false);
    }
  }, [form.type, form.version]);
  useEffect(() => {
    axios.get(`${API_URL}/servers`).then((r) => setServers(r.data || [])).catch(() => setServers([]));
  }, []);
  useEffect(() => {
    if (deployOpen) {
      setSystemdStatus("unknown");
      checkPreflight();
      checkResource();
    }
  }, [deployOpen, checkPreflight, checkResource]);
  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/middleware`);
      if (res.data && res.data.code === 0) {
        setInstances(res.data.data || []);
      } else {
        setError(res.data?.message || "\u52A0\u8F7D\u5931\u8D25");
      }
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u52A0\u8F7D\u5931\u8D25");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    fetchList();
  }, [fetchList]);
  const updateInstance = (data) => {
    setInstances((prev) => {
      const idx = prev.findIndex((i) => i.id === data.id);
      if (idx === -1) return [data, ...prev];
      const next = [...prev];
      next[idx] = data;
      return next;
    });
  };
  const handleTypeChange = (type) => {
    const m = MIDDLEWARE_META[type] || {};
    setForm((f) => ({
      ...f,
      type,
      // 不再强制写死 defaultVersion 到版本输入框；版本留空，
      // 待用户上传安装包时按文件名自动识别（R2），或手动填写。
      version: "",
      port: m.defaultPort != null ? m.defaultPort : "",
      console_port: m.consolePort != null ? m.consolePort : "",
      // 切换类型时重置高级路径（留空 → 后端按 <type>-<name> 计算默认）
      data_dir: "",
      package_path: "",
      dependency_package_path: "",
      software_path: ""
    }));
    setResourceReady(false);
  };
  const addTarget = () => setForm((f) => ({ ...f, targets: [...f.targets, { ...EMPTY_TARGET }] }));
  const removeTarget = (idx) => setForm((f) => ({ ...f, targets: f.targets.filter((_, i) => i !== idx) }));
  const updateTarget = (idx, field, value) => setForm((f) => ({ ...f, targets: f.targets.map((t, i) => i === idx ? { ...t, [field]: value } : t) }));
  const handleDeploy = async () => {
    setFormError("");
    if (!form.name.trim()) {
      setFormError("\u8BF7\u586B\u5199\u5B9E\u4F8B\u540D\u79F0");
      return;
    }
    if (!resourceReady) {
      setFormError(`\u8BF7\u5148\u4E0A\u4F20 ${form.type} ${form.version} \u7684\u5B89\u88C5\u5305`);
      return;
    }
    if (form.targetMode === "server" && !form.serverId) {
      setFormError("\u8BF7\u9009\u62E9\u4E00\u53F0\u5DF2\u767B\u8BB0\u670D\u52A1\u5668");
      return;
    }
    const extra = {};
    if (form.type === "redis") extra.redis_password = form.redis_password;
    if (form.type === "mongo") {
      if (form.mongo_username) extra.mongo_username = form.mongo_username;
      if (form.mongo_password) extra.mongo_password = form.mongo_password;
    }
    if (form.type === "minio") {
      extra.minio_user = form.minio_user;
      extra.minio_password = form.minio_password;
      if (form.console_port) extra.console_port = Number(form.console_port);
    }
    if (form.type === "tomcat" && form.jdk_home.trim()) {
      extra.jdk_home = form.jdk_home.trim();
    }
    const basePayload = {
      type: form.type,
      name: form.name.trim(),
      version: form.version,
      port: form.port === "" || form.port == null ? null : Number(form.port),
      data_dir: form.data_dir || void 0,
      extra_config: extra
    };
    let payload;
    if (form.targetMode === "local") {
      payload = { ...basePayload, server_id: null };
    } else if (form.targetMode === "server") {
      payload = { ...basePayload, server_id: Number(form.serverId) };
    } else {
      const targets = form.targets.filter((t) => (t.host || "").trim()).map((t) => ({
        host: (t.host || "").trim(),
        ssh_port: t.ssh_port ? Number(t.ssh_port) : 22,
        username: t.username || "root",
        password: t.password || void 0,
        auth_type: "password",
        deploy_path: t.deploy_path || void 0,
        // P1-4 / P1-5：高级安装路径（可选，留空则后端按 <type>-<name> 计算默认）
        package_path: form.package_path?.trim() || void 0,
        dependency_package_path: form.dependency_package_path?.trim() || void 0,
        software_path: form.software_path?.trim() || void 0,
        data_dir: form.data_dir?.trim() || void 0
      }));
      if (targets.length === 0) {
        setFormError("\u8BF7\u81F3\u5C11\u586B\u5199\u4E00\u4E2A\u76EE\u6807\u4E3B\u673A IP");
        return;
      }
      payload = { ...basePayload, targets };
    }
    try {
      const res = await axios.post(`${API_URL}/middleware/deploy`, payload);
      if (res.data && res.data.code === 0) {
        setDeployOpen(false);
        setForm(EMPTY_FORM);
        setResourceReady(false);
        fetchList();
        const data = res.data.data;
        const first = Array.isArray(data) ? data[0] : data;
        if (first && first.id != null) {
          openLogs({ id: first.id, name: first.name || form.name.trim() });
        }
      } else {
        setFormError(res.data?.message || "\u90E8\u7F72\u5931\u8D25");
      }
    } catch (e) {
      setFormError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u90E8\u7F72\u5931\u8D25");
    }
  };
  const doAction = async (id, action) => {
    setError("");
    try {
      const isGet = action === "status";
      const res = isGet ? await axios.get(`${API_URL}/middleware/${id}/${action}`) : await axios.post(`${API_URL}/middleware/${id}/${action}`);
      if (res.data && res.data.code === 0) {
        updateInstance(res.data.data);
      } else {
        setError(res.data?.message || "\u64CD\u4F5C\u5931\u8D25");
      }
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u64CD\u4F5C\u5931\u8D25");
    }
  };
  const openLogs = async (inst) => {
    setError("");
    try {
      const res = await axios.get(`${API_URL}/middleware/${inst.id}/logs?tail=200`);
      if (res.data && res.data.code === 0) {
        setCurrentLogs(res.data.data?.logs || "(\u65E0\u65E5\u5FD7\u8F93\u51FA)");
        setLogTitle(`${inst.name} \u65E5\u5FD7`);
        setLogsOpen(true);
      } else {
        setError(res.data?.message || "\u8BFB\u53D6\u65E5\u5FD7\u5931\u8D25");
      }
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u8BFB\u53D6\u65E5\u5FD7\u5931\u8D25");
    }
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setError("");
    try {
      await axios.delete(`${API_URL}/middleware/${deleteTarget.id}`);
      setInstances((prev) => prev.filter((i) => i.id !== deleteTarget.id));
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || "\u5220\u9664\u5931\u8D25");
    } finally {
      setDeleteTarget(null);
    }
  };
  return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "sp-page-header" }, /* @__PURE__ */ React.createElement("h1", { className: "sp-page-title" }, "\u4E2D\u95F4\u4EF6"), /* @__PURE__ */ React.createElement("div", { className: "sp-page-actions" }, /* @__PURE__ */ React.createElement(Button, { variant: "primary", icon: /* @__PURE__ */ React.createElement(Plus, { size: 16 }), onClick: () => {
    setForm(EMPTY_FORM);
    setFormError("");
    setResourceReady(false);
    setDeployOpen(true);
  } }, "\u90E8\u7F72\u4E2D\u95F4\u4EF6"), /* @__PURE__ */ React.createElement(Button, { variant: "default", icon: /* @__PURE__ */ React.createElement(RefreshCw, { size: 16 }), onClick: fetchList }, "\u5237\u65B0"))), error && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8, color: "var(--sp-error)", background: "var(--sp-error-light)", border: "1px solid var(--sp-error)", borderRadius: "var(--sp-radius-md)", padding: "8px 12px", marginBottom: "var(--sp-space-md)", fontSize: "var(--sp-fs-sm)" } }, /* @__PURE__ */ React.createElement(AlertCircle, { size: 16 }), /* @__PURE__ */ React.createElement("span", null, error)), loading ? /* @__PURE__ */ React.createElement("div", { className: "loading" }, "\u52A0\u8F7D\u4E2D...") : instances.length === 0 ? /* @__PURE__ */ React.createElement(Card, null, /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center", color: "var(--sp-text-muted)", padding: "var(--sp-space-xl)" } }, /* @__PURE__ */ React.createElement(Boxes, { size: 40, style: { marginBottom: 12, opacity: 0.6 } }), /* @__PURE__ */ React.createElement("div", null, "\u6682\u65E0\u4E2D\u95F4\u4EF6\u5B9E\u4F8B\uFF0C\u70B9\u51FB\u300C\u90E8\u7F72\u4E2D\u95F4\u4EF6\u300D\u5F00\u59CB\u3002"))) : /* @__PURE__ */ React.createElement("div", { className: "card-grid" }, instances.map((inst) => {
    const isRuntime = isRuntimeType(inst.type);
    const isService = isServiceType(inst.type);
    return /* @__PURE__ */ React.createElement(Card, { key: inst.id, bodyClassName: "" }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--sp-space-md)" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8 } }, /* @__PURE__ */ React.createElement(Boxes, { size: 20, style: { color: "var(--sp-primary)" } }), /* @__PURE__ */ React.createElement("strong", { style: { fontSize: "var(--sp-fs-md)", color: "var(--sp-text-primary)" } }, inst.name), /* @__PURE__ */ React.createElement("span", { className: "sp-badge sp-badge--info" }, TYPE_LABEL[inst.type] || inst.type), isRuntime && /* @__PURE__ */ React.createElement("span", { className: "sp-badge sp-badge--muted" }, "runtime")), /* @__PURE__ */ React.createElement(StatusBadge, { status: inst.status })), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px", fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-secondary)", marginBottom: "var(--sp-space-md)" } }, /* @__PURE__ */ React.createElement("span", null, "\u7248\u672C"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.version), isService && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "\u7AEF\u53E3"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.port, inst.console_port ? ` / \u63A7\u5236\u53F0 ${inst.console_port}` : "")), /* @__PURE__ */ React.createElement("span", null, "\u76EE\u6807\u4E3B\u673A"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.host || "\u672C\u673A"), /* @__PURE__ */ React.createElement("span", null, "\u6570\u636E\u76EE\u5F55"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)", wordBreak: "break-all" } }, inst.data_dir), inst.install_prefix && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "\u5B89\u88C5\u524D\u7F00"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)", wordBreak: "break-all" } }, inst.install_prefix)), isService && inst.pid != null && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "PID"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.pid)), isService && inst.uptime && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "\u8FD0\u884C\u65F6\u957F"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.uptime)), isService && inst.memory_bytes != null && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "\u5185\u5B58"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)" } }, formatBytes(inst.memory_bytes))), isService && inst.cpu_percent != null && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "CPU"), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-primary)" } }, inst.cpu_percent, "%")), isService && inst.enabled != null && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "\u5F00\u673A\u81EA\u542F"), /* @__PURE__ */ React.createElement("span", { className: `sp-badge ${inst.enabled ? "sp-badge--success" : "sp-badge--warning"}`, style: { justifySelf: "start" } }, inst.enabled ? "\u662F" : "\u5426"))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: 6 } }, isService && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Button, { size: "compact", variant: "default", icon: /* @__PURE__ */ React.createElement(Play, { size: 14 }), onClick: () => doAction(inst.id, "start"), disabled: inst.status === "running" || inst.status === "deploying" }, "\u542F\u52A8"), /* @__PURE__ */ React.createElement(Button, { size: "compact", variant: "default", icon: /* @__PURE__ */ React.createElement(Square, { size: 14 }), onClick: () => doAction(inst.id, "stop"), disabled: inst.status === "stopped" || inst.status === "deploying" }, "\u505C\u6B62"), /* @__PURE__ */ React.createElement(Button, { size: "compact", variant: "default", icon: /* @__PURE__ */ React.createElement(RotateCw, { size: 14 }), onClick: () => doAction(inst.id, "restart") }, "\u91CD\u542F"), /* @__PURE__ */ React.createElement(Button, { size: "compact", variant: "default", icon: /* @__PURE__ */ React.createElement(Terminal, { size: 14 }), onClick: () => openLogs(inst) }, "\u65E5\u5FD7")), /* @__PURE__ */ React.createElement(Button, { size: "compact", variant: "default", icon: /* @__PURE__ */ React.createElement(RefreshCw, { size: 14 }), onClick: () => doAction(inst.id, "status") }, "\u72B6\u6001"), /* @__PURE__ */ React.createElement(Button, { size: "compact", variant: "danger", icon: /* @__PURE__ */ React.createElement(Trash2, { size: 14 }), onClick: () => setDeleteTarget(inst) }, "\u5220\u9664")));
  })), /* @__PURE__ */ React.createElement(
    Modal,
    {
      open: deployOpen,
      title: "\u90E8\u7F72\u4E2D\u95F4\u4EF6",
      width: 560,
      onClose: () => setDeployOpen(false),
      footer: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Button, { variant: "default", onClick: () => setDeployOpen(false) }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement(Button, { variant: "primary", icon: /* @__PURE__ */ React.createElement(ServerIcon, { size: 16 }), onClick: handleDeploy, disabled: !resourceReady }, "\u5F00\u59CB\u90E8\u7F72"))
    },
    formError && /* @__PURE__ */ React.createElement("div", { style: { color: "var(--sp-error)", background: "var(--sp-error-light)", border: "1px solid var(--sp-error)", borderRadius: "var(--sp-radius-md)", padding: "8px 12px", marginBottom: "var(--sp-space-md)", fontSize: "var(--sp-fs-sm)" } }, formError),
    /* @__PURE__ */ React.createElement("div", { style: { fontSize: "var(--sp-fs-xs)", color: "var(--sp-text-muted)", marginBottom: "var(--sp-space-md)" } }, "\u76EE\u6807\u673A systemd\uFF1A", systemdStatus === "available" ? "\u53EF\u7528" : systemdStatus === "unavailable" ? "\u4E0D\u53EF\u7528\uFF08\u90E8\u7F72\u5C06\u5931\u8D25\uFF09" : "\u672A\u77E5\uFF08\u9884\u68C0\u672A\u901A\u8FC7\u6216\u8BF7\u6C42\u5931\u8D25\uFF09"),
    /* @__PURE__ */ React.createElement("div", { className: "sp-form-group" }, /* @__PURE__ */ React.createElement("label", { className: "sp-form-label" }, "\u7C7B\u578B"), /* @__PURE__ */ React.createElement("select", { className: "sp-input", value: form.type, onChange: (e) => handleTypeChange(e.target.value) }, MIDDLEWARE_TYPES.map((t) => /* @__PURE__ */ React.createElement("option", { key: t.type, value: t.type }, t.label)))),
    /* @__PURE__ */ React.createElement(Input, { label: "\u5B9E\u4F8B\u540D\u79F0", value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }), placeholder: "\u5982 my-redis" }),
    /* @__PURE__ */ React.createElement("div", { className: "sp-form-group" }, /* @__PURE__ */ React.createElement("label", { className: "sp-form-label" }, "\u90E8\u7F72\u76EE\u6807"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "0.5rem", marginBottom: "0.75rem" } }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: `btn ${form.targetMode === "local" ? "btn-primary" : "btn-outline"}`,
        onClick: () => setForm((f) => ({ ...f, targetMode: "local" })),
        style: { display: "inline-flex", alignItems: "center", gap: 6 }
      },
      /* @__PURE__ */ React.createElement(Server, { size: 16 }),
      " \u672C\u673A"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: `btn ${form.targetMode === "server" ? "btn-primary" : "btn-outline"}`,
        onClick: () => setForm((f) => ({ ...f, targetMode: "server" })),
        style: { display: "inline-flex", alignItems: "center", gap: 6 }
      },
      /* @__PURE__ */ React.createElement(ServerIcon, { size: 16 }),
      " \u5DF2\u767B\u8BB0\u670D\u52A1\u5668"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: `btn ${form.targetMode === "manual" ? "btn-primary" : "btn-outline"}`,
        onClick: () => setForm((f) => ({ ...f, targetMode: "manual" })),
        style: { display: "inline-flex", alignItems: "center", gap: 6 }
      },
      /* @__PURE__ */ React.createElement(Plus, { size: 16 }),
      " \u624B\u52A8\u4E3B\u673A"
    )), form.targetMode === "local" && /* @__PURE__ */ React.createElement("p", { style: { fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-muted)" } }, "\u90E8\u7F72\u5230\u9762\u677F\u6240\u5728\u670D\u52A1\u5668\uFF08\u672C\u673A\uFF09\u3002\u9700\u672C\u673A\u4E3A Linux + systemd\uFF0C\u5426\u5219\u90E8\u7F72\u5C06\u5931\u8D25\u3002"), form.targetMode === "server" && /* @__PURE__ */ React.createElement("div", { className: "form-group" }, /* @__PURE__ */ React.createElement(
      "select",
      {
        className: "sp-input",
        value: form.serverId,
        onChange: (e) => setForm((f) => ({ ...f, serverId: e.target.value }))
      },
      /* @__PURE__ */ React.createElement("option", { value: "" }, "\u2014 \u8BF7\u9009\u62E9 \u2014"),
      servers.map((s) => /* @__PURE__ */ React.createElement("option", { key: s.id, value: s.id }, s.name, " (", s.host, ")"))
    ), servers.length === 0 && /* @__PURE__ */ React.createElement("p", { style: { fontSize: "var(--sp-fs-xs)", color: "var(--sp-error)", marginTop: "0.4rem" } }, "\u6682\u65E0\u5DF2\u767B\u8BB0\u670D\u52A1\u5668\uFF0C\u8BF7\u5148\u5230\u300C\u670D\u52A1\u5668\u7BA1\u7406\u300D\u6DFB\u52A0\uFF0C\u6216\u9009\u62E9\u300C\u624B\u52A8\u4E3B\u673A\u300D\u3002")), form.targetMode === "manual" && /* @__PURE__ */ React.createElement(React.Fragment, null, form.targets.map((t, idx) => /* @__PURE__ */ React.createElement("div", { key: idx, style: { border: "1px solid var(--sp-border-base)", borderRadius: "var(--sp-radius-md)", padding: "0.75rem", marginBottom: "0.75rem", background: "var(--sp-page-bg)" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: 600, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-primary)" } }, "\u4E3B\u673A ", idx + 1), form.targets.length > 1 && /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn-outline", style: { padding: "0.2rem 0.5rem", fontSize: "0.75rem", color: "var(--sp-error)", borderColor: "var(--sp-error-light)" }, onClick: () => removeTarget(idx) }, "\u5220\u9664")), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" } }, /* @__PURE__ */ React.createElement(Input, { label: "IP / \u57DF\u540D", value: t.host, onChange: (e) => updateTarget(idx, "host", e.target.value), placeholder: "192.168.1.10" }), /* @__PURE__ */ React.createElement(Input, { label: "SSH \u7AEF\u53E3", type: "number", value: t.ssh_port, onChange: (e) => updateTarget(idx, "ssh_port", e.target.value) }), /* @__PURE__ */ React.createElement(Input, { label: "\u8D26\u53F7", value: t.username, onChange: (e) => updateTarget(idx, "username", e.target.value), placeholder: "root" }), /* @__PURE__ */ React.createElement(Input, { label: "\u5BC6\u7801", type: "password", value: t.password, onChange: (e) => updateTarget(idx, "password", e.target.value) })), /* @__PURE__ */ React.createElement(Input, { label: "\u90E8\u7F72\u8DEF\u5F84\uFF08\u53EF\u9009\uFF0C\u9ED8\u8BA4 /opt/service-panel/middleware/<type>-<name>/data\uFF09", value: t.deploy_path, onChange: (e) => updateTarget(idx, "deploy_path", e.target.value), placeholder: "/opt/...", wrapperStyle: { marginTop: "0.5rem" } }))), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn-outline", style: { display: "inline-flex", alignItems: "center", gap: 4 }, onClick: addTarget }, /* @__PURE__ */ React.createElement(Plus, { size: 16 }), " \u6DFB\u52A0\u76EE\u6807\u4E3B\u673A"))),
    /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "var(--sp-space-md)" } }, /* @__PURE__ */ React.createElement(Input, { label: "\u7248\u672C", value: form.version, onChange: (e) => {
      setForm({ ...form, version: e.target.value });
      setResourceReady(false);
    }, wrapperStyle: { flex: 1 } }), !runtime && /* @__PURE__ */ React.createElement(Input, { label: "\u7AEF\u53E3", type: "number", value: form.port, onChange: (e) => setForm({ ...form, port: e.target.value }), wrapperStyle: { flex: 1 } }), form.type === "minio" && /* @__PURE__ */ React.createElement(Input, { label: "\u63A7\u5236\u53F0\u7AEF\u53E3", type: "number", value: form.console_port, onChange: (e) => setForm({ ...form, console_port: e.target.value }), wrapperStyle: { flex: 1 } })),
    /* @__PURE__ */ React.createElement(Input, { label: "\u6570\u636E\u76EE\u5F55\uFF08\u53EF\u9009\uFF0C\u9ED8\u8BA4 /opt/service-panel/middleware/<type>-<name>/data\uFF09", value: form.data_dir, onChange: (e) => setForm({ ...form, data_dir: e.target.value }), placeholder: dataDirDefault(form.type, form.name || "<name>") }),
    /* @__PURE__ */ React.createElement("div", { className: "sp-form-group", style: { marginTop: "var(--sp-space-md)" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: 600, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-primary)", marginBottom: "var(--sp-space-sm)" } }, "\u9AD8\u7EA7\u5B89\u88C5\u8DEF\u5F84\uFF08\u53EF\u9009\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gap: "var(--sp-space-sm)", padding: "var(--sp-space-md)", border: "1px solid var(--sp-border-base)", borderRadius: "var(--sp-radius-md)", background: "var(--sp-page-bg)" } }, /* @__PURE__ */ React.createElement(
      Input,
      {
        label: "\u5B89\u88C5\u5305\u8DEF\u5F84\uFF08\u76EE\u6807\u673A\u5DF2\u5B58\u5728\u7684\u5B89\u88C5\u5305\uFF1B\u7559\u7A7A\u5219\u4F7F\u7528\u672C\u5E73\u53F0\u5DF2\u4E0A\u4F20\u5B89\u88C5\u5305\uFF09",
        value: form.package_path,
        onChange: (e) => setForm({ ...form, package_path: e.target.value }),
        placeholder: "/opt/packages/nginx-1.22.0.tar.gz"
      }
    ), /* @__PURE__ */ React.createElement(
      Input,
      {
        label: "\u4F9D\u8D56\u5305\u8DEF\u5F84\uFF08\u5982 python \u7684 rpm \u4F9D\u8D56\u76EE\u5F55\uFF1B\u53EF\u9009\uFF09",
        value: form.dependency_package_path,
        onChange: (e) => setForm({ ...form, dependency_package_path: e.target.value }),
        placeholder: "/opt/deps/rpms"
      }
    ), /* @__PURE__ */ React.createElement(
      Input,
      {
        label: "\u8F6F\u4EF6\u8DEF\u5F84\uFF08\u5B89\u88C5\u524D\u7F00\uFF1B\u7559\u7A7A\u9ED8\u8BA4\u6309 <type>-<name> \u9694\u79BB\uFF09",
        value: form.software_path,
        onChange: (e) => setForm({ ...form, software_path: e.target.value }),
        placeholder: softwarePathDefault(form.type, form.name || "<name>")
      }
    ), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "var(--sp-space-lg)", marginTop: "var(--sp-space-xs)" } }, /* @__PURE__ */ React.createElement("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-secondary)", cursor: "pointer" } }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: form.systemd_enabled, onChange: (e) => setForm({ ...form, systemd_enabled: e.target.checked }) }), "\u5F00\u673A\u81EA\u542F\uFF08systemctl enable\uFF09"), /* @__PURE__ */ React.createElement("label", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--sp-fs-sm)", color: "var(--sp-text-secondary)", cursor: "pointer" } }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: form.auto_start, onChange: (e) => setForm({ ...form, auto_start: e.target.checked }) }), "\u90E8\u7F72\u540E\u81EA\u52A8\u542F\u52A8")))),
    form.type === "redis" && /* @__PURE__ */ React.createElement(Input, { label: "Redis \u5BC6\u7801\uFF08\u9ED8\u8BA4 123456\uFF09", value: form.redis_password, onChange: (e) => setForm({ ...form, redis_password: e.target.value }) }),
    form.type === "mongo" && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "var(--sp-space-md)" } }, /* @__PURE__ */ React.createElement(Input, { label: "Mongo \u7528\u6237\u540D\uFF08\u53EF\u9009\uFF0C\u7559\u7A7A\u4E0D\u5F00\u542F\u9274\u6743\uFF09", value: form.mongo_username, onChange: (e) => setForm({ ...form, mongo_username: e.target.value }), wrapperStyle: { flex: 1 } }), /* @__PURE__ */ React.createElement(Input, { label: "Mongo \u5BC6\u7801", type: "password", value: form.mongo_password, onChange: (e) => setForm({ ...form, mongo_password: e.target.value }), wrapperStyle: { flex: 1 } })),
    form.type === "minio" && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "var(--sp-space-md)" } }, /* @__PURE__ */ React.createElement(Input, { label: "MinIO \u8D26\u53F7\uFF08\u9ED8\u8BA4 minioadmin\uFF09", value: form.minio_user, onChange: (e) => setForm({ ...form, minio_user: e.target.value }), wrapperStyle: { flex: 1 } }), /* @__PURE__ */ React.createElement(Input, { label: "MinIO \u5BC6\u7801", type: "password", value: form.minio_password, onChange: (e) => setForm({ ...form, minio_password: e.target.value }), wrapperStyle: { flex: 1 } })),
    form.type === "tomcat" && /* @__PURE__ */ React.createElement(Input, { label: "JDK HOME\uFF08\u53EF\u9009\uFF1B\u7559\u7A7A\u5219\u81EA\u52A8\u4F7F\u7528\u540C\u4E3B\u673A\u5DF2\u90E8\u7F72\u7684 jdk \u5B9E\u4F8B\uFF09", value: form.jdk_home, onChange: (e) => setForm({ ...form, jdk_home: e.target.value }), placeholder: "/opt/service-panel/middleware/jdk-xxx/home" }),
    /* @__PURE__ */ React.createElement("div", { style: { marginTop: "var(--sp-space-md)" } }, /* @__PURE__ */ React.createElement(
      ResourceUploader,
      {
        type: form.type,
        version: form.version,
        onUploaded: () => {
          setResourceReady(true);
          setFormError("");
        },
        onVersionParsed: (v) => {
          setForm((f) => ({ ...f, version: v }));
          setResourceReady(false);
        }
      }
    ), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: "var(--sp-fs-xs)" } }, checkingResource ? /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-muted)" } }, "\u6B63\u5728\u68C0\u67E5\u5B89\u88C5\u5305\u2026") : resourceReady ? /* @__PURE__ */ React.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, color: "var(--sp-success)" } }, /* @__PURE__ */ React.createElement(UploadCloud, { size: 14 }), " \u5B89\u88C5\u5305\u5DF2\u4E0A\u4F20\uFF0C\u53EF\u90E8\u7F72") : /* @__PURE__ */ React.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, color: "var(--sp-warning)" } }, /* @__PURE__ */ React.createElement(AlertCircle, { size: 14 }), " \u8BF7\u5148\u4E0A\u4F20 ", form.type, " ", form.version, " \u7684\u5B89\u88C5\u5305\u540E\u518D\u90E8\u7F72")))
  ), /* @__PURE__ */ React.createElement(
    Modal,
    {
      open: logsOpen,
      title: logTitle,
      width: 720,
      onClose: () => setLogsOpen(false),
      footer: /* @__PURE__ */ React.createElement(Button, { variant: "default", onClick: () => setLogsOpen(false) }, "\u5173\u95ED")
    },
    /* @__PURE__ */ React.createElement(
      "pre",
      {
        className: "sp-log-pre",
        style: {
          fontFamily: 'var(--sp-font-code), "JetBrains Mono", "Fira Code", "Cascadia Code", Consolas, monospace',
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          overflowWrap: "anywhere",
          margin: 0
        }
      },
      currentLogs
    )
  ), /* @__PURE__ */ React.createElement(
    ConfirmDialog,
    {
      open: !!deleteTarget,
      danger: true,
      title: "\u786E\u8BA4\u5220\u9664\u4E2D\u95F4\u4EF6\u5B9E\u4F8B\uFF1F",
      message: deleteTarget ? `\u5C06\u505C\u6B62\u5E76\u79FB\u9664\u670D\u52A1\uFF08\u542B\u6570\u636E\u76EE\u5F55\uFF09\uFF0C\u5B9E\u4F8B\u300C${deleteTarget.name}\u300D\u5C06\u88AB\u6C38\u4E45\u5220\u9664\uFF0C\u6B64\u64CD\u4F5C\u4E0D\u53EF\u6062\u590D\u3002` : "",
      confirmText: "\u5220\u9664",
      cancelText: "\u53D6\u6D88",
      onConfirm: confirmDelete,
      onCancel: () => setDeleteTarget(null)
    }
  ));
}
