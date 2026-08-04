import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { Server, Plus, Trash2, Terminal, RefreshCw, Monitor, X, Bot, Send, Square, Activity, ShieldCheck, Database, Trash, BarChart3, WifiOff, Download, Upload, Rocket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { streamChat } from '../utils/streamChat';

const API_URL = '/api';

export default function Servers() {
  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [selectedServer, setSelectedServer] = useState(null);

  const [testing, setTesting] = useState(null);

  const xtermContainerRef = useRef(null);
  const termRef = useRef(null);
  const fitAddonRef = useRef(null);
  const wsRef = useRef(null);
  const [termError, setTermError] = useState('');
  const [wsClosed, setWsClosed] = useState(false);
  const [connNonce, setConnNonce] = useState(0);
  const pingTimerRef = useRef(null);
  const intentionalCloseRef = useRef(false);

  const [rightTab, setRightTab] = useState('terminal');
  const [aiSessionId, setAiSessionId] = useState(null);
  const [aiMessages, setAiMessages] = useState([]);
  const [aiInput, setAiInput] = useState('');
  const [aiStreaming, setAiStreaming] = useState(false);
  const [abortController, setAbortController] = useState(null);
  const chatEndRef = useRef(null);

  const [form, setForm] = useState({
    name: '', host: '', port: 22, username: 'root',
    auth_type: 'password', password: '', private_key: '', tags: '',
  });

  useEffect(() => { fetchServers(); }, []);

  useEffect(() => {
    if (chatEndRef.current) chatEndRef.current.scrollIntoView({ behavior: 'auto' });
  }, [aiMessages.length, aiStreaming]);

  useEffect(() => {
    if (rightTab === 'terminal' && fitAddonRef.current && xtermContainerRef.current) {
      setTimeout(() => {
        try { fitAddonRef.current.fit(); } catch(e) {}
        termRef.current?.focus();
      }, 50);
    }
  }, [rightTab]);

  useEffect(() => {
    if (!selectedServer || !xtermContainerRef.current) return;

    // 清理上一次的 term / ws / 心跳定时器
    if (termRef.current) {
      termRef.current.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
    }
    if (wsRef.current) {
      intentionalCloseRef.current = true;
      try { wsRef.current.close(); } catch (e) {}
      wsRef.current = null;
    }
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }

    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: 'block',
      fontSize: 13,
      fontFamily: '"Cascadia Code", "Fira Code", "JetBrains Mono", Consolas, "Courier New", monospace',
      theme: {
        background: 'var(--sp-text-primary)',
        foreground: 'var(--sp-border-strong)',
        cursor: 'var(--sp-success)',
        cursorAccent: 'var(--sp-text-primary)',
        selectionBackground: 'rgba(13, 148, 136, 0.4)',
        selectionForeground: 'var(--sp-text-on-dark)',
        green: 'var(--sp-success)',
        blue: 'var(--sp-primary)',
        red: 'var(--sp-error)',
        yellow: 'var(--sp-warning)',
      },
      allowTransparency: false,
      scrollback: 5000,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.open(xtermContainerRef.current);

    try { fitAddon.fit(); } catch(e) {}

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}${API_URL}/servers/${selectedServer.id}/ws/terminal`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    setTermError('');
    setWsClosed(false);

    // T4：手动处理收发，以便拦截后端发送的 JSON 错误帧（{type:'error', message}）。
    // 不再使用 AttachAddon 直连，避免把错误帧的原始 JSON 当终端输出刷屏。
    ws.onopen = () => {
      // P0-4：连接建立后启动心跳，每 10 秒发送 {type:'ping'}（后端收到会回复 pong，不处理也 harmless）
      intentionalCloseRef.current = false;
      ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      pingTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          try { ws.send(JSON.stringify({ type: 'ping' })); } catch (e) {}
        }
      }, 10000);
    };

    ws.onmessage = (ev) => {
      let text = ev.data;
      // 尝试解析为错误帧；非 JSON 或正常文本则直接写入终端
      try {
        const frame = JSON.parse(text);
        if (frame && frame.type === 'error') {
          setTermError(frame.message || '连接失败');
          term.write(`\r\n\x1b[31m--- ${frame.message || '连接失败'} ---\x1b[0m\r\n`);
          try { ws.close(); } catch (e) {}
          return;
        }
      } catch (e) {
        // 非 JSON：视为普通终端输出
      }
      term.write(text);
    };

    ws.onclose = () => {
      // 主动断开（切换服务器 / 手动重连）不提示，仅意外断开时显示重连按钮
      if (intentionalCloseRef.current) return;
      setWsClosed(true);
      if (!termError) {
        term.write('\r\n\x1b[33m--- 连接已断开 ---\x1b[0m\r\n');
      }
    };

    ws.onerror = () => {
      if (intentionalCloseRef.current) return;
      setWsClosed(true);
      term.write('\r\n\x1b[31m--- WebSocket 连接失败 ---\x1b[0m\r\n');
    };

    // 用户键盘输入 → 经 WebSocket 发往远端
    const dataSub = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });

    term.onResize(({ cols, rows }) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      try { fitAddon.fit(); } catch(e) {}
    });
    resizeObserver.observe(xtermContainerRef.current);

    term.focus();

    return () => {
      if (pingTimerRef.current) {
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      resizeObserver.disconnect();
      intentionalCloseRef.current = true;
      try { ws.close(); } catch (e) {}
      wsRef.current = null;
      term.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
    };
  }, [selectedServer, connNonce]);

  const fetchServers = async () => {
    setLoading(true);
    try { const res = await axios.get(`${API_URL}/servers`); setServers(res.data); } catch (e) {}
    setLoading(false);
  };

  const handleExport = async () => {
    try {
      const res = await axios.get(`${API_URL}/servers/export`);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `servers_export_${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { alert(`导出失败: ${e.message}`); }
  };

  const handleImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data.servers || !Array.isArray(data.servers)) { alert('无效的服务器导出文件'); return; }
        const res = await axios.post(`${API_URL}/servers/import`, data);
        alert(`导入完成: 新增 ${res.data.created} 台，跳过 ${res.data.skipped} 台（已存在）`);
        fetchServers();
      } catch (e) { alert(`导入失败: ${e.response?.data?.detail || e.message}`); }
    };
    input.click();
  };

  const handleAdd = async () => {
    if (!form.name || !form.host || !form.username) { alert('请填写必填项'); return; }
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      await axios.post(`${API_URL}/servers`, fd);
      setShowAdd(false);
      setForm({ name: '', host: '', port: 22, username: 'root', auth_type: 'password', password: '', private_key: '', tags: '' });
      fetchServers();
    } catch (e) { alert(`添加失败: ${e.response?.data?.detail || e.message}`); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('确定删除该服务器？')) return;
    try { await axios.delete(`${API_URL}/servers/${id}`); fetchServers(); if (selectedServer?.id === id) { setSelectedServer(null); setAiSessionId(null); setAiMessages([]); } } catch (e) {}
  };

  const handleTest = async (id) => {
    setTesting(id);
    try {
      const res = await axios.post(`${API_URL}/servers/${id}/test`);
      alert(res.data.status === 'online' ? `连接成功！${res.data.os_info ? ' OS: ' + res.data.os_info : ''}` : `${res.data.message}`);
      fetchServers();
    } catch (e) { alert(`连接失败: ${e.message}`); }
    setTesting(null);
  };

  const handleSelect = async (server) => {
    setSelectedServer(server);

    setAiSessionId(null);
    setAiMessages([]);
    setRightTab('terminal');
    fetchServers();
  };

  const startAiSession = async () => {
    if (!selectedServer) return;
    try {
      const res = await axios.post(`${API_URL}/servers/${selectedServer.id}/ai-session`);
      setAiSessionId(res.data.session_id);
      setAiMessages([]);
      return res.data.session_id;
    } catch (e) {
      alert(`启动 AI 运维会话失败: ${e.response?.data?.detail || e.message}`);
      return null;
    }
  };

  const handleAiSend = async (customMessage = null, overrideSessionId = null) => {
    const msg = customMessage || aiInput;
    const sid = overrideSessionId || aiSessionId;
    if (!msg.trim() || !sid || aiStreaming) return;

    if (!customMessage) setAiInput('');
    setAiStreaming(true);

    const controller = new AbortController();
    setAbortController(controller);

    const baseMessages = aiMessages;
    let tempMessages = [...baseMessages, { role: 'user', content: msg }];
    setAiMessages([...tempMessages]);

    let assistantContent = '';

    await streamChat({
      url: `${API_URL}/servers/ai-session/${sid}/chat`,
      message: msg,
      serverId: selectedServer ? selectedServer.id : null,
      signal: controller.signal,
      // 重连时丢弃上一次尝试的临时助手内容，交由后端按 client_msg_id 去重后重新生成
      onAttempt: (attempt) => {
        if (attempt > 0) {
          tempMessages = [...baseMessages, { role: 'user', content: msg }];
          assistantContent = '';
        }
      },
      onEvent: (data) => {
        if (data.error) {
          const isRetry = data.error.includes('重试');
          tempMessages.push({ role: 'system', content: isRetry ? `⚠️ ${data.error}` : `[错误] ${data.error}` });
        } else if (data.content) {
          assistantContent += data.content;
          if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === 'assistant') {
            tempMessages[tempMessages.length - 1] = { ...tempMessages[tempMessages.length - 1], content: assistantContent };
          } else {
            tempMessages.push({ role: 'assistant', content: assistantContent });
          }
        } else if (data.action) {
          tempMessages.push({ role: 'system', content: `执行动作: ${data.action}` });
          assistantContent = '';
        } else if (data.action_result) {
          tempMessages.push({ role: 'tool', content: data.action_result });
        }
        setAiMessages([...tempMessages]);
      },
      onFinalError: (err) => {
        tempMessages.push({ role: 'system', content: `[错误] 聊天请求出错: ${err.message}` });
        setAiMessages([...tempMessages]);
      },
    });

    setAiStreaming(false);
    setAbortController(null);
  };

  const handleStopAiStream = () => {
    if (abortController) {
      abortController.abort();
      setAiStreaming(false);
    }
  };

  const handleAiQuickAction = async (message) => {
    if (aiStreaming) return;
    let sid = aiSessionId;
    if (!sid) {
      sid = await startAiSession();
      if (!sid) return;
    }
    setRightTab('ai');
    handleAiSend(message, sid);
  };

  // P0-4：终端手动重连（dispose 旧的 term/ws 后通过 connNonce 触发 useEffect 重建）
  const handleReconnectTerminal = () => {
    setWsClosed(false);
    setConnNonce((n) => n + 1);
  };

  // P0-5：服务状态快捷按钮 —— 直接在终端执行 systemctl/docker 命令，不打开 AI
  const handleShowServiceStatus = () => {
    if (!selectedServer) {
      alert('请先选择一台服务器');
      return;
    }
    setRightTab('terminal');
    const cmd =
      'echo "=== 运行中的 systemctl 服务 ===" && ' +
      'systemctl list-units --type=service --state=running --no-pager --no-legend && ' +
      'echo "" && echo "=== Docker 容器 ===" && ' +
      '(docker ps --format "table {{.Names}}\t{{.Status}}" 2>/dev/null || echo "Docker 未安装或未运行")\n';
    // ws 刚建立时 channel 可能未就绪，轮询等待 OPEN 后发送（最多 ~5s）
    let attempts = 0;
    const trySend = () => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(cmd); } catch (e) {}
      } else if (attempts < 20) {
        attempts += 1;
        setTimeout(trySend, 250);
      }
    };
    setTimeout(trySend, 500);
  };

  const quickActions = [
    { label: '健康巡检', icon: <Activity size={12} />, msg: '请帮我执行系统全面健康巡检（查看CPU使用率、内存占用、磁盘空间情况），并给出报告摘要。' },
    { label: '安全检查', icon: <ShieldCheck size={12} />, msg: '请帮我检查当前系统的防火墙状态，列出已开放的端口，并评估安全隐患。' },
    { label: '服务状态', icon: <Database size={12} />, msg: '请列出系统中所有处于运行状态的关键 systemctl 服务或 docker 容器。' },
    { label: '清理垃圾', icon: <Trash size={12} />, msg: '请帮我清理服务器上不必要的缓存和临时文件，操作前请汇报将清理什么。' }
  ];

  return (
    <div className="animate-fade-in" style={{ height: 'calc(100vh - 4rem)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexShrink: 0 }}>
        <h2>🖥️ 远程服务器管理</h2>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <Link to="/monitor" className="btn btn-outline"><BarChart3 size={16} /> 系统监控</Link>
          <button className="btn btn-outline" onClick={handleExport}><Download size={16} /> 导出</button>
          <button className="btn btn-outline" onClick={handleImport}><Upload size={16} /> 导入</button>
          <button className="btn btn-outline" onClick={fetchServers}><RefreshCw size={16} /> 刷新</button>
          <button className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> 添加服务器</button>
        </div>
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-content" style={{ width: '500px' }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--sp-border-base)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>添加远程服务器</h3>
              <button className="btn btn-outline" style={{ padding: '0.2rem 0.5rem' }} onClick={() => setShowAdd(false)}><X size={16} /></button>
            </div>
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: 'calc(100vh - 200px)', overflowY: 'auto' }}>
              <div className="form-group">
                <label className="form-label">名称 *</label>
                <input className="form-control" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="如: prod-server-01" />
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="form-group" style={{ flex: 2 }}>
                  <label className="form-label">主机地址 *</label>
                  <input className="form-control" value={form.host} onChange={e => setForm({ ...form, host: e.target.value })} placeholder="IP 或域名" />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">端口</label>
                  <input className="form-control" type="number" value={form.port} onChange={e => setForm({ ...form, port: parseInt(e.target.value) || 22 })} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">用户名 *</label>
                  <input className="form-control" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">认证方式</label>
                  <select className="form-control" value={form.auth_type} onChange={e => setForm({ ...form, auth_type: e.target.value })}>
                    <option value="password">密码</option>
                    <option value="key">密钥文件</option>
                  </select>
                </div>
              </div>
              {form.auth_type === 'password' ? (
                <div className="form-group">
                  <label className="form-label">密码</label>
                  <input className="form-control" type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
                </div>
              ) : (
                <div className="form-group">
                  <label className="form-label">私钥文件路径</label>
                  <input className="form-control" value={form.private_key} onChange={e => setForm({ ...form, private_key: e.target.value })} placeholder="如: /home/user/.ssh/id_rsa" />
                </div>
              )}
              <div className="form-group">
                <label className="form-label">标签</label>
                <input className="form-control" value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} placeholder="如: 生产环境, Web" />
              </div>
              <button className="btn btn-primary" style={{ marginTop: '0.5rem' }} onClick={handleAdd}>添加</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '1rem', flex: 1, minHeight: 0 }}>
        {/* Left: Server List */}
        <div className="sp-card" style={{ flex: '0 0 280px', display: 'flex', flexDirection: 'column', padding: '0.75rem', overflowY: 'auto' }}>
          <h3 style={{ fontSize: '0.95rem', marginBottom: '0.75rem', flexShrink: 0 }}>
            📡 服务器列表
          </h3>
          {servers.length === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--sp-text-muted)', marginTop: '2rem' }}>
              <Server size={32} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
              <p>暂无服务器，点击右上角添加</p>
            </div>
          ) : servers.map(s => (
            <div key={s.id} className="sp-card" style={{
              padding: '0.75rem', marginBottom: '0.5rem', cursor: 'pointer',
              border: selectedServer?.id === s.id ? '1px solid var(--sp-primary)' : '',
              background: selectedServer?.id === s.id ? 'rgba(13, 148, 136,0.1)' : ''
            }} onClick={() => handleSelect(s)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: s.status === 'online' ? 'var(--sp-success)' : 'var(--sp-error)', display: 'inline-block', flexShrink: 0 }} />
                  <strong style={{ fontSize: '0.85rem' }}>{s.name}</strong>
                </div>
                <div style={{ display: 'flex', gap: '0.2rem' }}>
                  <button className="btn btn-outline" style={{ padding: '0.15rem 0.35rem', fontSize: '0.7rem' }} onClick={e => { e.stopPropagation(); handleTest(s.id); }} disabled={testing === s.id}>
                    {testing === s.id ? '...' : '测试'}
                  </button>
                  <button className="btn btn-outline" style={{ padding: '0.15rem 0.35rem', fontSize: '0.7rem', borderColor: 'var(--sp-error)', color: 'var(--sp-error)' }} onClick={e => { e.stopPropagation(); handleDelete(s.id); }}>
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--sp-text-muted)', marginTop: '0.25rem' }}>
                {s.username}@{s.host}:{s.port}
              </p>
              {s.tags && <span className="badge badge-default" style={{ marginTop: '0.35rem', fontSize: '0.65rem' }}>{s.tags}</span>}
              <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.65rem', padding: '0.15rem 0.5rem', borderRadius: 4, fontWeight: 600,
                  background: 'rgba(13, 148, 136,0.12)',
                  color: 'var(--sp-primary)',
                  border: '1px solid rgba(13, 148, 136,0.25)',
                }}>
                  <Terminal size={10} /> SSH
                </span>
              </div>

              {selectedServer?.id === s.id && (
                <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                  {quickActions.map((qa, idx) => (
                    <button key={idx} className="btn btn-outline" style={{ padding: '0.15rem 0.4rem', fontSize: '0.65rem' }} onClick={e => { e.stopPropagation(); if (qa.label === '服务状态') handleShowServiceStatus(); else handleAiQuickAction(qa.msg); }} disabled={aiStreaming}>
                      {qa.icon} {qa.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Right: Terminal / AI */}
        <div className="sp-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {!selectedServer ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--sp-text-muted)' }}>
              <Monitor size={48} style={{ marginBottom: '1rem', opacity: 0.5 }} />
              <p>选择左侧服务器开始管理</p>
            </div>
          ) : (
            <>
              {/* Header with tab switch */}
              <div style={{ padding: '0.6rem 1rem', borderBottom: '1px solid var(--sp-border-base)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(15, 23, 42,0.15)', flexShrink: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', gap: '0.25rem', background: 'rgba(15, 23, 42,0.3)', padding: '0.2rem', borderRadius: '6px' }}>
                    <button
                      className={`btn ${rightTab === 'terminal' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '0.3rem 0.8rem', fontSize: '0.8rem' }}
                      onClick={() => setRightTab('terminal')}
                    >
                      <Terminal size={14} /> 终端
                    </button>
                    <button
                      className={`btn ${rightTab === 'ai' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '0.3rem 0.8rem', fontSize: '0.8rem' }}
                      onClick={() => setRightTab('ai')}
                    >
                      <Bot size={14} /> AI 运维
                    </button>
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>{selectedServer.username}@{selectedServer.host}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.7rem', padding: '0.15rem 0.5rem', borderRadius: 4, fontWeight: 600,
                    background: 'rgba(13, 148, 136,0.12)',
                    color: 'var(--sp-primary)',
                    border: '1px solid rgba(13, 148, 136,0.25)',
                  }}>
                    <Terminal size={11} /> SSH 连接
                  </span>
                </div>
                <span className={`badge badge-${selectedServer.status === 'online' ? 'success' : 'danger'}`}>
                  {selectedServer.status === 'online' ? '在线' : '离线'}
                </span>
              </div>

              {termError && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--sp-error)', background: 'var(--sp-error-light)', border: '1px solid var(--sp-error)', borderRadius: 'var(--sp-radius-md)', padding: '8px 12px', marginBottom: '8px', fontSize: 'var(--sp-fs-sm)' }}>
                  <WifiOff size={16} />
                  <span>终端连接失败：{termError}</span>
                </div>
              )}

              {wsClosed && !termError && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--sp-warning)', background: 'rgba(234,179,8,0.1)', border: '1px solid var(--sp-warning)', borderRadius: 'var(--sp-radius-md)', padding: '8px 12px', marginBottom: '8px', fontSize: 'var(--sp-fs-sm)' }}>
                  <WifiOff size={16} />
                  <span>连接已断开</span>
                  <button className="btn btn-primary" style={{ padding: '0.2rem 0.6rem', fontSize: '0.75rem', marginLeft: 'auto' }} onClick={handleReconnectTerminal}>
                    <RefreshCw size={12} /> 重新连接
                  </button>
                </div>
              )}

              {/* xterm.js Terminal - always rendered, visibility toggled */}
              <div
                ref={xtermContainerRef}
                style={{
                  flex: 1,
                  display: rightTab === 'terminal' ? 'block' : 'none',
                  overflow: 'hidden',
                  padding: '4px 8px',
                  background: 'var(--sp-text-primary)',
                }}
              />

              {/* AI Chat Tab */}
              {rightTab === 'ai' && (
                <>
                  {!aiSessionId ? (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem', textAlign: 'center' }}>
                      <Bot size={48} color="var(--sp-primary)" style={{ marginBottom: '1rem', opacity: 0.7 }} />
                      <h3 style={{ marginBottom: '0.75rem' }}>AI 远程运维助手</h3>
                      <p style={{ color: 'var(--sp-text-muted)', marginBottom: '1.5rem', maxWidth: '400px', fontSize: '0.85rem' }}>
                        AI 可通过 SSH 在 {selectedServer.name} 上执行运维命令，帮你巡检、排障、调优。也可以点击左侧快捷指令。
                      </p>
                      <button className="btn btn-primary" onClick={async () => { const sid = await startAiSession(); if (sid) handleAiSend('你好，请帮我检查这台服务器的基本状态。', sid); }}>
                        <Rocket size={15} style={{ marginRight: '0.4rem', verticalAlign: '-2px' }} />启动 AI 运维会话
                      </button>
                    </div>
                  ) : (
                    <>
                      <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {aiMessages.filter(m => m.role !== 'system_msg').map((msg, idx) => (
                          <div key={idx} style={{
                            display: 'flex',
                            flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                            alignItems: 'flex-start',
                            gap: '0.5rem'
                          }}>
                            <div style={{
                              width: 28, height: 28, borderRadius: '50%',
                              background: msg.role === 'user' ? 'var(--sp-primary)' : msg.role === 'system' ? 'var(--sp-warning)' : msg.role === 'tool' ? 'rgba(13, 148, 136,0.3)' : 'rgba(255,255,255,0.08)',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                            }}>
                              {msg.role === 'user' ? <Terminal size={13} /> : msg.role === 'system' ? <Activity size={13} /> : msg.role === 'tool' ? <Terminal size={13} /> : <Bot size={13} />}
                            </div>

                            <div style={{ maxWidth: '85%' }}>
                              {msg.content && (
                                <div style={{
                                  background: msg.role === 'user' ? 'var(--sp-primary)' : msg.role === 'system' ? 'rgba(234,179,8,0.1)' : msg.role === 'tool' ? 'rgba(13, 148, 136,0.1)' : 'rgba(255, 255, 255, 0.04)',
                                  border: msg.role === 'user' ? 'none' : msg.role === 'system' ? '1px solid rgba(234,179,8,0.3)' : msg.role === 'tool' ? '1px solid rgba(13, 148, 136,0.3)' : '1px solid rgba(255,255,255,0.08)',
                                  padding: '0.6rem 0.85rem',
                                  borderRadius: '12px',
                                  borderTopRightRadius: msg.role === 'user' ? '4px' : '12px',
                                  borderTopLeftRadius: msg.role === 'user' ? '12px' : '4px',
                                  lineHeight: 1.5,
                                  color: msg.role === 'user' ? 'var(--sp-text-on-dark)' : 'var(--sp-text-primary)',
                                  fontFamily: msg.role === 'tool' ? 'monospace' : 'inherit',
                                  fontSize: msg.role === 'tool' ? '0.78rem' : '0.85rem',
                                  whiteSpace: msg.role === 'tool' ? 'pre-wrap' : 'normal'
                                }}>
                                  <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontFamily: 'inherit', fontSize: 'inherit' }}>{msg.content}</pre>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                        {aiStreaming && (
                          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                            <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Bot size={13} />
                            </div>
                            <div style={{ color: 'var(--sp-text-muted)', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <RefreshCw size={12} className="animate-spin" />
                              AI 执行中...
                            </div>
                          </div>
                        )}
                        <div ref={chatEndRef} />
                      </div>

                      <div style={{ padding: '0.6rem 0.75rem', borderTop: '1px solid var(--sp-border-base)', flexShrink: 0 }}>
                        <div style={{ display: 'flex', gap: '0.5rem', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', padding: '0.35rem', borderRadius: '20px', alignItems: 'flex-end' }}>
                          <textarea
                            className="form-control"
                            style={{ flex: 1, minHeight: '38px', maxHeight: '100px', resize: 'none', background: 'transparent', border: 'none', padding: '0.4rem 0.6rem', boxShadow: 'none', fontSize: '0.82rem' }}
                            placeholder="输入运维指令 (Shift+Enter 换行)..."
                            value={aiInput}
                            onChange={e => setAiInput(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleAiSend();
                              }
                            }}
                            disabled={aiStreaming}
                          />
                          <div style={{ padding: '0.15rem' }}>
                            {aiStreaming ? (
                              <button className="btn btn-danger" style={{ height: '38px', width: '38px', borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={handleStopAiStream}>
                                <Square size={14} fill="currentColor" />
                              </button>
                            ) : (
                              <button className="btn btn-primary" style={{ height: '38px', width: '38px', borderRadius: '50%', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: aiInput.trim() ? 'var(--sp-primary)' : 'var(--sp-card-bg)' }} onClick={() => handleAiSend()} disabled={!aiInput.trim()}>
                                <Send size={16} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
