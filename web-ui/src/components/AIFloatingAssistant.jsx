import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { Bot, X, Send, Square, RefreshCw, Terminal, Server, ChevronUp, Minus } from 'lucide-react';
import { useServers } from '../utils/ServerContext';
import { streamChat } from '../utils/streamChat';

const API_URL = '/api';

export default function AIFloatingAssistant() {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [aiStreaming, setAiStreaming] = useState(false);
  const [abortController, setAbortController] = useState(null);
  const [serverId, setServerId] = useState(null);
  const { servers } = useServers();
  const chatEndRef = useRef(null);
  const inputRef = useRef(null);

  const activeSessionData = sessions.find(s => s.id === activeSession);


  const fetchSessions = useCallback(() => {
    axios.get(`${API_URL}/ai/system/sessions`).then(res => setSessions(res.data)).catch(() => {});
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  useEffect(() => {
    if (chatEndRef.current) chatEndRef.current.scrollIntoView({ behavior: 'auto' });
  }, [activeSessionData?.messages?.length, aiStreaming]);

  useEffect(() => {
    if (open && !minimized && inputRef.current) inputRef.current.focus();
  }, [open, minimized]);

  const startNewSession = async () => {
    try {
      const res = await axios.post(`${API_URL}/ai/system/sessions`);
      const newId = res.data.session_id;
      setActiveSession(newId);
      fetchSessions();

    } catch (e) {}
  };

  const handleSendMessage = async (customMessage = null, overrideSessionId = null) => {
    const msg = customMessage || chatInput;
    const sid = overrideSessionId || activeSession;
    if (!msg.trim() || !sid || aiStreaming) return;

    if (!customMessage) setChatInput('');
    setAiStreaming(true);

    const controller = new AbortController();
    setAbortController(controller);

    const userMsg = { role: 'user', content: msg };

    setSessions(prev => {
      const idx = prev.findIndex(s => s.id === sid);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], messages: [...(updated[idx].messages || []), userMsg] };
        return updated;
      }
      return [...prev, { id: sid, messages: [userMsg], status: 'active' }];
    });

    let tempMessages = [];
    let assistantContent = '';

    // 将“已持久化会话消息”中的用户消息与工具/系统/助手临时消息分离，重新组装渲染。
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

  const quickActions = [
    { label: '系统健康巡检', msg: '请帮我执行系统全面健康巡检（查看CPU使用率、内存占用、磁盘空间情况），并给出报告摘要。' },
    { label: '清理磁盘垃圾', msg: '请帮我清理服务器上不必要的缓存和临时文件，操作前请汇报将清理什么。' },
    { label: '检查安全状态', msg: '请帮我检查当前系统的防火墙状态，列出已开放的端口，并评估安全隐患。' },
    { label: '查看运行服务', msg: '请列出系统中所有处于运行状态的关键 systemd 服务或 docker 容器。' },
  ];

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        style={{
          position: 'fixed', bottom: 28, right: 28, zIndex: 9999,
          width: 56, height: 56, borderRadius: '50%',
          background: 'var(--sp-primary)',
          border: 'none', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 4px 20px rgba(13, 148, 136,0.4), 0 0 0 0 rgba(13, 148, 136,0.3)',
          transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)',
          animation: 'fab-pulse 3s ease-in-out infinite',
        }}
        onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.1)'; e.currentTarget.style.boxShadow = '0 6px 28px rgba(13, 148, 136,0.5)'; }}
        onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 4px 20px rgba(13, 148, 136,0.4)'; }}
        title="AI 运维助手"
      >
        <Bot size={26} color="var(--sp-text-on-dark)" />
        <style>{`
          @keyframes fab-pulse {
            0%, 100% { box-shadow: 0 4px 20px rgba(13, 148, 136,0.4), 0 0 0 0 rgba(13, 148, 136,0.3); }
            50% { box-shadow: 0 4px 20px rgba(13, 148, 136,0.4), 0 0 0 10px rgba(13, 148, 136,0); }
          }
        `}</style>
      </button>
    );
  }

  return (
    <div style={{
      position: 'fixed', bottom: 0, right: 24, zIndex: 9999,
      width: 420, maxWidth: 'calc(100vw - 48px)',
      height: minimized ? 48 : 560,
      maxHeight: 'calc(100vh - 48px)',
      borderRadius: minimized ? '12px 12px 0 0' : '16px 16px 0 0',
      /* P1-2：AI 助手悬浮窗由深色底改为浅色主题（白色卡片），与主应用一致 */
      background: 'var(--sp-card-bg)',
      border: '1px solid var(--sp-border-base)',
      borderBottom: 'none',
      boxShadow: '0 -8px 40px rgba(15, 23, 42, 0.18)',
      display: 'flex', flexDirection: 'column',
      overflow: 'hidden',
      transition: 'height 0.3s cubic-bezier(0.4,0,0.2,1)',
    }}>
      {/* Header */}
      <div style={{
        padding: '0.65rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: 'var(--sp-primary-light)',
        borderBottom: '1px solid var(--sp-border-base)', flexShrink: 0, cursor: 'pointer',
      }} onClick={() => setMinimized(!minimized)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--sp-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Bot size={15} color="var(--sp-text-on-dark)" />
          </div>
          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--sp-text-primary)' }}>AI 运维助手</span>
          {aiStreaming && <RefreshCw size={12} className="animate-spin" style={{ color: 'var(--sp-primary)' }} />}
        </div>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <button onClick={e => { e.stopPropagation(); setMinimized(!minimized); }}
            style={{ background: 'rgba(15, 23, 42, 0.06)', border: 'none', borderRadius: 6, width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--sp-text-muted)' }}>
            {minimized ? <ChevronUp size={13} /> : <Minus size={13} />}
          </button>
          <button onClick={e => { e.stopPropagation(); setOpen(false); }}
            style={{ background: 'rgba(15, 23, 42, 0.06)', border: 'none', borderRadius: 6, width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--sp-text-muted)' }}>
            <X size={13} />
          </button>
        </div>
      </div>

      {!minimized && (
        <>
          {/* Server selector + quick actions */}
          <div style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid var(--sp-border-base)', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.5rem' }}>
              <Server size={13} style={{ color: 'var(--sp-text-muted)', flexShrink: 0 }} />
              <select value={serverId || ''} onChange={e => setServerId(e.target.value ? parseInt(e.target.value) : null)}
                style={{ flex: 1, background: 'var(--sp-page-bg)', border: '1px solid var(--sp-border-base)', borderRadius: 6, padding: '0.25rem 0.5rem', color: 'var(--sp-text-primary)', fontSize: '0.75rem', outline: 'none' }}>
                <option value="">本机</option>
                {servers.map(s => <option key={s.id} value={s.id}>{s.name} ({s.host})</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {quickActions.map((a, i) => (
                <button key={i} onClick={async () => {
                  if (aiStreaming) return;
                  let sid = activeSession;
                  if (!sid) {
                    try {
                      const res = await axios.post(`${API_URL}/ai/system/sessions`);
                      sid = res.data.session_id;
                      setActiveSession(sid);
                      fetchSessions();
                    } catch (e) { return; }
                  }
                  handleSendMessage(a.msg, sid);
                }}
                  disabled={aiStreaming}
                  style={{ background: 'rgba(13, 148, 136,0.1)', border: '1px solid rgba(13, 148, 136,0.2)', borderRadius: 6, padding: '0.2rem 0.5rem', color: 'var(--sp-primary)', fontSize: '0.68rem', cursor: aiStreaming ? 'not-allowed' : 'pointer', transition: 'all 0.15s', opacity: aiStreaming ? 0.5 : 1 }}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          {/* Messages */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {!activeSession ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '1rem' }}>
                <Bot size={40} color="var(--sp-primary)" style={{ marginBottom: '0.75rem', opacity: 0.7 }} />
                <p style={{ fontSize: '0.8rem', color: 'var(--sp-text-muted)', marginBottom: '1rem' }}>请输入运维指令，或点击下方快捷按钮</p>
                <button className="btn btn-primary" style={{ fontSize: '0.8rem', padding: '0.4rem 1rem' }} onClick={startNewSession}>发起新会话</button>
              </div>
            ) : (
              <>
                {activeSessionData?.messages.filter(m => m.role !== 'system').map((msg, idx) => (
                  <div key={idx} style={{ display: 'flex', flexDirection: msg.role === 'user' ? 'row-reverse' : 'row', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div style={{ width: 24, height: 24, borderRadius: '50%', background: msg.role === 'user' ? 'var(--sp-primary)' : 'rgba(15, 23, 42, 0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {msg.role === 'user' ? <Terminal size={11} color="var(--sp-text-on-dark)" /> : <Bot size={11} color="var(--sp-primary)" />}
                    </div>
                    <div style={{ maxWidth: '82%' }}>
                      {msg.content && (
                        <div style={{
                          background: msg.role === 'user' ? 'var(--sp-primary)' : 'var(--sp-page-bg)',
                          border: msg.role === 'user' ? 'none' : '1px solid var(--sp-border-base)',
                          padding: '0.5rem 0.7rem', borderRadius: 12,
                          borderTopRightRadius: msg.role === 'user' ? 3 : 12,
                          borderTopLeftRadius: msg.role === 'user' ? 12 : 3,
                          fontSize: '0.78rem', lineHeight: 1.5,
                          color: msg.role === 'user' ? 'var(--sp-text-on-dark)' : 'var(--sp-text-primary)',
                        }}>
                          <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontFamily: 'inherit' }}>{msg.content}</pre>
                        </div>
                      )}
                      {msg.tool_calls?.map((tc, tIdx) => (
                        <div key={tIdx} style={{ marginTop: '0.3rem', background: 'var(--sp-page-bg)', border: '1px solid var(--sp-border-base)', borderRadius: 6, padding: '0.4rem 0.5rem', fontFamily: 'monospace', fontSize: '0.72rem' }}>
                          <div style={{ color: 'var(--sp-warning)', marginBottom: '0.15rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}><Terminal size={11} /> 执行命令</div>
                          <div style={{ color: 'var(--sp-text-secondary)' }}>{(() => { try { return JSON.parse(tc.function.arguments).command; } catch { return tc.function.arguments; } })()}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {aiStreaming && (
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <div style={{ width: 24, height: 24, borderRadius: '50%', background: 'rgba(15, 23, 42, 0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Bot size={11} color="var(--sp-primary)" />
                    </div>
                    <span style={{ color: 'var(--sp-text-muted)', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <RefreshCw size={11} className="animate-spin" /> AI 分析中...
                    </span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </>
            )}
          </div>

          {/* Input */}
          {activeSessionData?.status === 'active' && (
            <div style={{ padding: '0.5rem 0.75rem 0.75rem', borderTop: '1px solid var(--sp-border-base)', flexShrink: 0 }}>
              <div style={{ display: 'flex', gap: '0.4rem', background: 'var(--sp-page-bg)', border: '1px solid var(--sp-border-base)', padding: '0.3rem', borderRadius: 20, alignItems: 'flex-end' }}>
                <textarea ref={inputRef}
                  style={{ flex: 1, minHeight: '34px', maxHeight: '80px', resize: 'none', background: 'transparent', border: 'none', outline: 'none', color: 'var(--sp-text-primary)', fontSize: '0.78rem', padding: '0.35rem 0.6rem', fontFamily: 'inherit' }}
                  placeholder="输入运维指令..."
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }}
                  disabled={aiStreaming}
                />
                {aiStreaming ? (
                  <button onClick={handleStopStream} style={{ width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'var(--sp-error)', color: 'var(--sp-text-on-dark)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Square size={13} fill="currentColor" />
                  </button>
                ) : (
                  <button onClick={() => handleSendMessage()} disabled={!chatInput.trim()}
                    style={{ width: 34, height: 34, borderRadius: '50%', border: 'none', background: chatInput.trim() ? 'var(--sp-primary)' : 'rgba(15, 23, 42, 0.06)', color: chatInput.trim() ? 'var(--sp-text-on-dark)' : 'var(--sp-text-muted)', cursor: chatInput.trim() ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.15s' }}>
                    <Send size={14} />
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}