import React, { useState, useEffect } from "react";
import axios from "axios";
import { Lock, User, ShieldCheck, AlertTriangle, LogIn } from "lucide-react";
const API_URL = "/api";
export default function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaHint, setCaptchaHint] = useState("");
  const [requireCaptcha, setRequireCaptcha] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [ssoEnabled, setSsoEnabled] = useState(false);
  useEffect(() => {
    axios.get(`${API_URL}/auth/sso/config`).then((res) => {
      setSsoEnabled(res.data.enabled === true);
    }).catch(() => {
    });
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ssoToken = params.get("sso_token");
    const ssoUsername = params.get("sso_username");
    if (ssoToken && ssoUsername) {
      localStorage.setItem("token", ssoToken);
      localStorage.setItem("username", ssoUsername);
      localStorage.setItem("sso_login", "true");
      window.history.replaceState({}, "", "/");
      onLogin(ssoUsername);
    }
  }, []);
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!username || !password) {
      setError("\u8BF7\u8F93\u5165\u7528\u6237\u540D\u548C\u5BC6\u7801");
      return;
    }
    if (requireCaptcha && !captcha) {
      setError("\u8BF7\u8F93\u5165\u9A8C\u8BC1\u7801");
      return;
    }
    setLoading(true);
    try {
      const payload = { username, password };
      if (requireCaptcha) payload.captcha = captcha;
      const res = await axios.post(`${API_URL}/auth/login`, payload);
      localStorage.setItem("token", res.data.token);
      localStorage.setItem("username", res.data.username);
      onLogin(res.data.username);
    } catch (e2) {
      const data = e2.response?.data;
      if (typeof data === "object" && data?.require_captcha) {
        setRequireCaptcha(true);
        setCaptchaHint(data.captcha_hint || "");
        setError(data.message || "\u9700\u8981\u9A8C\u8BC1\u7801");
        setCaptcha("");
      } else if (typeof data?.detail === "object" && data.detail?.require_captcha) {
        setRequireCaptcha(true);
        setCaptchaHint(data.detail.captcha_hint || "");
        setError(data.detail.message || "\u9700\u8981\u9A8C\u8BC1\u7801");
        setCaptcha("");
      } else {
        const detail = data?.detail;
        const msg = typeof detail === "string" ? detail : typeof detail === "object" ? detail?.message || "\u767B\u5F55\u5931\u8D25" : "\u767B\u5F55\u5931\u8D25";
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };
  const refreshCaptcha = async () => {
    try {
      const res = await axios.get(`${API_URL}/auth/captcha`);
      setCaptchaHint(res.data.captcha_hint || "");
      setRequireCaptcha(true);
      setCaptcha("");
    } catch (e) {
    }
  };
  return /* @__PURE__ */ React.createElement("div", { style: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "linear-gradient(160deg, var(--sp-page-bg) 0%, #E2E8F0 100%)"
  } }, /* @__PURE__ */ React.createElement("div", { style: {
    width: 400,
    padding: "2.5rem",
    borderRadius: 16,
    background: "var(--sp-card-bg)",
    border: "1px solid var(--sp-border-base)",
    boxShadow: "0 20px 45px rgba(15, 23, 42, 0.12)"
  } }, /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center", marginBottom: "2rem" } }, /* @__PURE__ */ React.createElement("div", { style: {
    width: 64,
    height: 64,
    borderRadius: 16,
    margin: "0 auto 1rem",
    background: "var(--sp-primary)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 8px 24px rgba(13, 148, 136,0.3)"
  } }, /* @__PURE__ */ React.createElement(ShieldCheck, { size: 32, color: "var(--sp-text-on-dark)" })), /* @__PURE__ */ React.createElement("h1", { style: { fontSize: "1.5rem", fontWeight: 700, color: "var(--sp-text-primary)", marginBottom: "0.3rem" } }, "\u667A\u80FD\u8FD0\u7EF4\u7BA1\u7406\u7CFB\u7EDF"), /* @__PURE__ */ React.createElement("p", { style: { color: "var(--sp-text-muted)", fontSize: "0.85rem" } }, "Operations Management Center")), /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit }, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "1rem" } }, /* @__PURE__ */ React.createElement("div", { style: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    background: "var(--sp-page-bg)",
    borderRadius: 8,
    padding: "0.75rem 1rem",
    border: "1px solid var(--sp-border-base)"
  } }, /* @__PURE__ */ React.createElement(User, { size: 18, style: { color: "var(--sp-text-muted)", flexShrink: 0 } }), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u7528\u6237\u540D",
      value: username,
      onChange: (e) => setUsername(e.target.value),
      style: {
        background: "transparent",
        border: "none",
        outline: "none",
        color: "var(--sp-text-primary)",
        fontSize: "0.9rem",
        width: "100%"
      },
      autoFocus: true
    }
  ))), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "1rem" } }, /* @__PURE__ */ React.createElement("div", { style: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    background: "var(--sp-page-bg)",
    borderRadius: 8,
    padding: "0.75rem 1rem",
    border: "1px solid var(--sp-border-base)"
  } }, /* @__PURE__ */ React.createElement(Lock, { size: 18, style: { color: "var(--sp-text-muted)", flexShrink: 0 } }), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "password",
      placeholder: "\u5BC6\u7801",
      value: password,
      onChange: (e) => setPassword(e.target.value),
      style: {
        background: "transparent",
        border: "none",
        outline: "none",
        color: "var(--sp-text-primary)",
        fontSize: "0.9rem",
        width: "100%"
      }
    }
  ))), requireCaptcha && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "1rem" } }, /* @__PURE__ */ React.createElement("div", { style: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem"
  } }, /* @__PURE__ */ React.createElement("div", { style: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    background: "var(--sp-page-bg)",
    borderRadius: 8,
    padding: "0.75rem 1rem",
    border: "1px solid var(--sp-border-base)"
  } }, /* @__PURE__ */ React.createElement(AlertTriangle, { size: 18, style: { color: "var(--sp-warning)", flexShrink: 0 } }), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "\u9A8C\u8BC1\u7801",
      value: captcha,
      onChange: (e) => setCaptcha(e.target.value),
      maxLength: 4,
      style: {
        background: "transparent",
        border: "none",
        outline: "none",
        color: "var(--sp-text-primary)",
        fontSize: "0.9rem",
        width: "100%"
      }
    }
  )), /* @__PURE__ */ React.createElement("div", { style: {
    background: "rgba(234,179,8,0.08)",
    borderRadius: 8,
    padding: "0.55rem 1rem",
    border: "1px solid rgba(234,179,8,0.3)",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "0.4rem",
    fontSize: "1.1rem",
    fontWeight: 700,
    letterSpacing: "0.3em",
    color: "var(--sp-warning)",
    userSelect: "none"
  }, onClick: refreshCaptcha, title: "\u70B9\u51FB\u5237\u65B0\u9A8C\u8BC1\u7801" }, captchaHint || "????"))), error && /* @__PURE__ */ React.createElement("div", { style: {
    padding: "0.6rem 0.8rem",
    borderRadius: 6,
    marginBottom: "1rem",
    background: "rgba(239,68,68,0.1)",
    border: "1px solid rgba(239,68,68,0.3)",
    color: "var(--sp-error)",
    fontSize: "0.8rem",
    textAlign: "center"
  } }, error), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "submit",
      disabled: loading,
      style: {
        width: "100%",
        padding: "0.75rem",
        borderRadius: 8,
        border: "none",
        background: loading ? "var(--sp-text-secondary)" : "var(--sp-primary)",
        color: "var(--sp-text-on-dark)",
        fontSize: "0.95rem",
        fontWeight: 600,
        cursor: loading ? "not-allowed" : "pointer",
        transition: "all 0.2s"
      }
    },
    loading ? "\u767B\u5F55\u4E2D..." : "\u767B \u5F55"
  ), ssoEnabled && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "0.8rem", margin: "1rem 0" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1, height: 1, background: "var(--sp-border-base)" } }), /* @__PURE__ */ React.createElement("span", { style: { color: "var(--sp-text-muted)", fontSize: "0.75rem" } }, "\u6216"), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, height: 1, background: "var(--sp-border-base)" } })), /* @__PURE__ */ React.createElement("a", { href: "/api/auth/sso/authorize", style: { textDecoration: "none" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      style: {
        width: "100%",
        padding: "0.75rem",
        borderRadius: 8,
        border: "1px solid rgba(13, 148, 136,0.3)",
        background: "rgba(13, 148, 136,0.08)",
        color: "var(--sp-primary)",
        fontSize: "0.95rem",
        fontWeight: 600,
        cursor: "pointer",
        transition: "all 0.2s",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "0.5rem"
      }
    },
    /* @__PURE__ */ React.createElement(LogIn, { size: 18 }),
    " \u5355\u70B9\u767B\u5F55 (SSO)"
  )))), /* @__PURE__ */ React.createElement("p", { style: { textAlign: "center", color: "var(--sp-text-secondary)", fontSize: "0.75rem", marginTop: "1.5rem" } }, "\u9ED8\u8BA4\u8D26\u53F7: admin / admin123")));
}
