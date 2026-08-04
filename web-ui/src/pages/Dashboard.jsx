import { bjTime } from '../utils/time';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import axios from 'axios';
import { useServers } from '../utils/ServerContext';
import {
  Play, Square, RotateCw, Trash2, ChevronDown, ChevronUp, Package,
  Link2, FolderOpen, Server, RefreshCw, ArrowUpCircle, FileText,
  Terminal, Bot, Send, Wifi, WifiOff, Box, X, Search,
  Cpu, Network, Check, ChevronRight, ShieldCheck, Plus, Power,
  BarChart3, Circle, MessageSquare, BookOpen, Rocket, CheckCircle2, XCircle
} from 'lucide-react';
import { Link } from 'react-router-dom';
import StepBar from '../components/ui/StepBar';
import ErrorBoundary from '../components/ErrorBoundary';


const API_URL = '/api';

const SOURCE_LABEL = {
  panel: '面板部署',
  import_path: '目录接管',
  import_systemd: 'systemctl 接管',
  docker_import: 'Docker 容器',
};

export default function Dashboard() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [uninstallService, setUninstallService] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [platformIp, setPlatformIp] = useState('');

  const { servers } = useServers();

  const serverMap = useMemo(() => {
    const map = {};
    servers.forEach(s => { map[s.id] = s.name; });
    return map;
  }, [servers]);

  const serverHostMap = useMemo(() => {
    const map = {};
    servers.forEach(s => { map[s.id] = s.host; });
    return map;
  }, [servers]);

  const fetchServices = async () => {
    setFetchError('');
    try {
      const res = await axios.get(`${API_URL}/services`);
      setServices(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      // P0-2：失败也要解除 loading 并展示错误，不让页面卡在「加载中」
      const msg = err.response?.data?.detail || err.response?.data?.message || err.message || '服务列表加载失败';
      console.error('加载服务列表失败:', err);
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    axios.get(`${API_URL}/system/settings`).then(res => {
      const p = res.data.find(i => i.key === 'platform_ip');
      if (p && p.value) setPlatformIp(p.value);
    }).catch(() => {});

    fetchServices();
    const interval = setInterval(fetchServices, 15000);
    return () => clearInterval(interval);
  }, []);

  const handleAction = async (id, action) => {
    try {
      if (action === 'upgrade' && !window.confirm('确定要执行升级并重启服务吗？')) return;
      if (action === 'delete') {
        // 默认仅取消接管，不停止线上进程
        await axios.delete(`${API_URL}/services/${id}`, { params: { stop: false } });
      } else {
        await axios.post(`${API_URL}/services/${id}/${action}`);
      }
      fetchServices();
    } catch (err) {
      alert(`操作失败: ${err.response?.data?.detail || err.message}`);
    }
  };

  const total = services.length;
  const running = services.filter(s => s.status === 'running').length;
  const stopped = services.filter(s => s.status === 'stopped').length;
  const error = services.filter(s => s.status === 'error').length;

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><BarChart3 size={22} color="var(--sp-primary)" /> 服务看板</h2>
          <p style={{ marginBottom: '1.5rem' }}>实时监控系统服务状态与资源占用。可接管 Linux 上已部署的项目。</p>
        </div>
        <button
          className="btn btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '0.65rem 1.25rem' }}
          onClick={() => setShowImport(true)}
        >
          <Link2 size={18} /> 接管已有服务
        </button>
      </div>

      <div className="card-grid">
        <div className="sp-card stat-card">
          <span className="stat-title"><Package size={15} style={{ marginRight: '0.3rem', verticalAlign: '-2px' }} />总服务数</span>
          <span className="stat-value">{total}</span>
        </div>
        <div className="sp-card stat-card" style={{ borderLeft: '4px solid var(--sp-success)' }}>
          <span className="stat-title"><Circle size={12} color="var(--sp-success)" fill="var(--sp-success)" style={{ marginRight: '0.3rem', verticalAlign: '-1px' }} />运行中</span>
          <span className="stat-value" style={{ color: 'var(--sp-success)' }}>{running}</span>
        </div>
        <div className="sp-card stat-card" style={{ borderLeft: '4px solid var(--sp-warning)' }}>
          <span className="stat-title">⚪ 已停止</span>
          <span className="stat-value" style={{ color: 'var(--sp-warning)' }}>{stopped}</span>
        </div>
        <div className="sp-card stat-card" style={{ borderLeft: '4px solid var(--sp-error)' }}>
          <span className="stat-title"><Circle size={12} color="var(--sp-error)" fill="var(--sp-error)" style={{ marginRight: '0.3rem', verticalAlign: '-1px' }} />异常</span>
          <span className="stat-value" style={{ color: 'var(--sp-error)' }}>{error}</span>
        </div>
      </div>

      {fetchError && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--sp-error)', background: 'var(--sp-error-light)', border: '1px solid var(--sp-error)', borderRadius: 'var(--sp-radius-md)', padding: '8px 12px', marginBottom: 'var(--sp-space-md)', fontSize: 'var(--sp-fs-sm)' }}>
          <WifiOff size={16} />
          <span>服务状态加载失败：{fetchError}（将每 15 秒自动重试）</span>
        </div>
      )}

      <h3 style={{ marginTop: '2rem', marginBottom: '1rem' }}>📝 服务列表与状态概览</h3>
      {loading ? (
        <p>加载中...</p>
      ) : services.length === 0 ? (
        <div className="sp-card" style={{ padding: '3rem', textAlign: 'center' }}>
          <Package size={48} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
          <p style={{ marginBottom: '1.5rem' }}>暂无注册服务。可部署新项目，或接管服务器上已有项目。</p>
          <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => setShowImport(true)}>
              <Link2 size={16} /> 接管已有服务
            </button>
            <Link to="/deploy" className="btn btn-outline" style={{ textDecoration: 'none', padding: '0.75rem 1.5rem' }}>
              <Package size={15} style={{ marginRight: '0.4rem', verticalAlign: '-2px' }} />部署新服务
            </Link>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2rem' }}>
          {(() => {
            const filtered = services;

            const totalItems = filtered.length;
            const totalPages = Math.ceil(totalItems / pageSize) || 1;
            const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

            const groups = {};
            const LOCAL_KEY = '__local__';
            paginated.forEach(s => {
              const h = (s.host || '').trim();
              const isLocal = !h || h === '127.0.0.1' || h === 'localhost' || h === '::1';
              const key = isLocal ? LOCAL_KEY : h;
              if (!groups[key]) groups[key] = { isLocal, host: h, svcs: [] };
              groups[key].svcs.push(s);
            });
            return (
              <>
                {Object.entries(groups).map(([key, grp]) => (
                  <div key={key}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <Server size={15} style={{ color: grp.isLocal ? 'var(--sp-primary)' : 'var(--sp-success)' }} />
                      <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--sp-text-primary)' }}>{grp.isLocal ? '本机' : grp.host}</span>
                      {!grp.isLocal && <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)', fontFamily: 'monospace' }}>{grp.host}</span>}
                      <span style={{ fontSize: '0.7rem', color: 'var(--sp-text-muted)', background: 'var(--sp-border-strong)', padding: '0.1rem 0.5rem', borderRadius: 4 }}>{grp.svcs.length} 个服务</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {grp.svcs.map(s => <ServiceCard key={s.id} service={s} serverMap={serverMap} serverHostMap={serverHostMap} platformIp={platformIp} onAction={handleAction} onUninstall={() => setUninstallService(s)} />)}
                    </div>
                  </div>
                ))}
                {filtered.length === 0 && <p style={{ color: 'var(--sp-text-muted)', textAlign: 'center', padding: '2rem' }}>无匹配服务</p>}
                {totalItems > pageSize && (
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1rem', marginTop: '1rem', padding: '1rem 0' }}>
                    <button className="btn btn-outline" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)}>上一页</button>
                    <span style={{ fontSize: '0.9rem', color: 'var(--sp-text-muted)' }}>{currentPage} / {totalPages} (共 {totalItems} 个服务)</span>
                    <button className="btn btn-outline" disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)}>下一页</button>
                    <select 
                      value={pageSize} 
                      onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }} 
                      style={{ background: 'transparent', color: 'var(--sp-text-muted)', border: '1px solid var(--sp-border-base)', borderRadius: 4, padding: '0.2rem 0.5rem' }}
                    >
                      <option value={5}>5 条/页</option>
                      <option value={10}>10 条/页</option>
                      <option value={20}>20 条/页</option>
                      <option value={50}>50 条/页</option>
                    </select>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {services.length > 0 && (
        <div style={{ textAlign: 'center', marginTop: '1rem', display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-outline" onClick={() => setShowImport(true)}>
            <Link2 size={16} /> 继续接管其它服务
          </button>
          <Link to="/deploy" className="btn btn-outline" style={{ textDecoration: 'none' }}>
            <Package size={15} style={{ marginRight: '0.4rem', verticalAlign: '-2px' }} />部署新服务或升级
          </Link>
        </div>
      )}

      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onImported={() => {
            setShowImport(false);
            fetchServices();
          }}
          onRefreshed={fetchServices}
        />
      )}

      {uninstallService && (
        <AIUninstallModal
          service={uninstallService}
          onClose={() => setUninstallService(null)}
          onSuccess={() => {
            setUninstallService(null);
            fetchServices();
          }}
        />
      )}
    </div>
  );
}

function ServiceCard({ service, serverMap = {}, serverHostMap = {}, platformIp, onAction, onUninstall }) {
  const [statusData, setStatusData] = useState({ cpu: 0, memory: 0 });
  const [expanded, setExpanded] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);

  useEffect(() => {
    if (expanded && service.status === 'running') {
      const fetchStatus = async () => {
        try {
          const res = await axios.get(`${API_URL}/services/${service.id}/status`);
          setStatusData({ cpu: res.data.cpu || 0, memory: res.data.memory || 0, pid: res.data.pid });
        } catch (e) { /* ignore */ }
      };
      fetchStatus();
      const interval = setInterval(fetchStatus, 3000);
      return () => clearInterval(interval);
    }
  }, [expanded, service.status, service.id]);

  const statusMap = { running: '运行中', stopped: '已停止', error: '异常' };
  const statusZh = statusMap[service.status] || service.status;
  const statusColor = service.status === 'running' ? 'var(--sp-success)' : service.status === 'stopped' ? 'var(--sp-warning)' : 'var(--sp-error)';
  const sourceLabel = SOURCE_LABEL[service.source] || service.source || 'panel';
  const unitName = service.systemd_unit || service.name;


  const handleDelete = () => {
    const msg = service.source && service.source !== 'panel'
      ? `确定从面板取消接管「${service.name}」吗？\n默认不会停止线上进程，仅移除管理记录。`
      : `确定删除服务「${service.name}」吗？\n默认不会停止进程。`;
    if (window.confirm(msg)) {
      onAction(service.id, 'delete');
    }
  };

  const handleAutostart = async () => {
    if (service.install_mode === 'docker') {
      alert('Docker 容器无需配置 systemctl 开机自启');
      return;
    }
    if (!service.systemd_unit) {
      alert('该服务未绑定 systemctl 单元，无法配置开机自启');
      return;
    }
    try {
      const res = await axios.post(`${API_URL}/services/${service.id}/autostart`);
      alert(res.data.message || '操作完成');
    } catch (e) {
      alert(`配置失败: ${e.response?.data?.detail || e.message}`);
    }
  };

  return (
    <div className="accordion">
      <div className="accordion-header" onClick={() => setExpanded(!expanded)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: statusColor }} />
          <span>{service.name} <span style={{ color: 'var(--sp-text-muted)', fontSize: '0.85rem' }}>({service.language})</span></span>
          <span className="badge badge-default" style={{ fontSize: '0.75rem' }}>{service.current_version}</span>
          <span className="badge badge-default" style={{ fontSize: '0.7rem', opacity: 0.85 }}>{sourceLabel}</span>
          {service.ports && service.ports.length > 0 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.7rem', color: 'var(--sp-success)', background: 'rgba(34,197,94,0.1)', padding: '0.15rem 0.5rem', borderRadius: 4 }}>
              <Wifi size={10} /> {service.ports.join(', ')}
              {service.status === 'running' && service.ports.map(port => {
                const targetHost = service.host || platformIp || window.location.hostname;
                return (
                  <button key={port} title={`打开 http://${targetHost}:${port}`}
                    onClick={e => { e.stopPropagation(); window.open(`http://${targetHost}:${port}`, '_blank'); }}
                    style={{ background: 'rgba(13, 148, 136,0.2)', border: '1px solid rgba(13, 148, 136,0.3)', borderRadius: 4, color: 'var(--sp-primary)', cursor: 'pointer', padding: '0 4px', fontSize: '0.65rem', lineHeight: '1.4' }}>
                    ↗{port}
                  </button>
                );
              })}
            </span>
          )}
          {service.host && <span className="badge badge-primary" style={{ fontSize: '0.65rem' }}>{service.host}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span className={`badge badge-${service.status === 'running' ? 'success' : service.status === 'stopped' ? 'warning' : 'danger'}`}>
            {statusZh}
          </span>
          {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </div>
      </div>

      {expanded && (
        <div className="accordion-body animate-fade-in">
          <div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              <p><strong>部署路径:</strong> <code style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-text-primary)', padding: '2px 6px', borderRadius: 4 }}>{service.deploy_path}</code></p>
              <p><strong>启动命令:</strong> <code style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-text-primary)', padding: '2px 6px', borderRadius: 4 }}>{service.start_command}</code></p>
              {service.install_mode !== 'docker' && <p><strong>systemctl 单元:</strong> <code style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-text-primary)', padding: '2px 6px', borderRadius: 4 }}>{unitName}.service</code></p>}
              <p><strong>部署模式:</strong> <span className={`badge badge-${service.install_mode === 'docker' ? 'primary' : 'default'}`}>{service.install_mode === 'docker' ? 'Docker 容器' : '源码原生'}</span></p>
              <p><strong>当前版本:</strong> {service.current_version}</p>
              {service.ports && service.ports.length > 0 && (
                <p><strong>运行端口:</strong>{' '}
                  {service.ports.map(port => {
                    const targetHost = service.host || platformIp || window.location.hostname;
                    return (
                      <span key={port} className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', marginRight: '0.3rem' }}>
                        {port}
                        {service.status === 'running' && (
                          <button title={`打开 http://${targetHost}:${port}`}
                            onClick={() => window.open(`http://${targetHost}:${port}`, '_blank')}
                            style={{ background: 'rgba(13, 148, 136,0.25)', border: '1px solid rgba(13, 148, 136,0.4)', borderRadius: 3, color: 'var(--sp-primary)', cursor: 'pointer', padding: '0 4px', fontSize: '0.65rem', lineHeight: '1.4' }}>
                            ↗打开
                          </button>
                        )}
                      </span>
                    );
                  })}
                </p>
              )}
              {service.status === 'running' && <p><strong>PID:</strong> {statusData.pid}</p>}
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button onClick={() => onAction(service.id, 'start')} className="btn btn-outline" style={{ color: 'var(--sp-success)', borderColor: 'rgba(16, 185, 129, 0.3)' }}><Play size={16} /> 启动</button>
              <button onClick={() => onAction(service.id, 'stop')} className="btn btn-outline" style={{ color: 'var(--sp-warning)', borderColor: 'rgba(245, 158, 11, 0.3)' }}><Square size={16} /> 停止</button>
              <button onClick={() => onAction(service.id, 'restart')} className="btn btn-outline"><RotateCw size={16} /> 重启</button>
              <button onClick={handleAutostart} className="btn btn-outline" style={{ color: 'var(--sp-primary)', borderColor: 'rgba(13, 148, 136, 0.3)' }}><Power size={16} /> 自启动</button>
              <button onClick={() => onAction(service.id, 'upgrade')} className="btn btn-outline" style={{ color: 'var(--sp-success)', borderColor: 'rgba(16, 185, 129, 0.3)' }}><ArrowUpCircle size={16} /> 升级</button>
              <button onClick={() => setLogsOpen(true)} className="btn btn-outline" style={{ color: 'var(--sp-primary)', borderColor: 'rgba(13, 148, 136, 0.3)' }}><FileText size={16} /> 日志</button>
              <button onClick={handleDelete} className="btn btn-danger"><Trash2 size={16} /> 取消接管</button>
              <button onClick={onUninstall} className="btn btn-danger" style={{ backgroundColor: 'var(--sp-error)' }}><Trash2 size={16} /> 彻底卸载 (AI)</button>
              <Link to="/deploy" className="btn btn-outline" style={{ textDecoration: 'none' }}><Package size={16} /> 部署管理</Link>
              <Link to="/servers" className="btn btn-outline" style={{ textDecoration: 'none' }}><Server size={16} /> 服务器</Link>
            </div>
          </div>
        </div>
      )}

      {logsOpen && (
        <LogsModal service={service} onClose={() => setLogsOpen(false)} />
      )}
    </div>
  );
}

function LogsModal({ service, onClose }) {
  const [logs, setLogs] = useState({ action_logs: [], output_log: '' });
  const [loading, setLoading] = useState(true);
  
  // AI Chat State
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [aiStreaming, setAiStreaming] = useState(false);
  const [abortController, setAbortController] = useState(null);
  const [chatTab, setChatTab] = useState('chat'); // 'chat' or 'history'
  const [envMode, setEnvMode] = useState(service.install_mode || 'source');
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [activeSession?.messages?.length, aiStreaming]);

  useEffect(() => {
    fetchLogs();
    fetchSessions();
  }, [service.id]);

  const fetchLogs = async () => {
    try {
      const res = await axios.get(`${API_URL}/services/${service.id}/logs`);
      setLogs(res.data);
    } catch (e) {
      console.error('获取日志失败');
    } finally {
      setLoading(false);
    }
  };

  const fetchSessions = async () => {
    try {
      const res = await axios.get(`${API_URL}/ai/sessions/${service.id}`);
      setSessions(res.data);
      const active = res.data.find(s => s.status === 'active');
      if (active) {
        setActiveSession(active);
        setChatTab('chat');
      }
    } catch (e) {}
  };

  const startNewSession = async () => {
    try {
      const res = await axios.post(`${API_URL}/ai/sessions?service_id=${service.id}&env_mode=${envMode}`);
      await fetchSessions();
      setChatTab('chat');
      const newSessionId = res.data.session_id;
      if (newSessionId) {
        triggerAutoChat(newSessionId);
      }
    } catch (e) {
      alert('启动会话失败');
    }
  };

  const triggerAutoChat = async (sessionId) => {
    setAiStreaming(true);
    const controller = new AbortController();
    setAbortController(controller);

    try {
      const response = await fetch(`${API_URL}/ai/sessions/${sessionId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({ message: '' }),
        signal: controller.signal
      });

      if (!response.ok) {
        setAiStreaming(false);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = '';
      let assistantContent = '';
      let tempMessages = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop();

        for (const part of parts) {
          for (const line of part.split('\n')) {
            if (!line.startsWith('data: ')) continue;
            try {
              const data = JSON.parse(line.slice(6));
              if (data.error) {
                const isRetry = data.error.includes('重试');
                tempMessages.push({ role: 'system', content: isRetry ? `⚠️ ${data.error}` : `[错误] ${data.error}` });
                if (!isRetry) { setAiStreaming(false); fetchSessions(); return; }
              }
              if (data.done) { fetchSessions(); setAiStreaming(false); return; }
              if (data.content) {
                assistantContent += data.content;
                if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === 'assistant' && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
                  tempMessages[tempMessages.length - 1].content = assistantContent;
                } else {
                  tempMessages.push({ role: 'assistant', content: assistantContent });
                }
              }
              if (data.action) { tempMessages.push({ role: 'system', content: `执行动作: ${data.action}` }); assistantContent = ''; }
              if (data.action_result) { tempMessages.push({ role: 'tool', content: data.action_result }); assistantContent = ''; }
              setActiveSession(prev => prev ? { ...prev, messages: [...tempMessages] } : null);
            } catch (e) {}
          }
        }
      }
    } catch (e) {
    } finally {
      setAiStreaming(false);
      setAbortController(null);
      fetchSessions();
    }
  };

  const sendChatMessage = async (message) => {
    if (!activeSession || aiStreaming) return;
    
    const updatedMessages = [...(activeSession.messages || [])];
    if (message) {
      updatedMessages.push({ role: 'user', content: message });
    }
    setActiveSession(prev => prev ? { ...prev, messages: updatedMessages } : null);
    setChatInput('');
    setAiStreaming(true);

    const controller = new AbortController();
    setAbortController(controller);
    
    try {
      const response = await fetch(`${API_URL}/ai/sessions/${activeSession.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({ message }),
        signal: controller.signal
      });
      
      if (!response.ok) {
        const errText = await response.text();
        updatedMessages.push({ role: 'system', content: `[错误] HTTP ${response.status}: ${errText}` });
        setActiveSession(prev => prev ? { ...prev, messages: [...updatedMessages] } : null);
        return;
      }
      
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      
      let assistantContent = '';
      let tempMessages = [...updatedMessages];
      let buffer = '';
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        
        const parts = buffer.split('\n\n');
        buffer = parts.pop();
        
        for (const part of parts) {
          for (const line of part.split('\n')) {
            if (!line.startsWith('data: ')) continue;
            try {
              const data = JSON.parse(line.slice(6));
              if (data.error) {
                const isRetry = data.error.includes('重试');
                tempMessages.push({ role: 'system', content: isRetry ? `⚠️ ${data.error}` : `[错误] ${data.error}` });
                setActiveSession(prev => prev ? { ...prev, messages: [...tempMessages] } : null);
                if (!isRetry) return;
              }
              if (data.done) {
                fetchSessions();
                return;
              }
              if (data.content) {
                assistantContent += data.content;
                if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === 'assistant' && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
                  tempMessages[tempMessages.length - 1].content = assistantContent;
                } else {
                  tempMessages.push({ role: 'assistant', content: assistantContent });
                }
              }
              if (data.action) {
                tempMessages.push({ role: 'system', content: `执行动作: ${data.action}` });
                assistantContent = '';
              }
              if (data.action_result) {
                tempMessages.push({ role: 'tool', content: data.action_result });
                assistantContent = '';
              }
              setActiveSession(prev => prev ? { ...prev, messages: [...tempMessages] } : null);
            } catch (e) {}
          }
        }
      }
      if (buffer.startsWith('data: ')) {
        try {
          const data = JSON.parse(buffer.slice(6));
          if (data.content) {
            assistantContent += data.content;
            if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === 'assistant' && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
              tempMessages[tempMessages.length - 1].content = assistantContent;
            } else {
              tempMessages.push({ role: 'assistant', content: assistantContent });
            }
            setActiveSession(prev => prev ? { ...prev, messages: [...tempMessages] } : null);
          }
        } catch (e) {}
      }
    } catch (e) {
    } finally {
      setAiStreaming(false);
      setAbortController(null);
      fetchSessions();
    }
  };

  const resolveSession = async (status) => {
    if (!activeSession) return;
    try {
      await axios.post(`${API_URL}/ai/sessions/${activeSession.id}/resolve`, { status });
      alert(`已标记为 ${status === 'resolved' ? '已解决并沉淀至知识库' : '未解决'}`);
      fetchSessions();
      setActiveSession(null);
      setChatTab('history');
    } catch (e) {
      alert('操作失败');
    }
  };

  const stopAiTroubleshoot = () => {
    if (abortController) {
      abortController.abort();
      setAiStreaming(false);
      fetchSessions();
    }
  };

  const renderMessage = (msg, idx) => {
    if (msg.role === 'system' && idx === 0) return null; // Hide initial system prompt
    
    let isUser = msg.role === 'user';
    let isTool = msg.role === 'tool' || (msg.role === 'system' && msg.content.startsWith('🛠️'));

    return (
      <div key={idx} style={{ 
        display: 'flex', 
        flexDirection: isUser ? 'row-reverse' : 'row',
        alignItems: 'flex-start',
        gap: '1rem',
        marginBottom: '1rem'
      }}>
        <div style={{ 
          width: 32, height: 32, borderRadius: '50%', 
          background: isUser ? 'var(--sp-primary)' : isTool ? 'var(--sp-sidebar-bg)' : 'var(--sp-card-bg)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
        }}>
          {isUser ? <Terminal size={16}/> : isTool ? <Terminal size={16}/> : <Bot size={16}/>}
        </div>
        
        <div style={{ maxWidth: '85%' }}>
          <div style={{ 
            background: isUser ? 'var(--sp-primary)' : 'var(--sp-border-strong)',
            boxShadow: '0 4px 15px var(--sp-sidebar-bg)',
            backdropFilter: isUser ? 'none' : 'blur(10px)',
            border: isUser ? 'none' : '1px solid var(--sp-border-strong)',
            padding: '1rem 1.25rem',
            borderRadius: '16px',
            borderTopRightRadius: isUser ? '4px' : '16px',
            borderTopLeftRadius: isUser ? '16px' : '4px',
            lineHeight: 1.6,
            fontSize: '0.95rem',
            color: isUser ? 'var(--sp-text-on-dark)' : 'var(--sp-text-primary)',
            whiteSpace: 'pre-wrap', 
            wordBreak: 'break-word'
          }}>
            <pre style={{ margin: 0, fontFamily: 'inherit', whiteSpace: 'pre-wrap' }}>
              {msg.content || (msg.tool_calls ? '正在调用工具...' : '')}
            </pre>
          </div>
        </div>
      </div>
    );
  };

  const resolvedSessions = sessions.filter(s => s.status === 'resolved');

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" style={{ width: '1200px', maxWidth: '100%', height: '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div style={{ padding: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--sp-border-strong)' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            📜 {service.name} - 监控与 AI 排障平台
          </h3>
          <button className="btn btn-outline" style={{ padding: '0.2rem 0.5rem' }} onClick={onClose}><X size={16}/></button>
        </div>
        
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          {/* Left Panel: System Logs */}
          <div style={{ flex: 1, padding: '1.5rem', overflowY: 'auto', borderRight: '1px solid var(--sp-border-strong)' }}>
            {loading ? <p>加载中...</p> : (
              <>
                <h4 style={{ marginBottom: '0.5rem' }}>运行输出 (最近100行)</h4>
                <pre style={{ background: 'var(--sp-sidebar-bg)', padding: '1rem', borderRadius: 8, fontSize: '0.85rem', color: 'var(--sp-border-strong)', height: '400px', overflowY: 'auto', whiteSpace: 'pre-wrap', border: '1px solid var(--sp-border-strong)' }}>
                  {logs.output_log || '暂无输出'}
                </pre>
                
                <h4 style={{ marginTop: '1.5rem', marginBottom: '0.5rem' }}>操作记录</h4>
                <table className="custom-table" style={{ fontSize: '0.85rem' }}>
                  <thead><tr><th>时间</th><th>操作</th><th>原因</th></tr></thead>
                  <tbody>
                    {logs.action_logs.map(l => (
                      <tr key={l.id}>
                        <td>{bjTime(l.timestamp)}</td>
                        <td><span className={`badge badge-${l.action==='start'?'success':l.action==='stop'?'warning':l.action==='error'?'danger':'default'}`}>{l.action}</span></td>
                        <td>{l.reason || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>

          {/* Right Panel: AI Chat & Knowledge Base */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--sp-sidebar-bg)' }}>
            <div style={{ display: 'flex', borderBottom: '1px solid var(--sp-border-strong)' }}>
              <button 
                style={{ flex: 1, padding: '1rem', background: chatTab === 'chat' ? 'rgba(13, 148, 136, 0.2)' : 'transparent', border: 'none', color: 'white', cursor: 'pointer', borderBottom: chatTab === 'chat' ? '2px solid var(--sp-primary)' : '2px solid transparent' }}
                onClick={() => setChatTab('chat')}
              >
                <MessageSquare size={15} style={{ marginRight: '0.3rem', verticalAlign: '-2px' }} />当前排障会话
              </button>
              <button 
                style={{ flex: 1, padding: '1rem', background: chatTab === 'history' ? 'rgba(16, 185, 129, 0.2)' : 'transparent', border: 'none', color: 'white', cursor: 'pointer', borderBottom: chatTab === 'history' ? '2px solid var(--sp-success)' : '2px solid transparent' }}
                onClick={() => setChatTab('history')}
              >
                <BookOpen size={15} style={{ marginRight: '0.3rem', verticalAlign: '-2px' }} />历史经验库 ({resolvedSessions.length})
              </button>
            </div>

            {chatTab === 'chat' ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {!activeSession ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem', textAlign: 'center' }}>
                    <p style={{ color: 'var(--sp-text-muted)', marginBottom: '1.5rem' }}>没有正在进行的排障会话。</p>
                    <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span>当前环境预设:</span>
                      <select className="form-control" style={{ width: 'auto' }} value={envMode} onChange={e => setEnvMode(e.target.value)}>
                        <option value="source">源码直接部署 (systemctl)</option>
                        <option value="docker">Docker 容器环境 (docker-compose)</option>
                      </select>
                    </div>
                    <button className="btn btn-primary" onClick={startNewSession}>🚀 发起新一轮 AI 排障</button>
                  </div>
                ) : (
                  <>
                    <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column' }}>
                      {activeSession.messages?.map((msg, idx) => renderMessage(msg, idx))}
                      {aiStreaming && (
                        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--sp-card-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Bot size={16}/>
                          </div>
                          <div style={{ color: 'var(--sp-text-muted)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <RefreshCw size={14} className="animate-spin" />
                            AI 正在分析并执行操作...
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    <div style={{ padding: '1.5rem', background: 'var(--sp-border-base)' }}>
                      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
                        <button className="btn btn-outline" style={{ fontSize: '0.85rem', padding: '0.4rem 0.75rem', borderColor: 'var(--sp-success)', color: 'var(--sp-success)', display: 'flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => resolveSession('resolved')}><CheckCircle2 size={15} /> 问题已解决，沉淀至经验库</button>
                        <button className="btn btn-outline" style={{ fontSize: '0.85rem', padding: '0.4rem 0.75rem', borderColor: 'var(--sp-error)', color: 'var(--sp-error)', display: 'flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => resolveSession('unresolved')}><XCircle size={15} /> 放弃当前排障</button>
                      </div>
                      <div style={{ display: 'flex', gap: '0.75rem', background: 'var(--sp-border-strong)', border: '1px solid var(--sp-border-strong)', padding: '0.5rem', borderRadius: '24px', boxShadow: '0 8px 32px var(--sp-sidebar-bg)', backdropFilter: 'blur(10px)', alignItems: 'flex-end' }}>
                        <textarea 
                          className="form-control"
                          style={{ flex: 1, minHeight: '44px', maxHeight: '150px', resize: 'none', background: 'transparent', border: 'none', padding: '0.75rem 1rem', boxShadow: 'none' }}
                          placeholder="描述您的排障需求 (Shift+Enter 换行)..."
                          value={chatInput}
                          onChange={e => setChatInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              sendChatMessage(chatInput);
                            }
                          }}
                          disabled={aiStreaming}
                        />
                        <div style={{ padding: '0.25rem' }}>
                          {aiStreaming ? (
                            <button className="btn btn-danger" style={{ height: '44px', width: '44px', borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={stopAiTroubleshoot}>
                              <Square size={16} fill="currentColor" />
                            </button>
                          ) : (
                            <button className="btn btn-primary" style={{ height: '44px', width: '44px', borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: chatInput.trim() ? 'var(--sp-primary)' : 'var(--sp-card-bg)' }} onClick={() => sendChatMessage(chatInput)} disabled={!chatInput.trim()}>
                              <Send size={18} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem' }}>
                <p style={{ color: 'var(--sp-text-muted)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                  以下是该项目成功解决并归档的排障记录。AI 在新排障时会自动参考这些经验。
                </p>
                {resolvedSessions.length === 0 ? <p style={{ textAlign: 'center', opacity: 0.5, marginTop: '2rem' }}>暂无历史经验。</p> : null}
                {resolvedSessions.map(s => (
                  <div key={s.id} style={{ background: 'var(--sp-border-strong)', padding: '1rem', borderRadius: '8px', marginBottom: '1rem', borderLeft: '4px solid var(--sp-success)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--sp-text-muted)', marginBottom: '0.5rem' }}>
                      记录于: {bjTime(s.created_at)}
                    </div>
                    <div style={{ fontSize: '0.9rem', lineHeight: '1.5' }}>
                      {s.summary || '未生成摘要'}
                    </div>
                    <details style={{ marginTop: '0.5rem', fontSize: '0.8rem' }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--sp-primary)' }}>查看完整对话上下文</summary>
                      <div style={{ marginTop: '0.5rem', background: 'var(--sp-sidebar-bg)', padding: '0.5rem', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto' }}>
                        {s.messages?.filter(m => m.role !== 'system').map((m, i) => (
                          <div key={i} style={{ marginBottom: '0.5rem' }}>
                            <strong style={{ color: m.role === 'user' ? 'var(--sp-primary)' : 'var(--sp-success)' }}>{m.role}: </strong>
                            <span>{m.content || '调用了系统工具'}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AIUninstallModal({ service, onClose, onSuccess }) {
  const [step, setStep] = useState('analyze');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [stopCommands, setStopCommands] = useState('');
  const [deleteCommands, setDeleteCommands] = useState('');
  const [executing, setExecuting] = useState(false);
  const [terminalOutput, setTerminalOutput] = useState('');
  const terminalRef = useRef(null);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalOutput]);

  const handleAnalyze = async () => {
    setAnalyzing(true);
    try {
      const res = await axios.post(`${API_URL}/deploy/ai-uninstall-analyze/${service.id}`);
      setAnalysisResult(res.data);
      setStopCommands(res.data.stop_commands || '');
      setDeleteCommands(res.data.delete_commands || '');
      setStep('confirm');
    } catch (err) {
      alert(`AI 分析失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleExecute = () => {
    if (!window.confirm(`⚠️ 即将由 AI 全权执行卸载「${service.name}」，该操作不可逆！是否继续？`)) return;

    setStep('terminal');
    setExecuting(true);
    setTerminalOutput('🗑️ 正在建立 AI 运维连接，准备执行卸载...\n');

    const formData = new FormData();
    formData.append('stop_commands', stopCommands);
    formData.append('delete_commands', deleteCommands);

    fetch(`${API_URL}/deploy/ai-uninstall-execute/${service.id}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` },
      body: formData,
    }).then(async (response) => {
      if (!response.ok) {
        const errText = await response.text();
        setTerminalOutput(prev => prev + `\n❌ [错误] HTTP ${response.status}: ${errText}`);
        setExecuting(false);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop();

        for (const part of parts) {
          for (const line of part.split('\n')) {
            if (!line.startsWith('data: ')) continue;
            const dataStr = line.slice(6);
            if (dataStr === '[DONE]') {
              setTerminalOutput(prev => prev + '\n\n✅ 卸载流程已完成！');
              setExecuting(false);
              setTimeout(() => onSuccess(), 1500);
              return;
            }
            try {
              const data = JSON.parse(dataStr);
              if (data.error) {
                setTerminalOutput(prev => prev + `\n❌ [错误] ${data.error}`);
              } else if (data.content) {
                setTerminalOutput(prev => prev + data.content);
              } else if (data.action) {
                setTerminalOutput(prev => prev + `\n⚡ ${data.action}\n`);
              } else if (data.action_result) {
                setTerminalOutput(prev => prev + `\n${data.action_result}\n`);
              }
            } catch (e) {}
          }
        }
      }
      if (buffer.startsWith('data: ')) {
        const dataStr = buffer.slice(6);
        if (dataStr === '[DONE]') {
          setTerminalOutput(prev => prev + '\n\n✅ 卸载流程已完成！');
          setExecuting(false);
          setTimeout(() => onSuccess(), 1500);
          return;
        }
        try {
          const data = JSON.parse(dataStr);
          if (data.content) setTerminalOutput(prev => prev + data.content);
        } catch (e) {}
      }
      setExecuting(false);
    }).catch((err) => {
      setTerminalOutput(prev => prev + `\n\n❌ 连接异常: ${err.message}`);
      setExecuting(false);
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" style={{ width: '700px', maxWidth: '100%', maxHeight: '90vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
        <div style={{ padding: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--sp-border-strong)' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--sp-error)' }}>
            🗑️ AI 全自动辅助卸载 - {service.name}
          </h3>
          <button className="btn btn-outline" style={{ padding: '0.2rem 0.5rem' }} onClick={onClose}><X size={16}/></button>
        </div>

        <div style={{ padding: '1.5rem' }}>
          {step === 'analyze' && (
            <div>
              <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '1rem', marginBottom: '1.5rem' }}>
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--sp-error)' }}>
                  ⚠️ 此操作将彻底卸载服务并删除部署文件，<strong>不可逆</strong>！AI 将先分析卸载方案供您确认。
                </p>
              </div>
              <div style={{ marginBottom: '1.5rem' }}>
                <p><strong>服务名称:</strong> {service.name}</p>
                <p><strong>部署路径:</strong> <code style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-text-primary)', padding: '2px 6px', borderRadius: 4 }}>{service.deploy_path}</code></p>
                <p><strong>启动命令:</strong> <code style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-text-primary)', padding: '2px 6px', borderRadius: 4 }}>{service.start_command}</code></p>
                <p><strong>部署模式:</strong> <span className={`badge badge-${service.install_mode === 'docker' ? 'primary' : 'default'}`}>{service.install_mode === 'docker' ? 'Docker 容器' : '源码原生'}</span></p>
              </div>
              <button className="btn" style={{ width: '100%', padding: '0.75rem', background: 'var(--sp-error)', color: 'white', border: 'none' }} onClick={handleAnalyze} disabled={analyzing}>
                {analyzing ? 'AI 正在分析卸载方案...' : '让 AI 分析卸载方案'}
              </button>
            </div>
          )}

          {step === 'confirm' && analysisResult && (
            <div>
              <div style={{ background: 'rgba(13, 148, 136,0.08)', borderRadius: 8, padding: '1rem', marginBottom: '1.5rem', borderLeft: '4px solid var(--sp-primary)' }}>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--sp-text-muted)', marginBottom: '0.5rem' }}>AI 推理过程:</p>
                <p style={{ margin: 0, fontSize: '0.9rem' }}>{analysisResult.reasoning}</p>
              </div>

              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="form-label" style={{ color: 'var(--sp-warning)' }}>停止进程命令 (可编辑)</label>
                <textarea
                  className="form-control"
                  value={stopCommands}
                  onChange={e => setStopCommands(e.target.value)}
                  rows={3}
                  style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}
                />
              </div>

              <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                <label className="form-label" style={{ color: 'var(--sp-error)' }}>删除文件命令 (可编辑)</label>
                <textarea
                  className="form-control"
                  value={deleteCommands}
                  onChange={e => setDeleteCommands(e.target.value)}
                  rows={3}
                  style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <button className="btn btn-outline" style={{ flex: 1, padding: '0.75rem' }} onClick={() => setStep('analyze')}>返回重新分析</button>
                <button className="btn" style={{ flex: 1.5, padding: '0.75rem', background: 'var(--sp-error)', color: 'white', border: 'none' }} onClick={handleExecute}>
                  确认并由 AI 执行卸载
                </button>
              </div>
            </div>
          )}

          {step === 'terminal' && (
            <div>
              <p style={{ color: 'var(--sp-text-muted)', marginBottom: '1rem', fontSize: '0.9rem' }}>
                AI 运维助手正在执行卸载操作，请勿关闭此窗口。
              </p>
              <div
                ref={terminalRef}
                style={{
                  background: 'var(--sp-text-primary)',
                  color: 'var(--sp-border-strong)',
                  padding: '1rem',
                  borderRadius: 8,
                  fontFamily: 'monospace',
                  whiteSpace: 'pre-wrap',
                  height: '400px',
                  overflowY: 'auto',
                  border: '1px solid var(--sp-border-strong)',
                  fontSize: '0.85rem',
                }}
              >
                {terminalOutput || '等待 AI 响应...'}
              </div>
              <div style={{ marginTop: '1.5rem', display: 'flex', gap: '1rem' }}>
                <button className="btn btn-primary" onClick={onSuccess} disabled={executing}>
                  {executing ? '卸载进行中...' : '✅ 卸载完成，关闭窗口'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ImportModal({ onClose, onImported, onRefreshed }) {
  const [tab, setTab] = useState('scan'); // scan | path | systemd
  const [servers, setServers] = useState([]);
  const [selectedServerId, setSelectedServerId] = useState(null);

  useEffect(() => {
    axios.get(`${API_URL}/servers`).then(r => {
      setServers(r.data || []);
    }).catch(() => {});
  }, []);

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'var(--sp-sidebar-bg)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: '1.5rem',
      }}
      onClick={onClose}
    >
      <div
        className="sp-card"
        style={{ width: 'min(920px, 100%)', maxHeight: '90vh', overflow: 'auto', padding: '1.5rem 1.75rem' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link2 size={22} color="var(--sp-primary)" /> 接管已有服务
          </h3>
          <button className="btn btn-outline" style={{ padding: '0.35rem 0.6rem' }} onClick={onClose}><X size={18} /></button>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              className={`btn ${tab === 'scan' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setTab('scan')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Search size={16} /> 扫描接管
            </button>
            <button
              className={`btn ${tab === 'path' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setTab('path')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <FolderOpen size={16} /> 从部署目录
            </button>
            <button
              className={`btn ${tab === 'systemd' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setTab('systemd')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Server size={16} /> 从 systemctl 单元
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: 'auto' }}>
            <Server size={14} style={{ color: 'var(--sp-text-muted)', flexShrink: 0 }} />
            <select
              value={selectedServerId || ''}
              onChange={e => setSelectedServerId(e.target.value ? Number(e.target.value) : null)}
              style={{
                background: 'var(--sp-input-bg)', border: '1px solid var(--sp-border-base)',
                borderRadius: 6, color: 'var(--sp-text-primary)', padding: '0.4rem 0.6rem', fontSize: '0.8rem',
              }}
            >
              <option value="" style={{ background: 'var(--sp-card-bg)', color: 'var(--sp-text-primary)' }}>本机</option>
              {servers.map(s => (
                <option key={s.id} value={s.id} style={{ background: 'var(--sp-card-bg)', color: 'var(--sp-text-primary)' }}>
                  {s.name} ({s.host})
                </option>
              ))}
            </select>
          </div>
        </div>

        <ErrorBoundary
          fallback={({ error, onReset }) => (
            <div style={{ padding: '2rem 1.5rem', textAlign: 'center' }}>
              <p style={{ fontWeight: 600, marginBottom: '0.75rem', color: 'var(--sp-error)' }}>接管面板加载失败</p>
              <p style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', marginBottom: '1.25rem', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                {error?.message || '发生未知错误'}
              </p>
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
                <button className="btn btn-outline" onClick={onReset}>重试</button>
                <button className="btn btn-primary" onClick={() => setTab('path')}>返回目录接管</button>
              </div>
            </div>
          )}
        >
          {tab === 'scan' && (
            <ScanTakeover serverId={selectedServerId} onImported={onImported} onRefreshed={onRefreshed} />
          )}
          {tab === 'path' && <ImportByPath onImported={onImported} serverId={selectedServerId} />}
          {tab === 'systemd' && <ImportBySystemd onImported={onImported} serverId={selectedServerId} />}
        </ErrorBoundary>
      </div>
    </div>
  );
}

function ImportByPath({ onImported, serverId }) {
  const [projects, setProjects] = useState([]);
  const [roots, setRoots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [customRoot, setCustomRoot] = useState('');
  const [manualPath, setManualPath] = useState('');
  const [form, setForm] = useState({
    name: '',
    deploy_path: '',
    start_command: '',
    language: '',
    systemd_unit: '',
    create_unit_if_missing: true,
    start_now: false,
  });
  const [probing, setProbing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [probeInfo, setProbeInfo] = useState(null);

  const loadProjects = async (root) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/services/discover/paths`, {
        params: { ...(root ? { root } : {}), ...(serverId ? { server_id: serverId } : {}) },
      });
      setProjects(res.data.projects || []);
      setRoots(res.data.roots || []);
    } catch (err) {
      alert(`扫描目录失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, [serverId]);

  const applyProbe = (data, path) => {
    setProbeInfo(data);
    setForm(f => ({
      ...f,
      name: data.suggested_name || f.name || '',
      deploy_path: path || data.path,
      language: data.language || '',
      start_command: data.start_command || '',
      systemd_unit: data.has_systemd_unit ? (data.suggested_name || '') : (f.systemd_unit || data.suggested_name || ''),
      create_unit_if_missing: !data.has_systemd_unit,
    }));
  };

  const selectProject = async (p) => {
    setProbing(true);
    try {
      const res = await axios.get(`${API_URL}/services/probe`, { params: { path: p.path, ...(serverId ? { server_id: serverId } : {}) } });
      applyProbe(res.data, p.path);
    } catch (err) {
      // 降级用列表数据
      setForm(f => ({
        ...f,
        name: p.name,
        deploy_path: p.path,
        language: p.language,
        start_command: p.start_command,
        systemd_unit: p.name,
        create_unit_if_missing: !p.has_systemd,
      }));
      setProbeInfo(null);
    } finally {
      setProbing(false);
    }
  };

  const probeManual = async () => {
    if (!manualPath.trim()) {
      alert('请输入绝对路径，例如 /opt/services/my-api');
      return;
    }
    setProbing(true);
    try {
      const res = await axios.get(`${API_URL}/services/probe`, { params: { path: manualPath.trim(), ...(serverId ? { server_id: serverId } : {}) } });
      applyProbe(res.data, manualPath.trim());
    } catch (err) {
      alert(`探测失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setProbing(false);
    }
  };

  const handleSubmit = async () => {
    if (!form.name.trim() || !form.deploy_path.trim()) {
      alert('请填写服务名与部署路径');
      return;
    }
    setSubmitting(true);
    try {
      await axios.post(`${API_URL}/services/import/path`, {
        name: form.name.trim(),
        deploy_path: form.deploy_path.trim(),
        start_command: form.start_command.trim() || null,
        language: form.language || null,
        systemd_unit: form.systemd_unit.trim() || null,
        create_unit_if_missing: form.create_unit_if_missing,
        start_now: form.start_now,
        version: 'imported',
        ...(serverId ? { server_id: serverId } : {}),
      });
      alert('接管成功！可在看板中启停该服务。');
      onImported();
    } catch (err) {
      alert(`接管失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <p style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>
        指定服务器上已部署项目的目录。系统会检测语言与启动命令；若已有同名 systemd 单元将直接绑定，不会改写 unit 文件。
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <strong>可扫描项目</strong>
            <button className="btn btn-outline" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => loadProjects()}>
              <RefreshCw size={14} /> 刷新
            </button>
          </div>
          <p style={{ fontSize: '0.75rem', marginBottom: '0.5rem' }}>
            扫描根: {(roots || []).join(' , ') || '（配置中的 deploy_root / workspace）'}
          </p>
          <div style={{ display: 'flex', gap: 8, marginBottom: '0.75rem' }}>
            <input
              className="form-control"
              placeholder="自定义扫描根路径"
              value={customRoot}
              onChange={e => setCustomRoot(e.target.value)}
            />
            <button className="btn btn-outline" onClick={() => loadProjects(customRoot.trim() || undefined)}>扫描</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: '0.75rem' }}>
            <input
              className="form-control"
              placeholder="或直接输入绝对路径 /opt/..."
              value={manualPath}
              onChange={e => setManualPath(e.target.value)}
            />
            <button className="btn btn-outline" onClick={probeManual} disabled={probing}>
              <Search size={14} /> 探测
            </button>
          </div>

          <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {loading ? (
              <p style={{ fontSize: '0.875rem' }}>扫描中...</p>
            ) : projects.length === 0 ? (
              <p style={{ fontSize: '0.875rem', color: 'var(--sp-text-muted)' }}>未发现项目，请用上方手动路径探测。</p>
            ) : (
              projects.map(p => (
                <button
                  key={p.path}
                  type="button"
                  onClick={() => selectProject(p)}
                  style={{
                    textAlign: 'left',
                    padding: '0.65rem 0.75rem',
                    borderRadius: 8,
                    border: form.deploy_path === p.path ? '1px solid rgba(13, 148, 136,0.5)' : '1px solid transparent',
                    background: form.deploy_path === p.path ? 'rgba(13, 148, 136,0.15)' : 'var(--sp-sidebar-bg)',
                    color: 'var(--sp-text-primary)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{p.name}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--sp-text-muted)', wordBreak: 'break-all' }}>{p.path}</div>
                  <div style={{ marginTop: 4, display: 'flex', gap: 6 }}>
                    <span className="badge badge-default" style={{ fontSize: '0.65rem' }}>{p.language}</span>
                    {p.has_systemd && <span className="badge badge-success" style={{ fontSize: '0.65rem' }}>有 unit</span>}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div>
          <strong style={{ display: 'block', marginBottom: '0.75rem' }}>接管参数 {probing && <span style={{ color: 'var(--sp-text-muted)', fontWeight: 400 }}>探测中...</span>}</strong>
          <div className="form-group" style={{ marginBottom: '0.75rem' }}>
            <label className="form-label">服务名称</label>
            <input className="form-control" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="my-api" />
          </div>
          <div className="form-group" style={{ marginBottom: '0.75rem' }}>
            <label className="form-label">部署路径</label>
            <input className="form-control" value={form.deploy_path} onChange={e => setForm({ ...form, deploy_path: e.target.value })} placeholder="/opt/services/my-api" />
          </div>
          <div className="form-group" style={{ marginBottom: '0.75rem' }}>
            <label className="form-label">语言</label>
            <input className="form-control" value={form.language} onChange={e => setForm({ ...form, language: e.target.value })} placeholder="自动检测" />
          </div>
          <div className="form-group" style={{ marginBottom: '0.75rem' }}>
            <label className="form-label">启动命令</label>
            <input className="form-control" value={form.start_command} onChange={e => setForm({ ...form, start_command: e.target.value })} placeholder="python main.py / npm start ..." />
          </div>
          <div className="form-group" style={{ marginBottom: '0.75rem' }}>
            <label className="form-label">systemctl 单元名（不含 .service）</label>
            <input className="form-control" value={form.systemd_unit} onChange={e => setForm({ ...form, systemd_unit: e.target.value })} placeholder="默认与服务名相同" />
          </div>
          {probeInfo && (
            <p style={{ fontSize: '0.8rem', marginBottom: '0.75rem', color: 'var(--sp-text-muted)' }}>
              {probeInfo.command_reason}
              {probeInfo.has_systemd_unit ? ' · 已检测到现有 unit，将绑定不改写' : ' · 无现有 unit，可首次启动时创建'}
            </p>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: '0.875rem', color: 'var(--sp-text-muted)' }}>
            <input
              type="checkbox"
              checked={form.create_unit_if_missing}
              onChange={e => setForm({ ...form, create_unit_if_missing: e.target.checked })}
            />
            若无 systemctl 单元则允许面板创建
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '1rem', fontSize: '0.875rem', color: 'var(--sp-text-muted)' }}>
            <input
              type="checkbox"
              checked={form.start_now}
              onChange={e => setForm({ ...form, start_now: e.target.checked })}
            />
            接管后立即启动
          </label>
          <button className="btn btn-primary" style={{ width: '100%', padding: '0.75rem' }} onClick={handleSubmit} disabled={submitting}>
            {submitting ? '提交中...' : '确认接管'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ImportBySystemd({ onImported, serverId }) {
  const [units, setUnits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [manualUnit, setManualUnit] = useState('');
  const [selected, setSelected] = useState(null);
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUnits = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/services/discover/systemd`, {
        params: serverId ? { server_id: serverId } : {},
      });
      setUnits(res.data.units || []);
    } catch (err) {
      alert(`列出 systemctl 单元失败: ${err.response?.data?.detail || err.message}（Windows 开发环境会为空，请在 Linux 服务器上使用）`);
      setUnits([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUnits();
  }, [serverId]);

  const selectUnit = async (u) => {
    setSelected(u);
    setName(u.unit_name);
  };

  const probeManual = async () => {
    if (!manualUnit.trim()) return;
    try {
      const res = await axios.get(`${API_URL}/services/probe-systemd`, {
        params: { unit_name: manualUnit.trim(), ...(serverId ? { server_id: serverId } : {}) },
      });
      setSelected(res.data);
      setName(res.data.unit_name);
    } catch (err) {
      alert(`解析失败: ${err.response?.data?.detail || err.message}`);
    }
  };

  const handleSubmit = async () => {
    if (!selected?.unit_name && !manualUnit.trim()) {
      alert('请选择或输入 systemctl 单元名');
      return;
    }
    setSubmitting(true);
    try {
      await axios.post(`${API_URL}/services/import/systemd`, {
        unit_name: selected?.unit_name || manualUnit.trim(),
        name: name.trim() || undefined,
        deploy_path: selected?.deploy_path || undefined,
        start_command: selected?.start_command || undefined,
        language: selected?.language || undefined,
        version: 'imported',
        ...(serverId ? { server_id: serverId } : {}),
      });
      alert('systemctl 服务接管成功！');
      onImported();
    } catch (err) {
      alert(`接管失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = units.filter(u => {
    const q = search.toLowerCase();
    if (!q) return true;
    return (
      u.unit_name.toLowerCase().includes(q) ||
      (u.description || '').toLowerCase().includes(q) ||
      (u.deploy_path || '').toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <p style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>
        选择本机已有的 systemctl 服务进行接管。面板将使用该 unit 做启停，<strong>不会修改</strong> unit 文件内容。
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: '0.75rem' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--sp-text-muted)' }} />
          <input className="form-control" style={{ paddingLeft: '2.25rem' }} placeholder="搜索单元名 / 描述 / 路径" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <button className="btn btn-outline" onClick={loadUnits}><RefreshCw size={14} /></button>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: '1rem' }}>
        <input className="form-control" placeholder="手动输入 systemctl 单元名，如 nginx 或 my-app.service" value={manualUnit} onChange={e => setManualUnit(e.target.value)} />
        <button className="btn btn-outline" onClick={probeManual}>解析</button>
      </div>

      <div style={{ maxHeight: 240, overflowY: 'auto', marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {loading ? (
          <p>加载 systemctl 单元列表中...</p>
        ) : filtered.length === 0 ? (
          <p style={{ color: 'var(--sp-text-muted)', fontSize: '0.875rem' }}>未列出单元。可手动输入单元名解析，或确认面板以 root 运行于 Linux。</p>
        ) : (
          filtered.map(u => (
            <button
              key={u.unit_name}
              type="button"
              onClick={() => selectUnit(u)}
              style={{
                textAlign: 'left',
                padding: '0.65rem 0.75rem',
                borderRadius: 8,
                border: selected?.unit_name === u.unit_name ? '1px solid rgba(13, 148, 136,0.5)' : '1px solid transparent',
                background: selected?.unit_name === u.unit_name ? 'rgba(13, 148, 136,0.15)' : 'var(--sp-sidebar-bg)',
                color: 'var(--sp-text-primary)',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong>{u.unit_name}.service</strong>
                <span className={`badge badge-${u.status === 'running' ? 'success' : 'warning'}`} style={{ fontSize: '0.65rem' }}>
                  {u.status === 'running' ? '运行中' : u.status || u.unit_file_state}
                </span>
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--sp-text-muted)' }}>{u.description}</div>
              {u.deploy_path && <div style={{ fontSize: '0.75rem', wordBreak: 'break-all' }}>目录: {u.deploy_path}</div>}
            </button>
          ))
        )}
      </div>

      {selected && (
        <div style={{ padding: '1rem', background: 'rgba(13, 148, 136,0.08)', borderRadius: 8, marginBottom: '1rem', fontSize: '0.875rem' }}>
          <p><strong>单元:</strong> {selected.unit_name}.service</p>
          <p><strong>工作目录:</strong> {selected.deploy_path || '（未设置 WorkingDirectory）'}</p>
          <p><strong>ExecStart:</strong> {selected.start_command || '—'}</p>
          <p><strong>状态:</strong> {selected.status} {selected.pid ? `(PID ${selected.pid})` : ''}</p>
        </div>
      )}

      <div className="form-group" style={{ marginBottom: '1rem' }}>
        <label className="form-label">面板显示名称</label>
        <input className="form-control" value={name} onChange={e => setName(e.target.value)} placeholder="默认与单元名相同" />
      </div>

      <button className="btn btn-primary" style={{ width: '100%', padding: '0.75rem' }} onClick={handleSubmit} disabled={submitting}>
        {submitting ? '提交中...' : '确认接管该 systemctl 服务'}
      </button>
    </div>
  );
}


function ImportByDocker({ onImported, serverId }) {
  const [containers, setContainers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadContainers = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/services/discover/docker`, {
        params: serverId ? { server_id: serverId } : {},
      });
      setContainers(res.data || []);
    } catch (err) {
      alert(`扫描 Docker 失败: ${err.response?.data?.detail || err.message}`);
      setContainers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContainers();
  }, [serverId]);

  const handleSelect = (c) => {
    setSelected(c);
    if (!name) {
      setName(c.name.replace(/^\//, ''));
    }
  };

  const parsePorts = (portsStr) => {
    if (!portsStr) return [];
    const ports = new Set();
    const matches = portsStr.matchAll(/:(\d+)->/g);
    for (const match of matches) {
      ports.add(parseInt(match[1], 10));
    }
    return Array.from(ports);
  };

  const handleImport = async () => {
    if (!selected) return alert('请选择一个容器');
    if (!name.trim()) return alert('请为该服务命名');
    setSubmitting(true);
    try {
      await axios.post(`${API_URL}/services/import/docker`, {
        container_id: selected.id,
        name: name.trim(),
        ...(serverId ? { server_id: serverId } : {}),
      });
      alert('Docker 容器接管成功！');
      onImported();
    } catch (err) {
      alert(`接管失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = containers.filter(c => 
    c.name.toLowerCase().includes(search.toLowerCase()) || 
    c.image.toLowerCase().includes(search.toLowerCase())
  );

  const handleImportAll = async () => {
    const targetList = filtered.length > 0 ? filtered : containers;
    if (targetList.length === 0) return alert('当前没有可接管的容器');
    if (!window.confirm(`确定要一键接管列表中的 ${targetList.length} 个容器吗？（遇到已存在的同名服务将自动跳过）`)) return;
    
    setSubmitting(true);
    let successCount = 0;
    let failCount = 0;
    for (const c of targetList) {
      try {
        await axios.post(`${API_URL}/services/import/docker`, {
          container_id: c.id,
          name: c.name.replace(/^\//, ''),
          ...(serverId ? { server_id: serverId } : {}),
        });
        successCount++;
      } catch (err) {
        console.error(`Failed to import ${c.name}:`, err);
        failCount++;
      }
    }
    setSubmitting(false);
    alert(`批量接管完成！成功: ${successCount} 个，失败或跳过: ${failCount} 个。`);
    onImported();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', height: '50vh', minHeight: 400 }}>
      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
        <input 
          className="form-control" 
          placeholder="搜索容器名称或镜像..." 
          value={search} 
          onChange={e => setSearch(e.target.value)} 
          style={{ flex: 1 }} 
        />
        <button className="btn btn-outline" onClick={loadContainers} disabled={loading || submitting}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
        </button>
        <button className="btn btn-primary" onClick={handleImportAll} disabled={loading || submitting || containers.length === 0}>
          {submitting ? '处理中...' : '一键接管全部'}
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', background: 'var(--sp-sidebar-bg)', borderRadius: 8, padding: '0.5rem' }}>
        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)' }}>扫描中...</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)' }}>
            未发现容器<br />
            <span style={{ fontSize: '0.8rem' }}>若需接管 Docker 容器，请先在目标机安装并启动 Docker</span>
          </div>
        ) : (
          filtered.map(c => (
            <div 
              key={c.id} 
              onClick={() => handleSelect(c)}
              style={{
                padding: '0.75rem', 
                borderBottom: '1px solid var(--sp-border-strong)',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                cursor: 'pointer',
                background: selected?.id === c.id ? 'rgba(13, 148, 136, 0.2)' : 'transparent',
                borderRadius: 4
              }}
            >
              <div>
                <div style={{ fontWeight: 'bold' }}>{c.name.replace(/^\//, '')}</div>
                <div style={{ fontSize: '0.85em', color: 'var(--sp-text-muted)' }}>{c.image}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <span className={`status-badge status-${c.state === 'running' ? 'running' : 'stopped'}`}>
                  {c.status}
                </span>
                <code style={{ fontSize: '0.8em', background: 'var(--sp-sidebar-bg)', padding: '2px 4px', borderRadius: 4 }}>
                  {c.id.substring(0, 12)}
                </code>
              </div>
            </div>
          ))
        )}
      </div>

      {selected && (
        <div style={{ padding: '1rem', background: 'rgba(13, 148, 136, 0.1)', borderRadius: 8, border: '1px solid rgba(13, 148, 136, 0.3)' }}>
          <div style={{ marginBottom: '0.5rem', fontWeight: 'bold' }}>接管配置</div>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <div style={{ flex: 1 }}>
              <input 
                className="form-control" 
                placeholder="服务显示名称" 
                value={name} 
                onChange={e => setName(e.target.value)} 
              />
            </div>
            <button className="btn btn-primary" onClick={handleImport} disabled={submitting}>
              {submitting ? '接管中...' : '确认接管'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}


/**
 * T03 扫描接管：3 步流程（选择托管主机 → 选择扫描类型 → 展示发现服务并勾选接管）。
 * 复用 T01 的 StepBar；底层调用 POST /api/services/scan-host（只读扫描，不抛 500）。
 */
function ScanTakeover({ serverId: initialServerId, onImported, onRefreshed }) {
  const [step, setStep] = useState(0);
  const [servers, setServers] = useState([]);
  const [hostKind, setHostKind] = useState(initialServerId ? 'server' : 'manual'); // 'server' | 'manual'
  const [serverId, setServerId] = useState(initialServerId ? String(initialServerId) : '');
  const [conn, setConn] = useState({ host: '', ssh_port: 22, username: 'root', auth_type: 'password', password: '', private_key: '' });
  const [scanTypes, setScanTypes] = useState(['systemd', 'process', 'ports', 'dirs']);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState({}); // key -> item
  const [enableAutostart, setEnableAutostart] = useState(false);
  const [takingOver, setTakingOver] = useState(false);
  const [doneMsg, setDoneMsg] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [manualForm, setManualForm] = useState({ name: '', command: '', port: '', deploy_path: '' });
  const [manualSubmitting, setManualSubmitting] = useState(false);

  useEffect(() => {
    axios.get(`${API_URL}/servers`).then(r => setServers(r.data || [])).catch(() => {});
  }, []);

  const STEPS = ['选择托管主机', '选择扫描类型', '发现服务并接管'];

  const toggleType = (t) => {
    setScanTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  };

  const handleScan = async () => {
    if (hostKind === 'server' && !serverId) {
      setError('请选择一台托管主机，或在「手动输入」中填写主机信息');
      return;
    }
    if (hostKind === 'manual' && !conn.host.trim()) {
      setError('请填写目标主机 IP / 域名');
      return;
    }
    if (scanTypes.length === 0) {
      setError('请至少选择一种扫描类型');
      return;
    }
    setError('');
    setScanning(true);
    setResult(null);
    setDoneMsg('');
    setSelected({});
    try {
      const payload = hostKind === 'server'
        ? { server_id: Number(serverId), scan_types: scanTypes }
        : {
            host: conn.host.trim(),
            ssh_port: Number(conn.ssh_port) || 22,
            username: conn.username.trim() || 'root',
            auth_type: conn.auth_type,
            password: conn.auth_type === 'password' ? conn.password : '',
            private_key: conn.auth_type === 'key' ? conn.private_key : '',
            scan_types: scanTypes,
          };
      const res = await axios.post(`${API_URL}/services/scan-host`, payload);
      setResult(res.data);
      setStep(2);
    } catch (err) {
      setError(`扫描失败: ${err.response?.data?.detail || err.message}`);
    } finally {
      setScanning(false);
    }
  };

  const allItems = result ? [
    ...(result.discovered?.systemd || []).map(it => ({ ...it, key: `systemd:${it.name}` })),
    ...(result.discovered?.docker || []).map(it => ({ ...it, key: `docker:${it.id || it.name}` })),
    ...(result.discovered?.process || []).map(it => ({ ...it, key: `process:${it.pid}:${it.name}` })),
    ...(result.discovered?.dirs || []).map(it => ({ ...it, key: `dirs:${it.source}:${it.name}` })),
  ] : [];

  const toggleItem = (it) => {
    setSelected(prev => {
      const next = { ...prev };
      if (next[it.key]) delete next[it.key];
      else next[it.key] = it;
      return next;
    });
  };

  const handleTakeOver = async () => {
    const items = Object.values(selected);
    if (items.length === 0) {
      setError('请勾选要接管的服务');
      return;
    }
    setTakingOver(true);
    setError('');
    let ok = 0;
    let fail = 0;
    let manualCount = 0;
    const failures = [];
    const sid = hostKind === 'server' && serverId ? Number(serverId) : null;
    for (const it of items) {
      try {
        if (it.type === 'systemd') {
          const r = await axios.post(`${API_URL}/services/import/systemd`, {
            unit_name: it.name,
            name: it.name,
            server_id: sid || undefined,
          });
          if (enableAutostart && r.data?.id) {
            try { await axios.post(`${API_URL}/services/${r.data.id}/autostart`); } catch (_e) { /* 自启失败不阻断接管 */ }
          }
          ok++;
        } else if (it.type === 'docker') {
          await axios.post(`${API_URL}/services/import/docker`, {
            container_id: it.id,
            name: it.name,
            server_id: sid || undefined,
          });
          ok++;
        } else {
          // 进程 / 端口 / 目录 等扫描结果：走手动接管接口强制纳管，不依赖 systemd / 部署脚本
          await axios.post(`${API_URL}/services/import/manual`, {
            name: it.name,
            command: it.command || undefined,
            port: it.port || undefined,
            server_id: sid || undefined,
          });
          manualCount++;
          ok++;
        }
      } catch (e) {
        console.error('接管失败', it, e);
        const detail = e.response?.data?.detail || e.message || '未知错误';
        failures.push(`${it.name}: ${detail}`);
        fail++;
      }
    }
    setTakingOver(false);
    let msg = `接管完成：成功 ${ok} 个`;
    if (fail > 0) msg += `，失败 ${fail} 个`;
    if (manualCount > 0) msg += `（其中 ${manualCount} 个为手动接管，未绑定 systemd）`;
    if (failures.length > 0) {
      msg += `。失败详情：${failures.join('；')}`;
    }
    setDoneMsg(msg);
    if (ok > 0 && typeof onRefreshed === 'function') onRefreshed();
  };

  const typeMeta = {
    systemd: { label: 'systemctl 单元', icon: <Server size={15} />, color: 'var(--sp-primary)' },
    docker: { label: 'Docker 容器', icon: <Box size={15} />, color: 'var(--sp-success)' },
    process: { label: '运行进程', icon: <Cpu size={15} />, color: 'var(--sp-warning)' },
    initd: { label: 'init.d 脚本', icon: <FileText size={15} />, color: 'var(--sp-warning)' },
    'dir-unit': { label: 'systemd 目录单元', icon: <Server size={15} />, color: 'var(--sp-primary)' },
    opt: { label: 'opt 目录', icon: <FolderOpen size={15} />, color: 'var(--sp-text-muted)' },
    dirs: { label: '服务目录', icon: <FolderOpen size={15} />, color: 'var(--sp-text-muted)' },
    ports: { label: '监听端口', icon: <Network size={15} />, color: 'var(--sp-info)' },
  };

  // 置信度 → 展示样式
  const confMeta = {
    high: { label: '高', color: 'var(--sp-success)', bg: 'var(--sp-success-light)' },
    medium: { label: '中', color: 'var(--sp-warning)', bg: 'var(--sp-warning-light)' },
    low: { label: '低', color: 'var(--sp-text-muted)', bg: 'var(--sp-sidebar-bg)' },
  };

  return (
    <div>
      <p style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>
        只读扫描目标主机上的服务（systemctl 单元 / Docker / 运行进程 / 监听端口 / 常见服务目录），
        每条结果标注「来源 / 置信度」，不确定的也一并列出供您勾选；也可使用下方「手动添加」直接纳管。
      </p>

      <StepBar steps={STEPS} current={step} onStepClick={(i) => i < step && setStep(i)} />

      {/* Step 0: 选择托管主机 */}
      {step === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              className={`btn ${hostKind === 'server' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setHostKind('server')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Server size={16} /> 已登记服务器
            </button>
            <button
              className={`btn ${hostKind === 'manual' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setHostKind('manual')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Network size={16} /> 手动输入主机
            </button>
          </div>

          {hostKind === 'server' ? (
            <div className="form-group">
              <label className="form-label">托管主机</label>
              <select
                className="form-control"
                value={serverId}
                onChange={e => setServerId(e.target.value)}
              >
                <option value="">— 请选择 —</option>
                {servers.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.host})
                  </option>
                ))}
              </select>
              <p style={{ fontSize: '0.78rem', color: 'var(--sp-text-muted)', margin: '0.4rem 0 0' }}>
                选择后将以该服务器凭据发起只读扫描；本机请切换到「手动输入」并留空 IP。
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label">主机 IP / 域名（留空=本机）</label>
                <input className="form-control" placeholder="192.168.1.10" value={conn.host}
                  onChange={e => setConn({ ...conn, host: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">SSH 端口</label>
                <input className="form-control" type="number" value={conn.ssh_port}
                  onChange={e => setConn({ ...conn, ssh_port: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">SSH 账号</label>
                <input className="form-control" value={conn.username}
                  onChange={e => setConn({ ...conn, username: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">认证方式</label>
                <select className="form-control" value={conn.auth_type}
                  onChange={e => setConn({ ...conn, auth_type: e.target.value })}>
                  <option value="password">密码</option>
                  <option value="key">私钥</option>
                </select>
              </div>
              {conn.auth_type === 'password' ? (
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">密码</label>
                  <input className="form-control" type="password" value={conn.password}
                    onChange={e => setConn({ ...conn, password: e.target.value })} />
                </div>
              ) : (
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">私钥内容</label>
                  <textarea className="form-control" rows={3} style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                    value={conn.private_key} onChange={e => setConn({ ...conn, private_key: e.target.value })} />
                </div>
              )}
            </div>
          )}

          {error && <p style={{ color: 'var(--sp-error)', fontSize: '0.85rem', margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button className="btn btn-primary" onClick={() => setStep(1)}>下一步</button>
          </div>
        </div>
      )}

      {/* Step 1: 选择扫描类型 */}
      {step === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <p style={{ fontSize: '0.9rem', margin: 0 }}>选择要扫描的服务类型（可多选）：</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {[
              { t: 'systemd', label: 'systemctl 单元', desc: '通过 systemctl 列出的服务单元（含未运行）' },
              { t: 'process', label: '运行进程', desc: '通过 ps 列出的运行进程，可手动接管' },
              { t: 'ports', label: '监听端口', desc: '通过 ss/netstat -tunlp 扫描监听端口（含 UDP）并识别服务' },
              { t: 'dirs', label: '常见服务目录', desc: '扫描 /etc/init.d、/opt、/usr/lib/systemd/system 等目录发现的遗留服务（含不确定候选）' },
            ].map(opt => (
              <label key={opt.t} style={{
                display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer',
                padding: '0.75rem 1rem', borderRadius: 8,
                border: scanTypes.includes(opt.t) ? '1px solid var(--sp-primary)' : '1px solid var(--sp-border-base)',
                background: scanTypes.includes(opt.t) ? 'var(--sp-primary-light)' : 'transparent',
              }}>
                <input type="checkbox" checked={scanTypes.includes(opt.t)} onChange={() => toggleType(opt.t)} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{opt.label}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--sp-text-muted)' }}>{opt.desc}</div>
                </div>
              </label>
            ))}
          </div>

          {error && <p style={{ color: 'var(--sp-error)', fontSize: '0.85rem', margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
            <button className="btn btn-outline" onClick={() => setStep(0)}>上一步</button>
            <button className="btn btn-primary" onClick={handleScan} disabled={scanning}>
              {scanning ? '扫描中...' : '开始扫描'}
            </button>
          </div>
        </div>
      )}

      {/* Step 2: 展示发现服务并接管 */}
      {step === 2 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {result && !result.reachable && (
            <div style={{ padding: '0.75rem 1rem', borderRadius: 8, fontSize: '0.85rem',
              color: 'var(--sp-error)', background: 'var(--sp-error-light)', border: '1px solid var(--sp-error)' }}>
              ⚠️ {result.message || '无法连接目标主机'}
            </div>
          )}

          {result && result.reachable && allItems.length === 0 && (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--sp-text-muted)' }}>
              <Search size={32} style={{ opacity: 0.5, marginBottom: '0.5rem' }} />
              <p>未发现任何服务。可调整扫描类型后重新扫描。</p>
            </div>
          )}

          {result && result.reachable && allItems.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 360, overflowY: 'auto' }}>
              {allItems.map(it => {
                const meta = typeMeta[it.type] || typeMeta.process;
                const isManual = it.type !== 'systemd' && it.type !== 'docker';
                const checked = !!selected[it.key];
                const cm = confMeta[it.confidence] || confMeta.low;
                return (
                  <label key={it.key} style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer',
                    padding: '0.65rem 0.85rem', borderRadius: 8,
                    border: checked ? '1px solid var(--sp-primary)' : '1px solid var(--sp-border-base)',
                    background: checked ? 'var(--sp-primary-light)' : 'var(--sp-sidebar-bg)',
                  }}>
                    <input type="checkbox" checked={checked} onChange={() => toggleItem(it)} />
                    <span style={{ color: meta.color, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {meta.icon}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {it.name}
                        <span className="badge badge-default" style={{ fontSize: '0.65rem' }}>{meta.label}</span>
                        {it.source && (
                          <span className="badge badge-default" style={{ fontSize: '0.65rem', opacity: 0.85 }}>来源: {it.source}</span>
                        )}
                        {it.confidence && (
                          <span className="badge" style={{ fontSize: '0.65rem', color: cm.color, background: cm.bg, border: `1px solid ${cm.color}` }}>
                            置信度: {cm.label}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--sp-text-muted)', wordBreak: 'break-all' }}>
                        {it.status}{it.pid ? ` · PID ${it.pid}` : ''}
                        {it.command ? ` · ${it.command}` : ''}
                      </div>
                    </div>
                    {isManual && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--sp-text-muted)' }}>手动接管</span>
                    )}
                  </label>
                );
              })}
            </div>
          )}

          {result && result.reachable && allItems.some(it => it.type === 'systemd') && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', color: 'var(--sp-text-muted)' }}>
              <input type="checkbox" checked={enableAutostart} onChange={e => setEnableAutostart(e.target.checked)} />
              接管后为其配置 systemctl 开机自启（systemctl enable）
            </label>
          )}

          {/* 手动添加入口：用户输入进程名 / 命令 / 端口强制纳管，不依赖自动识别 */}
          <div style={{ borderTop: '1px dashed var(--sp-border-base)', paddingTop: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.7rem' }}
              onClick={() => setShowManual(v => !v)}
            >
              {showManual ? '收起手动添加' : '＋ 手动添加服务'}
            </button>
            {showManual && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginTop: '0.75rem' }}>
                <div className="form-group">
                  <label className="form-label">服务名（必填）</label>
                  <input className="form-control" value={manualForm.name}
                    placeholder="如 my-agent" onChange={e => setManualForm({ ...manualForm, name: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">监听端口（可选）</label>
                  <input className="form-control" type="number" value={manualForm.port}
                    placeholder="如 8080" onChange={e => setManualForm({ ...manualForm, port: e.target.value })} />
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">启动命令（可选）</label>
                  <input className="form-control" value={manualForm.command}
                    placeholder="如 /usr/local/bin/my-agent --port 8080" onChange={e => setManualForm({ ...manualForm, command: e.target.value })} />
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">部署目录（可选）</label>
                  <input className="form-control" value={manualForm.deploy_path}
                    placeholder="如 /opt/services/my-agent" onChange={e => setManualForm({ ...manualForm, deploy_path: e.target.value })} />
                </div>
                <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={manualSubmitting || !manualForm.name.trim()}
                    onClick={async () => {
                      if (!manualForm.name.trim()) return;
                      setManualSubmitting(true);
                      try {
                        const sid = hostKind === 'server' && serverId ? Number(serverId) : null;
                        await axios.post(`${API_URL}/services/import/manual`, {
                          name: manualForm.name.trim(),
                          command: manualForm.command.trim() || undefined,
                          port: manualForm.port ? Number(manualForm.port) : undefined,
                          deploy_path: manualForm.deploy_path.trim() || undefined,
                          server_id: sid || undefined,
                        });
                        setManualForm({ name: '', command: '', port: '', deploy_path: '' });
                        setDoneMsg(`已手动添加服务「${manualForm.name.trim()}」`);
                        if (typeof onRefreshed === 'function') onRefreshed();
                      } catch (e) {
                        setError(`手动添加失败: ${e.response?.data?.detail || e.message}`);
                      } finally {
                        setManualSubmitting(false);
                      }
                    }}
                  >
                    {manualSubmitting ? '添加中...' : '添加'}
                  </button>
                </div>
                <div style={{ gridColumn: '1 / -1', fontSize: '0.72rem', color: 'var(--sp-text-muted)' }}>
                  手动添加不会校验 systemd / 部署脚本，仅把您提供的信息登记进面板，便于统一查看与启停。
                </div>
              </div>
            )}
          </div>

          {doneMsg && (
            <div style={{ padding: '0.75rem 1rem', borderRadius: 8, fontSize: '0.85rem',
              color: 'var(--sp-success)', background: 'var(--sp-success-light)', border: '1px solid var(--sp-success)' }}>
              {doneMsg}
            </div>
          )}

          {error && <p style={{ color: 'var(--sp-error)', fontSize: '0.85rem', margin: 0 }}>{error}</p>}

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
            <button className="btn btn-outline" onClick={() => setStep(1)} disabled={scanning || takingOver}>上一步</button>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              {result && !result.reachable && (
                <button className="btn btn-primary" onClick={handleScan} disabled={scanning}>重新扫描</button>
              )}
              <button className="btn btn-primary" onClick={handleTakeOver} disabled={takingOver || Object.keys(selected).length === 0}>
                {takingOver ? '接管中...' : `接管选中 (${Object.keys(selected).length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
