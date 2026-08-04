import React, { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import { Bot, X, Send, Square, RefreshCw, Terminal, Server, ChevronUp, Minus } from "lucide-react";
import { useServers } from "../utils/ServerContext";
import { streamChat } from "../utils/streamChat";
const API_URL = "/api";
export default function AIFloatingAssistant() {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [chatInput, setChatInput] = useState("");
  const [aiStreaming, setAiStreaming] = useState(false);
  const [abortController, setAbortController] = useState(null);
  const [serverId, setServerId] = useState(null);
  const { servers } = useServers();
  const chatEndRef = useRef(null);
  const inputRef = useRef(null);
  const activeSessionData = sessions.find((s) => s.id === activeSession);
  const fetchSessions = useCallback(() => {
    axios.get(`${API_URL}/ai/system/sessions`).then((res) => setSessions(res.data)).catch(() => {
    });
  }, []);
  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);
  useEffect(() => {
    if (chatEndRef.current) chatEndRef.current.scrollIntoView({ behavior: "auto" });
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
    } catch (e) {
    }
  };
  const handleSendMessage = async (customMessage = null, overrideSessionId = null) => {
    const msg = customMessage || chatInput;
    const sid = overrideSessionId || activeSession;
    if (!msg.trim() || !sid || aiStreaming) return;
    if (!customMessage) setChatInput("");
    setAiStreaming(true);
    const controller = new AbortController();
    setAbortController(controller);
    const userMsg = { role: "user", content: msg };
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === sid);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], messages: [...updated[idx].messages || [], userMsg] };
        return updated;
      }
      return [...prev, { id: sid, messages: [userMsg], status: "active" }];
    });
    let tempMessages = [];
    let assistantContent = "";
    const flush = () => {
      setSessions((prev) => {
        const idx = prev.findIndex((s) => s.id === sid);
        if (idx >= 0) {
          const u = [...prev];
          const existingMsgs = u[idx].messages || [];
          const userMsgs = existingMsgs.filter((m) => m.role !== "assistant" && m.role !== "system" && m.role !== "tool");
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
          assistantContent = "";
        }
      },
      onEvent: (data) => {
        if (data.error) {
          const isRetry = data.error.includes("\u91CD\u8BD5");
          tempMessages.push({ role: "system", content: isRetry ? `\u26A0\uFE0F ${data.error}` : `[\u9519\u8BEF] ${data.error}` });
        } else if (data.content) {
          assistantContent += data.content;
          if (tempMessages.length > 0 && tempMessages[tempMessages.length - 1].role === "assistant" && !tempMessages[tempMessages.length - 1].tool_calls?.length) {
            tempMessages[tempMessages.length - 1].content = assistantContent;
          } else {
            tempMessages.push({ role: "assistant", content: assistantContent });
          }
        } else if (data.action) {
          tempMessages.push({ role: "system", content: `\u6267\u884C\u52A8\u4F5C: ${data.action}` });
          assistantContent = "";
        } else if (data.action_result) {
          tempMessages.push({ role: "tool", content: data.action_result });
          assistantContent = "";
        }
        flush();
      },
      onFinalError: (err) => {
        tempMessages.push({ role: "system", content: `[\u9519\u8BEF] ${err.message}` });
        flush();
      }
    });
    setAiStreaming(false);
    setAbortController(null);
    setTimeout(() => fetchSessions(), 1e3);
  };
  const handleStopStream = () => {
    if (abortController) {
      abortController.abort();
      setAiStreaming(false);
    }
  };
  const quickActions = [
    { label: "\u7CFB\u7EDF\u5065\u5EB7\u5DE1\u68C0", msg: "\u8BF7\u5E2E\u6211\u6267\u884C\u7CFB\u7EDF\u5168\u9762\u5065\u5EB7\u5DE1\u68C0\uFF08\u67E5\u770BCPU\u4F7F\u7528\u7387\u3001\u5185\u5B58\u5360\u7528\u3001\u78C1\u76D8\u7A7A\u95F4\u60C5\u51B5\uFF09\uFF0C\u5E76\u7ED9\u51FA\u62A5\u544A\u6458\u8981\u3002" },
    { label: "\u6E05\u7406\u78C1\u76D8\u5783\u573E", msg: "\u8BF7\u5E2E\u6211\u6E05\u7406\u670D\u52A1\u5668\u4E0A\u4E0D\u5FC5\u8981\u7684\u7F13\u5B58\u548C\u4E34\u65F6\u6587\u4EF6\uFF0C\u64CD\u4F5C\u524D\u8BF7\u6C47\u62A5\u5C06\u6E05\u7406\u4EC0\u4E48\u3002" },
    { label: "\u68C0\u67E5\u5B89\u5168\u72B6\u6001", msg: "\u8BF7\u5E2E\u6211\u68C0\u67E5\u5F53\u524D\u7CFB\u7EDF\u7684\u9632\u706B\u5899\u72B6\u6001\uFF0C\u5217\u51FA\u5DF2\u5F00\u653E\u7684\u7AEF\u53E3\uFF0C\u5E76\u8BC4\u4F30\u5B89\u5168\u9690\u60A3\u3002" },
    { label: "\u67E5\u770B\u8FD0\u884C\u670D\u52A1", msg: "\u8BF7\u5217\u51FA\u7CFB\u7EDF\u4E2D\u6240\u6709\u5904\u4E8E\u8FD0\u884C\u72B6\u6001\u7684\u5173\u952E systemd \u670D\u52A1\u6216 docker \u5BB9\u5668\u3002" }
  ];
  if (!open) {
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => setOpen(true),
        style: {
          position: "fixed",
          bottom: 28,
          right: 28,
          zIndex: 9999,
          width: 56,
          height: 56,
          borderRadius: "50%",
          background: "var(--sp-primary)",
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 4px 20px rgba(13, 148, 136,0.4), 0 0 0 0 rgba(13, 148, 136,0.3)",
          transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)",
          animation: "fab-pulse 3s ease-in-out infinite"
        },
        onMouseEnter: (e) => {
          e.currentTarget.style.transform = "scale(1.1)";
          e.currentTarget.style.boxShadow = "0 6px 28px rgba(13, 148, 136,0.5)";
        },
        onMouseLeave: (e) => {
          e.currentTarget.style.transform = "scale(1)";
          e.currentTarget.style.boxShadow = "0 4px 20px rgba(13, 148, 136,0.4)";
        },
        title: "AI \u8FD0\u7EF4\u52A9\u624B"
      },
      /* @__PURE__ */ React.createElement(Bot, { size: 26, color: "var(--sp-text-on-dark)" }),
      /* @__PURE__ */ React.createElement("style", null, `
          @keyframes fab-pulse {
            0%, 100% { box-shadow: 0 4px 20px rgba(13, 148, 136,0.4), 0 0 0 0 rgba(13, 148, 136,0.3); }
            50% { box-shadow: 0 4px 20px rgba(13, 148, 136,0.4), 0 0 0 10px rgba(13, 148, 136,0); }
          }
        `)
    );
  }
  return /* @__PURE__ */ React.createElement("div", { style: {
    position: "fixed",
    bottom: 0,
    right: 24,
    zIndex: 9999,
    width: 420,
    maxWidth: "calc(100vw - 48px)",
    height: minimized ? 48 : 560,
    maxHeight: "calc(100vh - 48px)",
    borderRadius: minimized ? "12px 12px 0 0" : "16px 16px 0 0",
    /* P1-2：AI 助手悬浮窗由深色底改为浅色主题（白色卡片），与主应用一致 */
    background: "var(--sp-card-bg)",
    border: "1px solid var(--sp-border-base)",
    borderBottom: "none",
    boxShadow: "0 -8px 40px rgba(15, 23, 42, 0.18)",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    transition: "height 0.3s cubic-bezier(0.4,0,0.2,1)"
  } }, /* @__PURE__ */ React.createElement("div", { style: {
    padding: "0.65rem 1rem",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    background: "var(--sp-primary-light)",
    borderBottom: "1px solid var(--sp-border-base)",
    flexShrink: 0,
    cursor: "pointer"
  }, onClick: () => setMinimized(!minimized) }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "0.5rem" } }, /* @__PURE__ */ React.createElement("div", { style: { width: 28, height: 28, borderRadius: "50%", background: "var(--sp-primary)", display: "flex", alignItems: "center", justifyContent: "center" } }, /* @__PURE__ */ React.createElement(Bot, { size: 15, color: "var(--sp-text-on-dark)" })), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "0.85rem", fontWeight: 600, color: "var(--sp-text-primary)" } }, "AI \u8FD0\u7EF4\u52A9\u624B"), aiStreaming && /* @__PURE__ */ React.createElement(RefreshCw, { size: 12, className: "animate-spin", style: { color: "var(--sp-primary)" } })), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "0.35rem" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: (e) => {
        e.stopPropagation();
        setMinimized(!minimized);
      },
      style: { background: "rgba(15, 23, 42, 0.06)", border: "none", borderRadius: 6, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--sp-text-muted)" }
    },
    minimized ? /* @__PURE__ */ React.createElement(ChevronUp, { size: 13 }) : /* @__PURE__ */ React.createElement(Minus, { size: 13 })
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: (e) => {
        e.stopPropagation();
        setOpen(false);
      },
      style: { background: "rgba(15, 23, 42, 0.06)", border: "none", borderRadius: 6, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--sp-text-muted)" }
    },
    /* @__PURE__ */ React.createElement(X, { size: 13 })
  ))), !minimized && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { padding: "0.5rem 0.75rem", borderBottom: "1px solid var(--sp-border-base)", flexShrink: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.5rem" } }, /* @__PURE__ */ React.createElement(Server, { size: 13, style: { color: "var(--sp-text-muted)", flexShrink: 0 } }), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: serverId || "",
      onChange: (e) => setServerId(e.target.value ? parseInt(e.target.value) : null),
      style: { flex: 1, background: "var(--sp-page-bg)", border: "1px solid var(--sp-border-base)", borderRadius: 6, padding: "0.25rem 0.5rem", color: "var(--sp-text-primary)", fontSize: "0.75rem", outline: "none" }
    },
    /* @__PURE__ */ React.createElement("option", { value: "" }, "\u672C\u673A"),
    servers.map((s) => /* @__PURE__ */ React.createElement("option", { key: s.id, value: s.id }, s.name, " (", s.host, ")"))
  )), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "0.35rem", flexWrap: "wrap" } }, quickActions.map((a, i) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: i,
      onClick: async () => {
        if (aiStreaming) return;
        let sid = activeSession;
        if (!sid) {
          try {
            const res = await axios.post(`${API_URL}/ai/system/sessions`);
            sid = res.data.session_id;
            setActiveSession(sid);
            fetchSessions();
          } catch (e) {
            return;
          }
        }
        handleSendMessage(a.msg, sid);
      },
      disabled: aiStreaming,
      style: { background: "rgba(13, 148, 136,0.1)", border: "1px solid rgba(13, 148, 136,0.2)", borderRadius: 6, padding: "0.2rem 0.5rem", color: "var(--sp-primary)", fontSize: "0.68rem", cursor: aiStreaming ? "not-allowed" : "pointer", transition: "all 0.15s", opacity: aiStreaming ? 0.5 : 1 }
    },
    a.label
  )))), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, overflowY: "auto", padding: "0.75rem", display: "flex", flexDirection: "column", gap: "0.6rem" } }, !activeSession ? /* @__PURE__ */ React.createElement("div", { style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "1rem" } }, /* @__PURE__ */ React.createElement(Bot, { size: 40, color: "var(--sp-primary)", style: { marginBottom: "0.75rem", opacity: 0.7 } }), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "0.8rem", color: "var(--sp-text-muted)", marginBottom: "1rem" } }, "\u8BF7\u8F93\u5165\u8FD0\u7EF4\u6307\u4EE4\uFF0C\u6216\u70B9\u51FB\u4E0B\u65B9\u5FEB\u6377\u6309\u94AE"), /* @__PURE__ */ React.createElement("button", { className: "btn btn-primary", style: { fontSize: "0.8rem", padding: "0.4rem 1rem" }, onClick: startNewSession }, "\u53D1\u8D77\u65B0\u4F1A\u8BDD")) : /* @__PURE__ */ React.createElement(React.Fragment, null, activeSessionData?.messages.filter((m) => m.role !== "system").map((msg, idx) => /* @__PURE__ */ React.createElement("div", { key: idx, style: { display: "flex", flexDirection: msg.role === "user" ? "row-reverse" : "row", alignItems: "flex-start", gap: "0.5rem" } }, /* @__PURE__ */ React.createElement("div", { style: { width: 24, height: 24, borderRadius: "50%", background: msg.role === "user" ? "var(--sp-primary)" : "rgba(15, 23, 42, 0.06)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 } }, msg.role === "user" ? /* @__PURE__ */ React.createElement(Terminal, { size: 11, color: "var(--sp-text-on-dark)" }) : /* @__PURE__ */ React.createElement(Bot, { size: 11, color: "var(--sp-primary)" })), /* @__PURE__ */ React.createElement("div", { style: { maxWidth: "82%" } }, msg.content && /* @__PURE__ */ React.createElement("div", { style: {
    background: msg.role === "user" ? "var(--sp-primary)" : "var(--sp-page-bg)",
    border: msg.role === "user" ? "none" : "1px solid var(--sp-border-base)",
    padding: "0.5rem 0.7rem",
    borderRadius: 12,
    borderTopRightRadius: msg.role === "user" ? 3 : 12,
    borderTopLeftRadius: msg.role === "user" ? 12 : 3,
    fontSize: "0.78rem",
    lineHeight: 1.5,
    color: msg.role === "user" ? "var(--sp-text-on-dark)" : "var(--sp-text-primary)"
  } }, /* @__PURE__ */ React.createElement("pre", { style: { whiteSpace: "pre-wrap", margin: 0, fontFamily: "inherit" } }, msg.content)), msg.tool_calls?.map((tc, tIdx) => /* @__PURE__ */ React.createElement("div", { key: tIdx, style: { marginTop: "0.3rem", background: "var(--sp-page-bg)", border: "1px solid var(--sp-border-base)", borderRadius: 6, padding: "0.4rem 0.5rem", fontFamily: "monospace", fontSize: "0.72rem" } }, /* @__PURE__ */ React.createElement("div", { style: { color: "var(--sp-warning)", marginBottom: "0.15rem", display: "flex", alignItems: "center", gap: "0.3rem" } }, /* @__PURE__ */ React.createElement(Terminal, { size: 11 }), " \u6267\u884C\u547D\u4EE4"), /* @__PURE__ */ React.createElement("div", { style: { color: "var(--sp-text-secondary)" } }, (() => {
    try {
      return JSON.parse(tc.function.arguments).command;
    } catch {
      return tc.function.arguments;
    }
  })())))))), aiStreaming && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "0.5rem", alignItems: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { width: 24, height: 24, borderRadius: "50%", background: "rgba(15, 23, 42, 0.06)", display: "flex", alignItems: "center", justifyContent: "center" } }, /* @__PURE__ */ React.createElement(Bot, { size: 11, color: "var(--sp-primary)" })), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-muted)", fontSize: "0.75rem", display: "flex", alignItems: "center", gap: "0.3rem" } }, /* @__PURE__ */ React.createElement(RefreshCw, { size: 11, className: "animate-spin" }), " AI \u5206\u6790\u4E2D...")), /* @__PURE__ */ React.createElement("div", { ref: chatEndRef }))), activeSessionData?.status === "active" && /* @__PURE__ */ React.createElement("div", { style: { padding: "0.5rem 0.75rem 0.75rem", borderTop: "1px solid var(--sp-border-base)", flexShrink: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "0.4rem", background: "var(--sp-page-bg)", border: "1px solid var(--sp-border-base)", padding: "0.3rem", borderRadius: 20, alignItems: "flex-end" } }, /* @__PURE__ */ React.createElement(
    "textarea",
    {
      ref: inputRef,
      style: { flex: 1, minHeight: "34px", maxHeight: "80px", resize: "none", background: "transparent", border: "none", outline: "none", color: "var(--sp-text-primary)", fontSize: "0.78rem", padding: "0.35rem 0.6rem", fontFamily: "inherit" },
      placeholder: "\u8F93\u5165\u8FD0\u7EF4\u6307\u4EE4...",
      value: chatInput,
      onChange: (e) => setChatInput(e.target.value),
      onKeyDown: (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          handleSendMessage();
        }
      },
      disabled: aiStreaming
    }
  ), aiStreaming ? /* @__PURE__ */ React.createElement("button", { onClick: handleStopStream, style: { width: 34, height: 34, borderRadius: "50%", border: "none", background: "var(--sp-error)", color: "var(--sp-text-on-dark)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 } }, /* @__PURE__ */ React.createElement(Square, { size: 13, fill: "currentColor" })) : /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => handleSendMessage(),
      disabled: !chatInput.trim(),
      style: { width: 34, height: 34, borderRadius: "50%", border: "none", background: chatInput.trim() ? "var(--sp-primary)" : "rgba(15, 23, 42, 0.06)", color: chatInput.trim() ? "var(--sp-text-on-dark)" : "var(--sp-text-muted)", cursor: chatInput.trim() ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "all 0.15s" }
    },
    /* @__PURE__ */ React.createElement(Send, { size: 14 })
  )))));
}
