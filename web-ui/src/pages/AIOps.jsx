import { bjTime } from '../utils/time';
import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { Bot, Terminal, Send, Activity, Trash2, ShieldCheck, Database, History, RefreshCw, Square, Copy, Check, Settings2, Cpu, Cloud, Power, MemoryStick, HardDrive, Gauge, AlertTriangle, XCircle, CheckCircle2, Zap, BookOpen, Rocket } from 'lucide-react';
import ServerSelector from '../components/ServerSelector';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { PrismAsyncLight as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { getAISettings, saveAISettings } from '../api/aiSettings';
import { streamChat } from '../utils/streamChat';

const API_URL = '/api';

const CodeBlock = ({ node, inline, className, children, ...props }) => {
  const match = /language-(\w+)/.exec(className || '');
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(String(children).replace(/\n$/, ''));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return !inline && match ? (
    <div style={{ position: 'relative', marginTop: '1rem', marginBottom: '1rem', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--sp-border-base)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--sp-sidebar-bg)', padding: '0.4rem 1rem', fontSize: '0.75rem', color: 'var(--sp-sidebar-text)' }}>
        <span>{match[1]}</span>
        <button onClick={handleCopy} style={{ background: 'none', border: 'none', color: 'var(--sp-sidebar-text)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          {copied ? <Check size={14} color="var(--sp-success-light)" /> : <Copy size={14} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <SyntaxHighlighter
        style={vscDarkPlus}
        language={match[1]}
        PreTag="div"
        customStyle={{ margin: 0, padding: '1rem', background: 'var(--sp-sidebar-bg)', fontSize: '0.85rem' }}
        {...props}
      >
        {String(children).replace(/\n$/, '')}
      </SyntaxHighlighter>
    </div>
  ) : (
    <code className={className} style={{ background: 'var(--sp-primary-light)', padding: '0.2rem 0.4rem', borderRadius: '4px', fontSize: '0.85em', color: 'var(--sp-text-primary)' }} {...props}>
      {children}
    </code>
  );
};

/**
 * T06 离线动作数据卡片：渲染 system_metrics / basic_patrol 的结构化结果。
 * 数据来自后端 _offline_reply 经 SSE 事件 action_data 下发，并随会话持久化在
 * 消息的 action 字段中（刷新后仍能渲染）。
 */
function ActionDataCard({ action }) {
  if (!action) return null;
  const type = action.type;
  const data = action.data || {};

  if (type === 'system_metrics') {
    const metrics = data;
    const rows = [
      { label: 'CPU 使用率', value: metrics.cpu, danger: metrics.cpu > 90, warn: metrics.cpu > 80, icon: <Cpu size={16} /> },
      { label: '内存使用率', value: metrics.memory, danger: metrics.memory > 90, warn: metrics.memory > 85, icon: <MemoryStick size={16} /> },
      { label: '磁盘使用率', value: metrics.disk, danger: metrics.disk > 92, warn: metrics.disk > 85, icon: <HardDrive size={16} /> },
    ];
    return (
      <div style={{ marginTop: '0.75rem', background: 'var(--sp-card-bg)', border: '1px solid var(--sp-border-base)', borderRadius: 12, padding: '1rem 1.25rem', boxShadow: 'var(--sp-shadow-card)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.9rem', color: 'var(--sp-text-primary)', fontWeight: 600, fontSize: '0.9rem' }}>
          <Activity size={16} color="var(--sp-primary)" /> 系统指标采集结果
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {rows.map((r) => {
            const pct = Math.max(0, Math.min(100, Number(r.value) || 0));
            const color = r.danger ? 'var(--sp-error)' : r.warn ? 'var(--sp-warning)' : 'var(--sp-success)';
            return (
              <div key={r.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.3rem' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--sp-text-secondary)' }}>{r.icon} {r.label}</span>
                  <span style={{ color, fontWeight: 600 }}>{pct}%</span>
                </div>
                <div style={{ height: 8, background: 'var(--sp-border-base)', borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{ width: pct + '%', height: '100%', background: color, borderRadius: 999 }} />
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: '0.9rem', fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>
          监听端口数：<strong style={{ color: 'var(--sp-text-primary)' }}>{(metrics.ports || []).length}</strong>
          {(metrics.ports || []).slice(0, 10).map((p) => (
            <span key={p.port + p.proto} style={{ display: 'inline-block', margin: '0.2rem 0.25rem 0 0', background: 'var(--sp-primary-light)', color: 'var(--sp-primary)', borderRadius: 6, padding: '0.1rem 0.5rem', fontSize: '0.72rem' }}>{p.port}/{p.proto}</span>
          ))}
        </div>
      </div>
    );
  }

  if (type === 'basic_patrol') {
    const score = data.health_score;
    const status = data.status;
    const badge = status === 'healthy' ? { c: 'var(--sp-success)', t: '健康' } : status === 'warning' ? { c: 'var(--sp-warning)', t: '警告' } : { c: 'var(--sp-error)', t: '严重' };
    const StatusIcon = status === 'healthy' ? CheckCircle2 : status === 'warning' ? AlertTriangle : XCircle;
    return (
      <div style={{ marginTop: '0.75rem', background: 'var(--sp-card-bg)', border: '1px solid var(--sp-border-base)', borderRadius: 12, padding: '1rem 1.25rem', boxShadow: 'var(--sp-shadow-card)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.9rem', color: 'var(--sp-text-primary)', fontWeight: 600, fontSize: '0.9rem' }}>
          <Gauge size={16} color="var(--sp-primary)" /> 基础巡检报告
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.9rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: badge.c, fontWeight: 600 }}>
            <StatusIcon size={18} /> {badge.t}
          </div>
          <div style={{ fontSize: '0.85rem', color: 'var(--sp-text-secondary)' }}>
            健康评分：<strong style={{ color: 'var(--sp-text-primary)', fontSize: '1.05rem' }}>{score}</strong> / 100
          </div>
        </div>
        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)', lineHeight: 1.7 }}>
          {(data.findings || []).map((f, i) => <li key={i}>{f}</li>)}
        </ul>
      </div>
    );
  }

  return null;
}

/**
 * T05 AI 策略栏：展示并修改 AI / LLM 设置（本地 / 远程切换、端点、模型、超时、保存）。
 * 数据来自 GET/PUT /api/ai/settings（后端 LLMClientFactory）。
 */
function AIStrategyBar() {
  const [form, setForm] = useState({
    ai_enabled: false, ai_mode: 'remote',
    local_endpoint: 'http://localhost:11434/v1', local_model: 'qwen2.5:7b', local_timeout: 120,
    remote_endpoint: 'https://api.openai.com/v1', remote_model: 'gpt-4o-mini', remote_key: '', fallback: 'none',
  });
  const [remoteKeySet, setRemoteKeySet] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => { fetchSettings(); }, []);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const data = await getAISettings();
      setRemoteKeySet(!!data.remote_key_set);
      setForm(f => ({
        ...f,
        ai_enabled: !!data.ai_enabled,
        ai_mode: data.ai_mode || 'remote',
        local_endpoint: data.local_endpoint || 'http://localhost:11434/v1',
        local_model: data.local_model || 'qwen2.5:7b',
        local_timeout: data.local_timeout || 120,
        remote_endpoint: data.remote_endpoint || 'https://api.openai.com/v1',
        remote_model: data.remote_model || 'gpt-4o-mini',
        remote_key: '',
        fallback: data.fallback || 'none',
      }));
    } catch (e) {
      console.error('读取 AI 设置失败', e);
    } finally {
      setLoading(false);
    }
  };

  const setField = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    setMsg({ type: '', text: '' });
    try {
      await saveAISettings(form);
      setMsg({ type: 'success', text: 'AI 设置已保存' });
      setRemoteKeySet(true);
      setForm(f => ({ ...f, remote_key: '' }));
      setTimeout(() => setMsg({ type: '', text: '' }), 2500);
    } catch (e) {
      setMsg({ type: 'error', text: '保存失败: ' + (e.response?.data?.detail || e.message) });
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = { width: '100%', background: 'var(--sp-input-bg)', border: '1px solid var(--sp-border-base)', borderRadius: '6px', padding: '0.5rem 0.75rem', color: 'var(--sp-text-primary)', fontSize: '0.85rem', outline: 'none', boxSizing: 'border-box' };

  return (
    <div className="sp-card" style={{ marginBottom: '1.5rem', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.9rem 1.25rem', borderBottom: expanded ? '1px solid var(--sp-border-base)' : 'none' }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--sp-primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Settings2 size={18} color="var(--sp-primary)" />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, color: 'var(--sp-text-primary)', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            AI 策略
            <span className={`badge ${form.ai_enabled ? 'badge-success' : 'badge-default'}`} style={{ fontSize: '0.7rem' }}>
              {form.ai_enabled ? (form.ai_mode === 'local' ? '本地模型' : '远程模型') : '已停用'}
            </span>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--sp-text-muted)' }}>
            {loading ? '加载中...' : `当前模式: ${form.ai_mode === 'local' ? '本地' : '远程'} · ${form.ai_mode === 'local' ? form.local_model : form.remote_model}`}
          </div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--sp-text-secondary)', cursor: 'pointer' }}>
          <Power size={15} color={form.ai_enabled ? 'var(--sp-success)' : 'var(--sp-text-muted)'} />
          <input type="checkbox" checked={form.ai_enabled} onChange={e => setField('ai_enabled', e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--sp-primary)' }} />
          启用
        </label>
        <button className="btn btn-outline" style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }} onClick={() => setExpanded(v => !v)}>
          {expanded ? '收起' : '配置'}
        </button>
      </div>

      {expanded && (
        <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              onClick={() => setField('ai_mode', 'local')}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.6rem', borderRadius: 8, cursor: 'pointer', border: form.ai_mode === 'local' ? '1px solid var(--sp-primary)' : '1px solid var(--sp-border-base)', background: form.ai_mode === 'local' ? 'var(--sp-primary-light)' : 'transparent', color: form.ai_mode === 'local' ? 'var(--sp-primary)' : 'var(--sp-text-muted)', fontSize: '0.85rem', fontWeight: 500 }}
            >
              <Cpu size={16} /> 本地模型 (Ollama)
            </button>
            <button
              onClick={() => setField('ai_mode', 'remote')}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.6rem', borderRadius: 8, cursor: 'pointer', border: form.ai_mode === 'remote' ? '1px solid var(--sp-primary)' : '1px solid var(--sp-border-base)', background: form.ai_mode === 'remote' ? 'var(--sp-primary-light)' : 'transparent', color: form.ai_mode === 'remote' ? 'var(--sp-primary)' : 'var(--sp-text-muted)', fontSize: '0.85rem', fontWeight: 500 }}
            >
              <Cloud size={16} /> 远程模型 (OpenAI 兼容)
            </button>
          </div>

          {form.ai_mode === 'local' ? (
            <>
              <div>
                <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>本地端点 (base_url)</label>
                <input style={inputStyle} value={form.local_endpoint} onChange={e => setField('local_endpoint', e.target.value)} placeholder="http://localhost:11434/v1" />
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>模型名</label>
                  <input style={inputStyle} value={form.local_model} onChange={e => setField('local_model', e.target.value)} placeholder="qwen2.5:7b" />
                </div>
                <div style={{ width: 140 }}>
                  <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>超时(秒)</label>
                  <input type="number" style={inputStyle} value={form.local_timeout} onChange={e => setField('local_timeout', parseInt(e.target.value) || 120)} />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>远程端点 (base_url)</label>
                <input style={inputStyle} value={form.remote_endpoint} onChange={e => setField('remote_endpoint', e.target.value)} placeholder="https://api.openai.com/v1" />
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>模型名</label>
                  <input style={inputStyle} value={form.remote_model} onChange={e => setField('remote_model', e.target.value)} placeholder="gpt-4o-mini" />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>
                    API Key {remoteKeySet ? '（已设置，留空不修改）' : '（未设置）'}
                  </label>
                  <input type="password" style={inputStyle} value={form.remote_key} onChange={e => setField('remote_key', e.target.value)} placeholder={remoteKeySet ? '留空以保留现有 Key' : 'sk-...'} autoComplete="off" />
                </div>
              </div>
            </>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', color: 'var(--sp-text-secondary)' }}>
              <span>主模式失败时回退:</span>
              <select value={form.fallback} onChange={e => setField('fallback', e.target.value)} style={{ ...inputStyle, width: 'auto' }}>
                <option value="none">不回退</option>
                <option value="local">回退本地</option>
                <option value="remote">回退远程</option>
              </select>
            </div>
            <button className="btn btn-primary" onClick={handleSave} disabled={saving} style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Settings2 size={15} /> {saving ? '保存中...' : '保存 AI 设置'}
            </button>
            {msg.text && (
              <span style={{ fontSize: '0.82rem', color: msg.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500 }}>{msg.text}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AIOps() {
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [aiStreaming, setAiStreaming] = useState(false);
  const [abortController, setAbortController] = useState(null);
  const [chatTab, setChatTab] = useState('chat');
  const [serverId, setServerId] = useState(null);
  const chatEndRef = useRef(null);
  const chatContainerRef = useRef(null);
  const [autoScroll, setAutoScroll] = useState(true);

  const handleScroll = () => {
    if (!chatContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatContainerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 150;
    setAutoScroll(isAtBottom);
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  const fetchSessions = () => {
    axios.get(`${API_URL}/ai/system/sessions`).then(res => setSessions(res.data)).catch(() => {});
  };

  const startNewSession = async () => {
    try {
      const res = await axios.post(`${API_URL}/ai/system/sessions`);
      const newId = res.data.session_id;
      setActiveSession(newId);
      setChatTab('chat');
      fetchSessions();
      handleSendMessage('请开始系统巡检，检查服务器健康状态。', newId);
    } catch (e) {
      alert('启动全局运维会话失败');
    }
  };

  const handleSendMessage = async (customMessage = null, overrideSessionId = null) => {
    const msg = customMessage || chatInput;
    const sid = overrideSessionId || activeSession;
    if (!msg.trim() || !sid || aiStreaming) return;

    if (!customMessage) setChatInput('');
    setAiStreaming(true);

    const controller = new AbortController();
    setAbortController(controller);

    setSessions(prev => {
      const idx = prev.findIndex(s => s.id === sid);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], messages: [...(updated[idx].messages || []), { role: 'user', content: msg }] };
        return updated;
      }
      return prev;
    });

    let tempMessages = [];
    let assistantContent = '';
    let pendingAction = null;

    const flush = () => {
      setSessions(prev => {
        const idx = prev.findIndex(s => s.id === sid);
        if (idx >= 0) {
          const u = [...prev];
          const existingMsgs = u[idx].messages || [];
          const userMsgs = existingMsgs.filter(m => m.role !== 'assistant' && m.role !== 'system' && m.role !== 'tool');
          u[idx] = { ...u[idx], messages: [...userMsgs, ...tempMessages] };
          return u;
        }
        return prev;
      });
    };

    await streamChat({
      url: `${API_URL}/ai/sessions/${sid}/chat`,
      message: msg,
      serverId,
      signal: controller.signal,
      // 异常断线重连时：清空上一轮临时助手内容，交由后端按 client_msg_id 去重后重新生成
      onAttempt: (attempt) => {
        if (attempt > 0) {
          tempMessages = [];
          assistantContent = '';
          pendingAction = null;
        }
      },
      onEvent: (data) => {
        if (data.error) {
          const isRetry = data.error.includes('重试');
          tempMessages.push({ role: 'system', content: isRetry ? `⚠️ ${data.error}` : `[错误] ${data.error}` });
        } else if (data.content) {
          assistantContent += data.content;
          if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === 'assistant' && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
            tempMessages[tempMessages.length - 1].content = assistantContent;
          } else {
            tempMessages.push({ role: 'assistant', content: assistantContent });
          }
        } else if (data.action) {
          tempMessages.push({ role: 'system', content: `执行动作: ${data.action}` });
          assistantContent = '';
        } else if (data.action_result) {
          tempMessages.push({ role: 'tool', content: data.action_result });
          assistantContent = '';
        } else if (data.action_data) {
          try {
            const payload = JSON.parse(data.action_data);
            for (let i = tempMessages.length - 1; i >= 0; i--) {
              if (tempMessages[i].role === 'assistant' && tempMessages[i].content) {
                tempMessages[i] = { ...tempMessages[i], action: payload };
                break;
              }
            }
            pendingAction = payload;
          } catch (e) {}
        }
        flush();
      },
      onFinalError: (err) => {
        tempMessages.push({ role: 'system', content: `[错误] ${err.message}` });
        flush();
      },
    });

    setAiStreaming(false);
    setAbortController(null);
    setTimeout(() => fetchSessions(), 1000);
  };

  const handleStopStream = () => {
    if (abortController) {
      abortController.abort();
      setAiStreaming(false);
    }
  };

  const markResolved = async () => {
    if (!activeSession) return;
    try {
      await axios.post(`${API_URL}/ai/sessions/${activeSession}/resolve`, { status: 'resolved' });
      alert('该系统运维事件已解决，并已总结归档至全局知识库！');
      setActiveSession(null);
      fetchSessions();
    } catch (e) {
      alert('归档失败');
    }
  };

  const handleRetrySummary = async (e, sid) => {
    e.stopPropagation();
    try {
      await axios.post(`${API_URL}/ai/sessions/${sid}/retry-summary`);
      alert('已触发重新生成，请稍后刷新查看');
      fetchSessions();
    } catch (err) {
      alert('重试生成失败');
    }
  };

  const activeSessionData = sessions.find(s => s.id === activeSession);
  const resolvedSessions = sessions.filter(s => s.status === 'resolved');

  useEffect(() => {
    if (autoScroll && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [activeSessionData?.messages, aiStreaming]);

  // Quick actions
  const quickActions = [
    { label: '一键系统健康巡检 (CPU/内存/磁盘)', icon: <Activity size={16}/>, msg: '请帮我执行系统全面健康巡检（查看CPU使用率、内存占用、磁盘空间情况），并给出报告摘要。' },
    { label: '深度清理系统与磁盘垃圾', icon: <Trash2 size={16}/>, msg: '请帮我清理服务器上不必要的缓存和临时文件（如 apt clean, journalctl 瘦身，docker image prune），操作前请汇报将清理什么。' },
    { label: '检查防火墙与安全状态', icon: <ShieldCheck size={16}/>, msg: '请帮我检查当前系统的防火墙状态（ufw 或 iptables），列出已开放的端口，并评估安全隐患。' },
    { label: '查看全部运行服务状态', icon: <Database size={16}/>, msg: '请列出系统中所有处于运行状态的关键 systemd 服务或 docker 容器。' }
  ];

  return (
    <div className="animate-fade-in" style={{ height: 'calc(100vh - 4rem)', display: 'flex', flexDirection: 'column' }}>
      <AIStrategyBar />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h2 style={{ color: 'var(--sp-text-primary)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Bot size={22} color="var(--sp-primary)" /> 全局 AI 系统运维</h2>

        <ServerSelector value={serverId} onChange={setServerId} />

        <div style={{ display: 'flex', gap: '0.5rem', background: 'var(--sp-border-base)', padding: '0.3rem', borderRadius: '8px' }}>
          <button
            className={`btn ${chatTab === 'chat' ? 'btn-primary' : ''}`}
            style={{ background: chatTab === 'chat' ? '' : 'transparent', border: 'none' }}
            onClick={() => setChatTab('chat')}
          >
            <span style={{ color: chatTab === 'chat' ? 'var(--sp-text-on-dark)' : 'var(--sp-text-secondary)' }}>实时排障工作台</span>
          </button>
          <button
            className={`btn ${chatTab === 'history' ? 'btn-primary' : ''}`}
            style={{ background: chatTab === 'history' ? '' : 'transparent', border: 'none' }}
            onClick={() => setChatTab('history')}
          >
            <span style={{ color: chatTab === 'history' ? 'var(--sp-text-on-dark)' : 'var(--sp-text-secondary)' }}>历史系统经验库</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flex: 1, gap: '1.5rem', minHeight: 0 }}>
        {/* Left Panel: Quick Actions or History List */}
        <div className="sp-card" style={{ flex: '0 0 320px', display: 'flex', flexDirection: 'column', padding: '1rem', overflowY: 'auto' }}>
          {chatTab === 'chat' ? (
            <>
              <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--sp-text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Zap size={18} color="var(--sp-primary)" /> 快捷自动化指令</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', marginBottom: '1.5rem' }}>
                点击下方按钮即可让 AI 自动在宿主机执行深度运维检测脚本。
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {quickActions.map((action, idx) => (
                  <button
                    key={idx}
                    className="btn btn-outline"
                    style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '0.75rem' }}
                    onClick={async () => {
                      if (aiStreaming) return;
                      let sid = activeSession;
                      if (!sid) {
                        try {
                          const res = await axios.post(`${API_URL}/ai/system/sessions`);
                          sid = res.data.session_id;
                          setActiveSession(sid);
                          setChatTab('chat');
                          fetchSessions();
                        } catch (e) {
                          alert('启动全局运维会话失败');
                          return;
                        }
                      }
                      handleSendMessage(action.msg, sid);
                    }}
                    disabled={aiStreaming}
                  >
                    {action.icon}
                    <span style={{ marginLeft: '0.5rem' }}>{action.label}</span>
                  </button>
                ))}
              </div>

              <div style={{ marginTop: 'auto', paddingTop: '2rem' }}>
                <div style={{ padding: '1rem', background: 'var(--sp-error-light)', borderRadius: '8px', border: '1px solid var(--sp-error)' }}>
                  <h4 style={{ color: 'var(--sp-error)', fontSize: '0.9rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <ShieldCheck size={16}/> 高权限告警
                  </h4>
                  <p style={{ fontSize: '0.75rem', color: 'var(--sp-text-secondary)' }}>
                    AI 已被赋予底层宿主机的完整 Shell 权限。虽然模型内置安全审查，但请在允许它执行高危写操作前进行仔细核对。
                  </p>
                </div>
              </div>
            </>
          ) : (
            <>
              <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--sp-text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><BookOpen size={18} color="var(--sp-primary)" /> 沉淀的系统经验</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', marginBottom: '1.5rem' }}>
                这些记录将被作为永久知识库，影响未来 AI 处理系统级故障的判断。
              </p>
              {resolvedSessions.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--sp-text-muted)', marginTop: '2rem' }}>
                  <History size={32} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
                  <p>暂无沉淀记录</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {resolvedSessions.map(s => (
                    <div
                      key={s.id}
                      className="sp-card"
                      style={{ padding: '1rem', cursor: 'pointer', border: activeSession === s.id ? '1px solid var(--sp-primary)' : '1px solid var(--sp-border-base)' }}
                      onClick={() => setActiveSession(s.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                        <span className="badge badge-success">已解决</span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--sp-text-muted)' }}>{bjTime(s.created_at)}</span>
                      </div>
                      <p style={{ fontSize: '0.85rem', fontWeight: 500, margin: 0, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', color: 'var(--sp-text-primary)' }}>
                        {s.summary || '无总结摘要'}
                      </p>
                      {(!s.summary || s.summary.includes('失败')) && (
                        <button onClick={(e) => handleRetrySummary(e, s.id)} className="btn btn-outline" style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', marginTop: '0.5rem' }}>
                          <RefreshCw size={14} /> 重新生成摘要
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Panel: Chat interface */}
        <div className="sp-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {!activeSession ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem', textAlign: 'center' }}>
              <Bot size={64} color="var(--sp-primary)" style={{ marginBottom: '1.5rem', opacity: 0.8 }} />
              <h3 style={{ marginBottom: '1rem', color: 'var(--sp-text-primary)' }}>AI 全局运维总管已待命</h3>
              <p style={{ color: 'var(--sp-text-muted)', marginBottom: '2rem', maxWidth: '400px' }}>
                我可以通过直接下发指令来帮助您巡检、修复、调优整台服务器底层的环境与依赖，而不仅限于某个单一的业务服务。
              </p>
              <button className="btn btn-primary" onClick={startNewSession}><Rocket size={16} /> 发起新一轮 AI 系统运维</button>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div style={{ padding: '1rem', borderBottom: '1px solid var(--sp-border-base)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--sp-border-base)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <Bot size={24} color="var(--sp-primary)" />
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--sp-text-primary)' }}>系统运维会话 #{activeSession}</h3>
                    <span style={{ fontSize: '0.75rem', color: 'var(--sp-text-muted)' }}>与宿主机系统直接对话</span>
                  </div>
                </div>
              {activeSessionData && activeSessionData.status !== 'resolved' && (
                    <button className="btn btn-success" style={{ padding: '0.4rem 1rem', display: 'flex', alignItems: 'center', gap: 6 }} onClick={markResolved}>
                    <CheckCircle2 size={16} /> 运维结束，沉淀至全局知识库
                  </button>
                )}
              </div>

              {/* Messages Area */}
              <div
                ref={chatContainerRef}
                onScroll={handleScroll}
                style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
              >
                {activeSessionData?.messages.map((msg, idx) => {
                  // 系统/错误提示（如离线兜底说明、接口异常）以居中浅色行展示，确保消息不“凭空消失”。
                  if (msg.role === 'system') {
                    return (
                      <div key={idx} style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--sp-text-muted)', padding: '0.25rem 0' }}>
                        {msg.content}
                      </div>
                    );
                  }
                  return (
                  <div key={idx} style={{
                    display: 'flex',
                    flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                    alignItems: 'flex-start',
                    gap: '1rem'
                  }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: '50%',
                      background: msg.role === 'user' ? 'var(--sp-primary)' : 'var(--sp-card-bg)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                    }}>
                      {msg.role === 'user' ? <Terminal size={16}/> : <Bot size={16}/>}
                    </div>

                    <div style={{ maxWidth: '85%' }}>
                      {msg.content && (
                        <div style={{
                          background: msg.role === 'user' ? 'var(--sp-primary)' : 'var(--sp-border-base)',
                          boxShadow: 'var(--sp-shadow-card)',
                          border: msg.role === 'user' ? 'none' : '1px solid var(--sp-border-base)',
                          padding: '1rem 1.25rem',
                          borderRadius: '16px',
                          borderTopRightRadius: msg.role === 'user' ? '4px' : '16px',
                          borderTopLeftRadius: msg.role === 'user' ? '16px' : '4px',
                          lineHeight: 1.6,
                          fontSize: '0.95rem',
                          color: msg.role === 'user' ? 'var(--sp-text-on-dark)' : 'var(--sp-text-primary)'
                        }}>
                            <ReactMarkdown
                              className="markdown-body"
                              remarkPlugins={[remarkGfm]}
                              components={{ code: CodeBlock }}
                            >
                              {msg.content}
                            </ReactMarkdown>
                        </div>
                      )}

                      {msg.action && <ActionDataCard action={msg.action} />}

                      {/* Render Tool Calls */}
                      {msg.tool_calls && msg.tool_calls.map((tc, tIdx) => (
                        <div key={tIdx} style={{
                          marginTop: msg.content ? '0.5rem' : '0',
                          background: 'var(--sp-border-base)',
                          border: '1px solid var(--sp-border-strong)',
                          borderRadius: '8px',
                          padding: '0.75rem',
                          fontFamily: 'monospace',
                          fontSize: '0.85rem'
                        }}>
                          <div style={{ color: 'var(--sp-warning)', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Terminal size={14}/>
                            执行命令
                          </div>
                          <div style={{ color: 'var(--sp-text-secondary)' }}>
                            {(() => {
                              try {
                                const args = JSON.parse(tc.function.arguments);
                                return args.command;
                              } catch(e) { return tc.function.arguments; }
                            })()}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  );
                })}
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

              {/* Input Area */}
              {activeSessionData?.status === 'active' && (
                <div style={{ padding: '1.5rem', background: 'var(--sp-border-base)' }}>
                  <div style={{ display: 'flex', gap: '0.75rem', background: 'var(--sp-card-bg)', border: '1px solid var(--sp-border-base)', padding: '0.5rem', borderRadius: '24px', boxShadow: 'var(--sp-shadow-card)', alignItems: 'flex-end' }}>
                    <textarea
                      className="form-control"
                      style={{ flex: 1, minHeight: '44px', maxHeight: '150px', resize: 'none', background: 'transparent', border: 'none', padding: '0.75rem 1rem', boxShadow: 'none' }}
                      placeholder="告诉 AI 您需要运维什么，或者排查底层的疑难杂症 (Shift+Enter 换行)..."
                      value={chatInput}
                      onChange={e => setChatInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      disabled={aiStreaming}
                    />
                    <div style={{ padding: '0.25rem' }}>
                      {aiStreaming ? (
                        <button className="btn btn-danger" style={{ height: '44px', width: '44px', borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={handleStopStream}>
                          <Square size={16} fill="currentColor" />
                        </button>
                      ) : (
                        <button className="btn btn-primary" style={{ height: '44px', width: '44px', borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: chatInput.trim() ? 'var(--sp-primary)' : 'var(--sp-card-bg)' }} onClick={() => handleSendMessage()} disabled={!chatInput.trim()}>
                          <Send size={18} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
