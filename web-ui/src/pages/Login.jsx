import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Lock, User, ShieldCheck, AlertTriangle, LogIn } from 'lucide-react';

const API_URL = '/api';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [captchaHint, setCaptchaHint] = useState('');
  const [requireCaptcha, setRequireCaptcha] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [ssoEnabled, setSsoEnabled] = useState(false);

  useEffect(() => {
    axios.get(`${API_URL}/auth/sso/config`).then(res => {
      setSsoEnabled(res.data.enabled === true);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ssoToken = params.get('sso_token');
    const ssoUsername = params.get('sso_username');
     if (ssoToken && ssoUsername) {
       localStorage.setItem('token', ssoToken);
       localStorage.setItem('username', ssoUsername);
       localStorage.setItem('sso_login', 'true');
       window.history.replaceState({}, '', '/');
       onLogin(ssoUsername);
     }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!username || !password) { setError('请输入用户名和密码'); return; }
    if (requireCaptcha && !captcha) { setError('请输入验证码'); return; }
    setLoading(true);
    try {
      const payload = { username, password };
      if (requireCaptcha) payload.captcha = captcha;
      const res = await axios.post(`${API_URL}/auth/login`, payload);
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('username', res.data.username);
      onLogin(res.data.username);
    } catch (e) {
      const data = e.response?.data;
      if (typeof data === 'object' && data?.require_captcha) {
        setRequireCaptcha(true);
        setCaptchaHint(data.captcha_hint || '');
        setError(data.message || '需要验证码');
        setCaptcha('');
      } else if (typeof data?.detail === 'object' && data.detail?.require_captcha) {
        setRequireCaptcha(true);
        setCaptchaHint(data.detail.captcha_hint || '');
        setError(data.detail.message || '需要验证码');
        setCaptcha('');
      } else {
        const detail = data?.detail;
        const msg = typeof detail === 'string' ? detail : (typeof detail === 'object' ? detail?.message || '登录失败' : '登录失败');
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const refreshCaptcha = async () => {
    try {
      const res = await axios.get(`${API_URL}/auth/captcha`);
      setCaptchaHint(res.data.captcha_hint || '');
      setRequireCaptcha(true);
      setCaptcha('');
    } catch (e) {}
  };

  // P1-2：登录页由深色底改为浅色主题（slate 浅灰渐变 + 白色卡片），与主应用一致
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(160deg, var(--sp-page-bg) 0%, #E2E8F0 100%)',
    }}>
      <div style={{
        width: 400, padding: '2.5rem', borderRadius: 16,
        background: 'var(--sp-card-bg)',
        border: '1px solid var(--sp-border-base)',
        boxShadow: '0 20px 45px rgba(15, 23, 42, 0.12)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{
            width: 64, height: 64, borderRadius: 16, margin: '0 auto 1rem',
            background: 'var(--sp-primary)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 8px 24px rgba(13, 148, 136,0.3)',
          }}>
            <ShieldCheck size={32} color="var(--sp-text-on-dark)" />
          </div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--sp-text-primary)', marginBottom: '0.3rem' }}>智能运维管理系统</h1>
          <p style={{ color: 'var(--sp-text-muted)', fontSize: '0.85rem' }}>Operations Management Center</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1rem' }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem',
              background: 'var(--sp-page-bg)', borderRadius: 8, padding: '0.75rem 1rem',
              border: '1px solid var(--sp-border-base)',
            }}>
              <User size={18} style={{ color: 'var(--sp-text-muted)', flexShrink: 0 }} />
              <input
                type="text" placeholder="用户名" value={username}
                onChange={e => setUsername(e.target.value)}
                style={{
                  background: 'transparent', border: 'none', outline: 'none',
                  color: 'var(--sp-text-primary)', fontSize: '0.9rem', width: '100%',
                }}
                autoFocus
              />
            </div>
          </div>
          <div style={{ marginBottom: '1rem' }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem',
              background: 'var(--sp-page-bg)', borderRadius: 8, padding: '0.75rem 1rem',
              border: '1px solid var(--sp-border-base)',
            }}>
              <Lock size={18} style={{ color: 'var(--sp-text-muted)', flexShrink: 0 }} />
              <input
                type="password" placeholder="密码" value={password}
                onChange={e => setPassword(e.target.value)}
                style={{
                  background: 'transparent', border: 'none', outline: 'none',
                  color: 'var(--sp-text-primary)', fontSize: '0.9rem', width: '100%',
                }}
              />
            </div>
          </div>

          {requireCaptcha && (
            <div style={{ marginBottom: '1rem' }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: '0.5rem',
              }}>
                <div style={{
                  flex: 1, display: 'flex', alignItems: 'center', gap: '0.5rem',
                  background: 'var(--sp-page-bg)', borderRadius: 8, padding: '0.75rem 1rem',
                  border: '1px solid var(--sp-border-base)',
                }}>
                  <AlertTriangle size={18} style={{ color: 'var(--sp-warning)', flexShrink: 0 }} />
                  <input
                    type="text" placeholder="验证码" value={captcha}
                    onChange={e => setCaptcha(e.target.value)}
                    maxLength={4}
                    style={{
                      background: 'transparent', border: 'none', outline: 'none',
                      color: 'var(--sp-text-primary)', fontSize: '0.9rem', width: '100%',
                    }}
                  />
                </div>
                <div style={{
                  background: 'rgba(234,179,8,0.08)', borderRadius: 8, padding: '0.55rem 1rem',
                  border: '1px solid rgba(234,179,8,0.3)', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: '0.4rem',
                  fontSize: '1.1rem', fontWeight: 700, letterSpacing: '0.3em',
                  color: 'var(--sp-warning)', userSelect: 'none',
                }} onClick={refreshCaptcha} title="点击刷新验证码">
                  {captchaHint || '????'}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div style={{
              padding: '0.6rem 0.8rem', borderRadius: 6, marginBottom: '1rem',
              background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
              color: 'var(--sp-error)', fontSize: '0.8rem', textAlign: 'center',
            }}>
              {error}
            </div>
          )}

          <button
            type="submit" disabled={loading}
            style={{
              width: '100%', padding: '0.75rem', borderRadius: 8, border: 'none',
              background: loading ? 'var(--sp-text-secondary)' : 'var(--sp-primary)',
              color: 'var(--sp-text-on-dark)', fontSize: '0.95rem', fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s',
            }}
          >
            {loading ? '登录中...' : '登 录'}
          </button>

          {ssoEnabled && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', margin: '1rem 0' }}>
                <div style={{ flex: 1, height: 1, background: 'var(--sp-border-base)' }} />
                <span style={{ color: 'var(--sp-text-muted)', fontSize: '0.75rem' }}>或</span>
                <div style={{ flex: 1, height: 1, background: 'var(--sp-border-base)' }} />
              </div>
              <a href="/api/auth/sso/authorize" style={{ textDecoration: 'none' }}>
                <button
                  type="button"
                  style={{
                    width: '100%', padding: '0.75rem', borderRadius: 8,
                    border: '1px solid rgba(13, 148, 136,0.3)',
                    background: 'rgba(13, 148, 136,0.08)',
                    color: 'var(--sp-primary)', fontSize: '0.95rem', fontWeight: 600,
                    cursor: 'pointer', transition: 'all 0.2s',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                  }}
                >
                  <LogIn size={18} /> 单点登录 (SSO)
                </button>
              </a>
            </>
          )}
        </form>

        <p style={{ textAlign: 'center', color: 'var(--sp-text-secondary)', fontSize: '0.75rem', marginTop: '1.5rem' }}>
          默认账号: admin / admin123
        </p>
      </div>
    </div>
  );
}
