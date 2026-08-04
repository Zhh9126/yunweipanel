import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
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
  UploadCloud,
} from 'lucide-react';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card from '../components/ui/Card';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import StatusBadge from '../components/ui/StatusBadge';
import {
  MIDDLEWARE_TYPES,
  MIDDLEWARE_META,
  TYPE_LABEL,
  isServiceType,
  isRuntimeType,
  softwarePathDefault,
  dataDirDefault,
} from '../constants/middlewareTypes';
import ResourceUploader from '../components/middleware/ResourceUploader';

const API_URL = '/api';

const EMPTY_TARGET = { host: '', ssh_port: 22, username: 'root', password: '', deploy_path: '', auth_type: 'password' };

function formatBytes(b) {
  if (b == null || b === '') return '-';
  const n = Number(b);
  if (Number.isNaN(n) || n < 0) return '-';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

const EMPTY_FORM = {
  type: 'nginx',
  name: '',
  version: '', // 版本不再预填默认值；选类型后由安装包文件名自动识别（R2）
  port: 80,
  data_dir: '',
  // P1-4 / P1-5：高级安装路径（可选；留空则后端按 <type>-<name> 自动计算默认值）
  package_path: '',
  dependency_package_path: '',
  software_path: '',
  systemd_enabled: true, // 开机自启（systemctl enable）
  auto_start: true, // 部署后自动启动（systemctl start / nohup）
  redis_password: '123456',
  mongo_username: '',
  mongo_password: '',
  minio_user: 'minioadmin',
  minio_password: 'minioadmin',
  console_port: 9001,
  jdk_home: '',
  targetMode: 'manual', // 'local' | 'server' | 'manual'
  serverId: '',
  targets: [{ ...EMPTY_TARGET }],
};

export default function Middlewares() {
  const [instances, setInstances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [deployOpen, setDeployOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  const [logsOpen, setLogsOpen] = useState(false);
  const [logTitle, setLogTitle] = useState('');
  const [currentLogs, setCurrentLogs] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);

  // best-effort 预检目标机 systemd 状态（不阻断部署）
  const [systemdStatus, setSystemdStatus] = useState('unknown'); // 'unknown' | 'available' | 'unavailable'
  // 资源是否已上传（部署前置条件）
  const [resourceReady, setResourceReady] = useState(false);
  const [checkingResource, setCheckingResource] = useState(false);
  // 已登记服务器列表（供「已登记服务器」模式选择）
  const [servers, setServers] = useState([]);

  const meta = MIDDLEWARE_META[form.type] || {};
  const runtime = isRuntimeType(form.type);

  const checkPreflight = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (form.targetMode === 'local') {
        params.append('server_id', '');
      } else if (form.targetMode === 'server' && form.serverId) {
        params.append('server_id', form.serverId);
      }
      if (form.type) params.append('type', form.type);
      if (form.version) params.append('version', form.version);
      if (form.name) params.append('name', form.name);
      if (form.port && !runtime) params.append('port', form.port);
      const res = await axios.get(`${API_URL}/middleware/preflight?${params.toString()}`);
      if (res.data && res.data.code === 0) {
        const d = res.data.data || {};
        setSystemdStatus(d.systemd_available ? 'available' : 'unavailable');
        // 后端已根据 type/name 计算出默认路径，自动回填到表单（用户仍可手动修改）
        setForm((f) => ({
          ...f,
          software_path: f.software_path || d.software_path_default || '',
          data_dir: f.data_dir || d.data_dir_default || '',
        }));
      } else {
        setSystemdStatus('unknown');
      }
    } catch (e) {
      setSystemdStatus('unknown');
    }
  }, [form.targetMode, form.serverId, form.type, form.version, form.name, form.port, runtime]);

  // 查询某类型+版本的安装包是否已上传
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

  // 加载已登记服务器列表（只加载一次）
  useEffect(() => {
    axios.get(`${API_URL}/servers`)
      .then((r) => setServers(r.data || []))
      .catch(() => setServers([]));
  }, []);

  useEffect(() => {
    if (deployOpen) {
      setSystemdStatus('unknown');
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
        setError(res.data?.message || '加载失败');
      }
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || '加载失败');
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
      version: '',
      port: m.defaultPort != null ? m.defaultPort : '',
      console_port: m.consolePort != null ? m.consolePort : '',
      // 切换类型时重置高级路径（留空 → 后端按 <type>-<name> 计算默认）
      data_dir: '',
      package_path: '',
      dependency_package_path: '',
      software_path: '',
    }));
    setResourceReady(false);
  };

  const addTarget = () => setForm(f => ({ ...f, targets: [...f.targets, { ...EMPTY_TARGET }] }));
  const removeTarget = (idx) => setForm(f => ({ ...f, targets: f.targets.filter((_, i) => i !== idx) }));
  const updateTarget = (idx, field, value) =>
    setForm(f => ({ ...f, targets: f.targets.map((t, i) => (i === idx ? { ...t, [field]: value } : t)) }));

  const handleDeploy = async () => {
    setFormError('');
    if (!form.name.trim()) {
      setFormError('请填写实例名称');
      return;
    }
    if (!resourceReady) {
      setFormError(`请先上传 ${form.type} ${form.version} 的安装包`);
      return;
    }

    // 校验目标选择
    if (form.targetMode === 'server' && !form.serverId) {
      setFormError('请选择一台已登记服务器');
      return;
    }

    const extra = {};
    if (form.type === 'redis') extra.redis_password = form.redis_password;
    if (form.type === 'mongo') {
      if (form.mongo_username) extra.mongo_username = form.mongo_username;
      if (form.mongo_password) extra.mongo_password = form.mongo_password;
    }
    if (form.type === 'minio') {
      extra.minio_user = form.minio_user;
      extra.minio_password = form.minio_password;
      if (form.console_port) extra.console_port = Number(form.console_port);
    }
    if (form.type === 'tomcat' && form.jdk_home.trim()) {
      extra.jdk_home = form.jdk_home.trim();
    }

    const basePayload = {
      type: form.type,
      name: form.name.trim(),
      version: form.version,
      port: form.port === '' || form.port == null ? null : Number(form.port),
      data_dir: form.data_dir || undefined,
      extra_config: extra,
    };

    let payload;
    if (form.targetMode === 'local') {
      payload = { ...basePayload, server_id: null };
    } else if (form.targetMode === 'server') {
      payload = { ...basePayload, server_id: Number(form.serverId) };
    } else {
      const targets = form.targets
        .filter(t => (t.host || '').trim())
        .map(t => ({
          host: (t.host || '').trim(),
          ssh_port: t.ssh_port ? Number(t.ssh_port) : 22,
          username: t.username || 'root',
          password: t.password || undefined,
          auth_type: 'password',
          deploy_path: t.deploy_path || undefined,
          // P1-4 / P1-5：高级安装路径（可选，留空则后端按 <type>-<name> 计算默认）
          package_path: form.package_path?.trim() || undefined,
          dependency_package_path: form.dependency_package_path?.trim() || undefined,
          software_path: form.software_path?.trim() || undefined,
          data_dir: form.data_dir?.trim() || undefined,
        }));
      if (targets.length === 0) {
        setFormError('请至少填写一个目标主机 IP');
        return;
      }
      payload = { ...basePayload, targets };
    }

    try {
      const res = await axios.post(`${API_URL}/middleware/deploy`, payload);
      if (res.data && res.data.code === 0) {
        // P0-6：部署请求已受理 → 立即关闭表单弹窗，刷新列表，
        // 并自动打开首个实例的日志窗口，让用户第一时间看到部署输出。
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
        setFormError(res.data?.message || '部署失败');
      }
    } catch (e) {
      setFormError(e.response?.data?.message || e.response?.data?.detail || e.message || '部署失败');
    }
  };

  const doAction = async (id, action) => {
    setError('');
    try {
      const isGet = action === 'status';
      const res = isGet
        ? await axios.get(`${API_URL}/middleware/${id}/${action}`)
        : await axios.post(`${API_URL}/middleware/${id}/${action}`);
      if (res.data && res.data.code === 0) {
        updateInstance(res.data.data);
      } else {
        setError(res.data?.message || '操作失败');
      }
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || '操作失败');
    }
  };

  const openLogs = async (inst) => {
    setError('');
    try {
      const res = await axios.get(`${API_URL}/middleware/${inst.id}/logs?tail=200`);
      if (res.data && res.data.code === 0) {
        setCurrentLogs(res.data.data?.logs || '(无日志输出)');
        setLogTitle(`${inst.name} 日志`);
        setLogsOpen(true);
      } else {
        setError(res.data?.message || '读取日志失败');
      }
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || '读取日志失败');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setError('');
    try {
      await axios.delete(`${API_URL}/middleware/${deleteTarget.id}`);
      setInstances((prev) => prev.filter((i) => i.id !== deleteTarget.id));
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.detail || e.message || '删除失败');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div>
      <div className="sp-page-header">
        <h1 className="sp-page-title">中间件</h1>
        <div className="sp-page-actions">
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => { setForm(EMPTY_FORM); setFormError(''); setResourceReady(false); setDeployOpen(true); }}>
            部署中间件
          </Button>
          <Button variant="default" icon={<RefreshCw size={16} />} onClick={fetchList}>
            刷新
          </Button>
        </div>
      </div>

      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--sp-error)', background: 'var(--sp-error-light)', border: '1px solid var(--sp-error)', borderRadius: 'var(--sp-radius-md)', padding: '8px 12px', marginBottom: 'var(--sp-space-md)', fontSize: 'var(--sp-fs-sm)' }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="loading">加载中...</div>
      ) : instances.length === 0 ? (
        <Card>
          <div style={{ textAlign: 'center', color: 'var(--sp-text-muted)', padding: 'var(--sp-space-xl)' }}>
            <Boxes size={40} style={{ marginBottom: 12, opacity: 0.6 }} />
            <div>暂无中间件实例，点击「部署中间件」开始。</div>
          </div>
        </Card>
      ) : (
        <div className="card-grid">
          {instances.map((inst) => {
            const isRuntime = isRuntimeType(inst.type);
            const isService = isServiceType(inst.type);
            return (
              <Card key={inst.id} bodyClassName="">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--sp-space-md)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Boxes size={20} style={{ color: 'var(--sp-primary)' }} />
                    <strong style={{ fontSize: 'var(--sp-fs-md)', color: 'var(--sp-text-primary)' }}>{inst.name}</strong>
                    <span className="sp-badge sp-badge--info">{TYPE_LABEL[inst.type] || inst.type}</span>
                    {isRuntime && <span className="sp-badge sp-badge--muted">runtime</span>}
                  </div>
                  <StatusBadge status={inst.status} />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 'var(--sp-fs-sm)', color: 'var(--sp-text-secondary)', marginBottom: 'var(--sp-space-md)' }}>
                  <span>版本</span><span style={{ color: 'var(--sp-text-primary)' }}>{inst.version}</span>
                  {isService && (<><span>端口</span><span style={{ color: 'var(--sp-text-primary)' }}>{inst.port}{inst.console_port ? ` / 控制台 ${inst.console_port}` : ''}</span></>)}
                  <span>目标主机</span><span style={{ color: 'var(--sp-text-primary)' }}>{inst.host || '本机'}</span>
                  <span>数据目录</span><span style={{ color: 'var(--sp-text-primary)', wordBreak: 'break-all' }}>{inst.data_dir}</span>
                  {inst.install_prefix && (<><span>安装前缀</span><span style={{ color: 'var(--sp-text-primary)', wordBreak: 'break-all' }}>{inst.install_prefix}</span></>)}
                  {isService && inst.pid != null && (<><span>PID</span><span style={{ color: 'var(--sp-text-primary)' }}>{inst.pid}</span></>)}
                  {isService && inst.uptime && (<><span>运行时长</span><span style={{ color: 'var(--sp-text-primary)' }}>{inst.uptime}</span></>)}
                  {isService && inst.memory_bytes != null && (<><span>内存</span><span style={{ color: 'var(--sp-text-primary)' }}>{formatBytes(inst.memory_bytes)}</span></>)}
                  {isService && inst.cpu_percent != null && (<><span>CPU</span><span style={{ color: 'var(--sp-text-primary)' }}>{inst.cpu_percent}%</span></>)}
                  {isService && inst.enabled != null && (
                    <><span>开机自启</span>
                      <span className={`sp-badge ${inst.enabled ? 'sp-badge--success' : 'sp-badge--warning'}`} style={{ justifySelf: 'start' }}>
                        {inst.enabled ? '是' : '否'}
                      </span>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {isService && (
                    <>
                      <Button size="compact" variant="default" icon={<Play size={14} />} onClick={() => doAction(inst.id, 'start')} disabled={inst.status === 'running' || inst.status === 'deploying'}>启动</Button>
                      <Button size="compact" variant="default" icon={<Square size={14} />} onClick={() => doAction(inst.id, 'stop')} disabled={inst.status === 'stopped' || inst.status === 'deploying'}>停止</Button>
                      <Button size="compact" variant="default" icon={<RotateCw size={14} />} onClick={() => doAction(inst.id, 'restart')}>重启</Button>
                      <Button size="compact" variant="default" icon={<Terminal size={14} />} onClick={() => openLogs(inst)}>日志</Button>
                    </>
                  )}
                  {/* runtime 型无守护进程：仅显示状态刷新（版本探测），不显示启停/日志 */}
                  <Button size="compact" variant="default" icon={<RefreshCw size={14} />} onClick={() => doAction(inst.id, 'status')}>状态</Button>
                  <Button size="compact" variant="danger" icon={<Trash2 size={14} />} onClick={() => setDeleteTarget(inst)}>删除</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* 部署弹窗 */}
      <Modal
        open={deployOpen}
        title="部署中间件"
        width={560}
        onClose={() => setDeployOpen(false)}
        footer={
          <>
            <Button variant="default" onClick={() => setDeployOpen(false)}>取消</Button>
            <Button variant="primary" icon={<ServerIcon size={16} />} onClick={handleDeploy} disabled={!resourceReady}>开始部署</Button>
          </>
        }
      >
        {formError && (
          <div style={{ color: 'var(--sp-error)', background: 'var(--sp-error-light)', border: '1px solid var(--sp-error)', borderRadius: 'var(--sp-radius-md)', padding: '8px 12px', marginBottom: 'var(--sp-space-md)', fontSize: 'var(--sp-fs-sm)' }}>
            {formError}
          </div>
        )}

        {/* best-effort 目标机 systemd 状态提示（不阻断部署，仅影响「注册为系统服务」是否可用） */}
        <div style={{ fontSize: 'var(--sp-fs-xs)', color: 'var(--sp-text-muted)', marginBottom: 'var(--sp-space-md)' }}>
          目标机 systemd：
          {systemdStatus === 'available'
            ? '可用（部署后可选注册为系统服务）'
            : systemdStatus === 'unavailable'
            ? '不可用（部署不受影响，将回退为 nohup 后台运行）'
            : '未知（部署不受影响，脚本成功即视为已部署）'}
        </div>

        <div className="sp-form-group">
          <label className="sp-form-label">类型</label>
          <select className="sp-input" value={form.type} onChange={(e) => handleTypeChange(e.target.value)}>
            {MIDDLEWARE_TYPES.map((t) => (
              <option key={t.type} value={t.type}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <Input label="实例名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="如 my-redis" />

        <div className="sp-form-group">
          <label className="sp-form-label">部署目标</label>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <button
              type="button"
              className={`btn ${form.targetMode === 'local' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setForm(f => ({ ...f, targetMode: 'local' }))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Server size={16} /> 本机
            </button>
            <button
              type="button"
              className={`btn ${form.targetMode === 'server' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setForm(f => ({ ...f, targetMode: 'server' }))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <ServerIcon size={16} /> 已登记服务器
            </button>
            <button
              type="button"
              className={`btn ${form.targetMode === 'manual' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setForm(f => ({ ...f, targetMode: 'manual' }))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Plus size={16} /> 手动主机
            </button>
          </div>

          {form.targetMode === 'local' && (
            <p style={{ fontSize: 'var(--sp-fs-sm)', color: 'var(--sp-text-muted)' }}>
              部署到面板所在服务器（本机）。部署以执行脚本为准；本机为 Linux 时可选择注册为 systemctl 服务，非 systemd 环境会自动回退到 nohup 后台运行，不影响核心部署结果。
            </p>
          )}

          {form.targetMode === 'server' && (
            <div className="form-group">
              <select
                className="sp-input"
                value={form.serverId}
                onChange={(e) => setForm(f => ({ ...f, serverId: e.target.value }))}
              >
                <option value="">— 请选择 —</option>
                {servers.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.host})
                  </option>
                ))}
              </select>
              {servers.length === 0 && (
                <p style={{ fontSize: 'var(--sp-fs-xs)', color: 'var(--sp-error)', marginTop: '0.4rem' }}>
                  暂无已登记服务器，请先到「服务器管理」添加，或选择「手动主机」。
                </p>
              )}
            </div>
          )}

          {form.targetMode === 'manual' && (
            <>
              {form.targets.map((t, idx) => (
                <div key={idx} style={{ border: '1px solid var(--sp-border-base)', borderRadius: 'var(--sp-radius-md)', padding: '0.75rem', marginBottom: '0.75rem', background: 'var(--sp-page-bg)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontWeight: 600, fontSize: 'var(--sp-fs-sm)', color: 'var(--sp-text-primary)' }}>主机 {idx + 1}</span>
                    {form.targets.length > 1 && (
                      <button type="button" className="btn btn-outline" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', color: 'var(--sp-error)', borderColor: 'var(--sp-error-light)' }} onClick={() => removeTarget(idx)}>删除</button>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <Input label="IP / 域名" value={t.host} onChange={e => updateTarget(idx, 'host', e.target.value)} placeholder="192.168.1.10" />
                    <Input label="SSH 端口" type="number" value={t.ssh_port} onChange={e => updateTarget(idx, 'ssh_port', e.target.value)} />
                    <Input label="账号" value={t.username} onChange={e => updateTarget(idx, 'username', e.target.value)} placeholder="root" />
                    <Input label="密码" type="password" value={t.password} onChange={e => updateTarget(idx, 'password', e.target.value)} />
                  </div>
                  <Input label="部署路径（可选，默认 /opt/service-panel/middleware/<type>-<name>/data）" value={t.deploy_path} onChange={e => updateTarget(idx, 'deploy_path', e.target.value)} placeholder="/opt/..." wrapperStyle={{ marginTop: '0.5rem' }} />
                </div>
              ))}
              <button type="button" className="btn btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={addTarget}><Plus size={16} /> 添加目标主机</button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', gap: 'var(--sp-space-md)' }}>
          <Input label="版本" value={form.version} onChange={(e) => { setForm({ ...form, version: e.target.value }); setResourceReady(false); }} wrapperStyle={{ flex: 1 }} />
          {!runtime && (
            <Input label="端口" type="number" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} wrapperStyle={{ flex: 1 }} />
          )}
          {form.type === 'minio' && (
            <Input label="控制台端口" type="number" value={form.console_port} onChange={(e) => setForm({ ...form, console_port: e.target.value })} wrapperStyle={{ flex: 1 }} />
          )}
        </div>

        <Input label="数据目录（可选，默认 /opt/service-panel/middleware/<type>-<name>/data）" value={form.data_dir} onChange={(e) => setForm({ ...form, data_dir: e.target.value })} placeholder={dataDirDefault(form.type, form.name || '<name>')} />

        {/* 高级安装路径（P1-4 / P1-5）：可选，留空则按 <type>-<name> 自动计算默认值 */}
        <div className="sp-form-group" style={{ marginTop: 'var(--sp-space-md)' }}>
          <div style={{ fontWeight: 600, fontSize: 'var(--sp-fs-sm)', color: 'var(--sp-text-primary)', marginBottom: 'var(--sp-space-sm)' }}>
            高级安装路径（可选）
          </div>
          <div style={{ display: 'grid', gap: 'var(--sp-space-sm)', padding: 'var(--sp-space-md)', border: '1px solid var(--sp-border-base)', borderRadius: 'var(--sp-radius-md)', background: 'var(--sp-page-bg)' }}>
            <Input
              label="安装包路径（目标机已存在的安装包；留空则使用本平台已上传安装包）"
              value={form.package_path}
              onChange={(e) => setForm({ ...form, package_path: e.target.value })}
              placeholder="/opt/packages/nginx-1.22.0.tar.gz"
            />
            <Input
              label="依赖包路径（如 python 的 rpm 依赖目录；可选）"
              value={form.dependency_package_path}
              onChange={(e) => setForm({ ...form, dependency_package_path: e.target.value })}
              placeholder="/opt/deps/rpms"
            />
            <Input
              label="软件路径（安装前缀；留空默认按 <type>-<name> 隔离）"
              value={form.software_path}
              onChange={(e) => setForm({ ...form, software_path: e.target.value })}
              placeholder={softwarePathDefault(form.type, form.name || '<name>')}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-space-lg)', marginTop: 'var(--sp-space-xs)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--sp-fs-sm)', color: 'var(--sp-text-secondary)', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.systemd_enabled} onChange={(e) => setForm({ ...form, systemd_enabled: e.target.checked })} />
                开机自启（systemctl enable）
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--sp-fs-sm)', color: 'var(--sp-text-secondary)', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.auto_start} onChange={(e) => setForm({ ...form, auto_start: e.target.checked })} />
                部署后自动启动
              </label>
            </div>
          </div>
        </div>

        {form.type === 'redis' && (
          <Input label="Redis 密码（默认 123456）" value={form.redis_password} onChange={(e) => setForm({ ...form, redis_password: e.target.value })} />
        )}
        {form.type === 'mongo' && (
          <div style={{ display: 'flex', gap: 'var(--sp-space-md)' }}>
            <Input label="Mongo 用户名（可选，留空不开启鉴权）" value={form.mongo_username} onChange={(e) => setForm({ ...form, mongo_username: e.target.value })} wrapperStyle={{ flex: 1 }} />
            <Input label="Mongo 密码" type="password" value={form.mongo_password} onChange={(e) => setForm({ ...form, mongo_password: e.target.value })} wrapperStyle={{ flex: 1 }} />
          </div>
        )}
        {form.type === 'minio' && (
          <div style={{ display: 'flex', gap: 'var(--sp-space-md)' }}>
            <Input label="MinIO 账号（默认 minioadmin）" value={form.minio_user} onChange={(e) => setForm({ ...form, minio_user: e.target.value })} wrapperStyle={{ flex: 1 }} />
            <Input label="MinIO 密码" type="password" value={form.minio_password} onChange={(e) => setForm({ ...form, minio_password: e.target.value })} wrapperStyle={{ flex: 1 }} />
          </div>
        )}
        {form.type === 'tomcat' && (
          <Input label="JDK HOME（可选；留空则自动使用同主机已部署的 jdk 实例）" value={form.jdk_home} onChange={(e) => setForm({ ...form, jdk_home: e.target.value })} placeholder="/opt/service-panel/middleware/jdk-xxx/home" />
        )}

        {/* 安装包上传（部署前置） */}
        <div style={{ marginTop: 'var(--sp-space-md)' }}>
          <ResourceUploader
            type={form.type}
            version={form.version}
            onUploaded={() => { setResourceReady(true); setFormError(''); }}
            onVersionParsed={(v) => {
              // 安装包文件名自动识别出的版本回填到表单（R2）
              setForm((f) => ({ ...f, version: v }));
              setResourceReady(false);
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 'var(--sp-fs-xs)' }}>
            {checkingResource ? (
              <span style={{ color: 'var(--sp-text-muted)' }}>正在检查安装包…</span>
            ) : resourceReady ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--sp-success)' }}>
                <UploadCloud size={14} /> 安装包已上传，可部署
              </span>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--sp-warning)' }}>
                <AlertCircle size={14} /> 请先上传 {form.type} {form.version} 的安装包后再部署
              </span>
            )}
          </div>
        </div>
      </Modal>

      {/* 日志弹窗 */}
      <Modal open={logsOpen} title={logTitle} width={720} onClose={() => setLogsOpen(false)}
        footer={<Button variant="default" onClick={() => setLogsOpen(false)}>关闭</Button>}>
        <pre
          className="sp-log-pre"
          style={{
            fontFamily: 'var(--sp-font-code), "JetBrains Mono", "Fira Code", "Cascadia Code", Consolas, monospace',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            overflowWrap: 'anywhere',
            margin: 0,
          }}
        >{currentLogs}</pre>
      </Modal>

      {/* 删除二次确认 */}
      <ConfirmDialog
        open={!!deleteTarget}
        danger
        title="确认删除中间件实例？"
        message={deleteTarget ? `将停止并移除服务（含数据目录），实例「${deleteTarget.name}」将被永久删除，此操作不可恢复。` : ''}
        confirmText="删除"
        cancelText="取消"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
