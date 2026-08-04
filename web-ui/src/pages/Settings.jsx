import React, { useState, useEffect } from 'react';
import { Save, Bot, KeyRound, Shield, Eye, EyeOff, Lock, Globe, Cpu, LogIn, FolderOpen, X, ArrowUp, RefreshCw, Folder, Trash2, Plus } from 'lucide-react';
import axios from 'axios';

const API_URL = '/api';

const inputStyle = {
  width: '100%', padding: '0.65rem 0.9rem', fontSize: '0.85rem',
  background: 'var(--sp-input-bg)', border: '1px solid var(--sp-border-base)',
  borderRadius: 8, color: 'var(--sp-text-primary)', outline: 'none', transition: 'all 0.2s',
  boxSizing: 'border-box',
};

const labelStyle = {
  display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--sp-text-muted)',
  marginBottom: '0.4rem', letterSpacing: '0.02em',
};

const sectionHeader = () => ({
  display: 'flex', alignItems: 'center', gap: '0.6rem',
  marginBottom: '1.5rem', paddingBottom: '0.8rem',
  borderBottom: '1px solid var(--sp-border-base)',
  fontSize: '1rem', fontWeight: 600, color: 'var(--sp-text-primary)',
});

function PwdInput({ value, onChange, placeholder, field, showPwd, onTogglePwd }) {
  return (
    <div style={{ position: 'relative' }}>
      <input
        type={showPwd[field] ? 'text' : 'password'} value={value} onChange={onChange} placeholder={placeholder}
        style={{ ...inputStyle, paddingRight: '2.5rem' }}
      />
      <button type="button" onClick={() => onTogglePwd(field)}
        style={{ position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)',
          background: 'none', border: 'none', color: 'var(--sp-text-muted)', cursor: 'pointer', padding: 0, display: 'flex' }}>
        {showPwd[field] ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}


function PathSelectorModal({ isOpen, onClose, onSelect, initialPath, defaultUsername, defaultPassword }) {
  const [currentPath, setCurrentPath] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showCreds, setShowCreds] = useState(false);
  const [dirs, setDirs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setCurrentPath(initialPath || '');
      setUsername(defaultUsername || '');
      setPassword(defaultPassword || '');
      const isSmb = initialPath?.startsWith('\\\\') || initialPath?.startsWith('//') || initialPath?.startsWith('smb://');
      setShowCreds(isSmb);
      setDirs([]);
      setErrorMsg('');
    }
  }, [isOpen, initialPath, defaultUsername, defaultPassword]);

  const fetchDirs = async (pathToFetch) => {
    if (!pathToFetch) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await axios.post(`${API_URL}/system/fs/browse`, {
        path: pathToFetch,
        username,
        password
      });
      if (res.data.error) {
        setErrorMsg(res.data.error);
        setDirs([]);
      } else {
        setDirs(res.data.directories || []);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || err.message);
      setDirs([]);
    } finally {
      setLoading(false);
    }
  };

  const handleGo = () => {
    const isSmb = currentPath?.startsWith('\\\\') || currentPath?.startsWith('//') || currentPath?.startsWith('smb://');
    if (isSmb && !showCreds) setShowCreds(true);
    fetchDirs(currentPath);
  };

  const handleDirClick = (dir) => {
    let nextPath = currentPath;
    if (nextPath.endsWith('\\\\') || nextPath.endsWith('/')) {
      nextPath += dir;
    } else {
      nextPath += (nextPath.includes('\\\\') ? '\\\\' : '/') + dir;
    }
    setCurrentPath(nextPath);
    fetchDirs(nextPath);
  };

  const handleUp = () => {
    const sep = currentPath.includes('\\\\') ? '\\\\' : '/';
    let parts = currentPath.split(sep).filter(Boolean);
    if (parts.length <= 1) return; // Cannot go up further than root/share
    
    // For UNC paths like \\\\ip\\share\\dir, splitting gives ['ip', 'share', 'dir']. Going up means dropping 'dir'
    parts.pop();
    const nextPath = (currentPath.startsWith('\\\\') || currentPath.startsWith('//') ? sep + sep : (currentPath.startsWith('/') ? '/' : '')) + parts.join(sep);
    setCurrentPath(nextPath);
    fetchDirs(nextPath);
  };

  if (!isOpen) return null;

  return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42,0.45)', backdropFilter: 'blur(4px)' }}>
      <div style={{ width: 600, background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: 'var(--sp-shadow-modal)' }}>
        
        <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid var(--sp-border-base)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--sp-text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FolderOpen size={20} color="var(--sp-primary)" />
            选择工作空间目录
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--sp-text-muted)', cursor: 'pointer', display: 'flex' }}><X size={20} /></button>
        </div>

        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', flex: 1 }}>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button onClick={handleUp} className="btn btn-outline" style={{ padding: '0.5rem 0.75rem' }} title="上一级">
              <ArrowUp size={16} />
            </button>
            <input 
              type="text" 
              value={currentPath} 
              onChange={e => setCurrentPath(e.target.value)} 
              placeholder="输入本地绝对路径，或 SMB UNC 路径 (例如 \\192.168.1.100)"
              style={{ ...inputStyle, flex: 1 }}
              onKeyDown={e => e.key === 'Enter' && handleGo()}
            />
            <button onClick={handleGo} className="btn btn-primary" style={{ padding: '0.5rem 1rem' }}>浏览</button>
          </div>

          {(showCreds || currentPath.startsWith('\\\\') || currentPath.startsWith('//') || currentPath.startsWith('smb://')) && (
            <div style={{ background: 'var(--sp-page-bg)', padding: '1rem', borderRadius: 8, border: '1px solid var(--sp-border-base)', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', fontWeight: 500, marginBottom: '0.2rem' }}>SMB 身份验证 (若无需验证可留空)</div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>账号</label>
                  <input type="text" value={username} onChange={e => setUsername(e.target.value)} style={inputStyle} placeholder="SMB 账号" />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>密码</label>
                  <input type="password" value={password} onChange={e => setPassword(e.target.value)} style={inputStyle} placeholder="SMB 密码" />
                </div>
              </div>
            </div>
          )}

          <div style={{ flex: 1, minHeight: 250, maxHeight: 350, background: 'var(--sp-page-bg)', borderRadius: 8, border: '1px solid var(--sp-border-base)', overflowY: 'auto', padding: '0.5rem' }}>
            {loading ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--sp-text-muted)', gap: '0.5rem' }}>
                <RefreshCw size={16} className="spin" /> 加载目录中...
              </div>
            ) : errorMsg ? (
              <div style={{ color: 'var(--sp-error)', padding: '1rem', fontSize: '0.9rem', textAlign: 'center' }}>
                访问失败: {errorMsg}
              </div>
            ) : dirs.length === 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--sp-text-muted)', fontSize: '0.9rem' }}>
                没有找到子目录，或请先输入有效路径并点击浏览
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {dirs.map(d => (
                  <div key={d} onClick={() => handleDirClick(d)}
                    style={{ padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', borderRadius: 6, color: 'var(--sp-border-base)', fontSize: '0.9rem', transition: 'background 0.15s' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--sp-primary-light)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <Folder size={16} color="var(--sp-primary)" />
                    {d}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--sp-border-base)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--sp-page-bg)' }}>
          <button onClick={onClose} className="btn btn-outline" style={{ padding: '0.5rem 1.25rem' }}>取消</button>
          <button 
            onClick={() => onSelect(currentPath, username, password)} 
            className="btn btn-primary" 
            style={{ padding: '0.5rem 1.25rem', background: 'var(--sp-primary)', borderColor: 'var(--sp-primary)' }}
            disabled={!currentPath}
          >
            确认选择此路径
          </button>
        </div>
      </div>
    </div>
  );
}


function Settings() {
  const [settings, setSettings] = useState({
    llm_base_url: 'https://api.openai.com/v1',
    llm_api_key: '',
    llm_model: 'gpt-4o-mini',
    sso_enabled: 'false',
    sso_endpoint: '',
    sso_client_id: '',
    sso_client_secret: '',
    sso_redirect_uri: '',
    platform_ip: '',
    mobile_workspace_dir: '',
    smb_username: '',
    smb_password: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [ghMsg, setGhMsg] = useState({ type: '', text: '' });
  const [ghTesting, setGhTesting] = useState(false);

  const [pwdForm, setPwdForm] = useState({ old_password: '', new_password: '', confirm_password: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMsg, setPwdMsg] = useState({ type: '', text: '' });
  const [showPwd, setShowPwd] = useState({ old: false, new: false, confirm: false, api_key: false, sso_secret: false });

  const togglePwd = (field) => setShowPwd(p => ({ ...p, [field]: !p[field] }));
  const [pathModalOpen, setPathModalOpen] = useState(false);

  useEffect(() => { fetchSettings(); }, []);

  const fetchSettings = async () => {
    try {
      const res = await axios.get(`${API_URL}/system/settings`);
      setSettings(prev => {
        const next = { ...prev };
        res.data.forEach(item => {
          if (next[item.key] !== undefined) next[item.key] = item.value;
        });
        return next;
      });
    } catch (error) {
      console.error('Failed to fetch settings:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage({ type: '', text: '' });
    try {
      await Promise.all(
        Object.entries(settings).map(([key, value]) =>
          axios.post(`${API_URL}/system/settings`, { key, value })
        )
      );
      setMessage({ type: 'success', text: '保存成功' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch (error) {
      setMessage({ type: 'error', text: `保存失败: ${error.message}` });
    } finally {
      setSaving(false);
    }
  };

  const handlePwdChange = async (e) => {
    e.preventDefault();
    setPwdMsg({ type: '', text: '' });
    if (!pwdForm.old_password || !pwdForm.new_password) { setPwdMsg({ type: 'error', text: '请填写完整' }); return; }
    if (pwdForm.new_password.length < 6) { setPwdMsg({ type: 'error', text: '新密码至少6位' }); return; }
    if (pwdForm.new_password !== pwdForm.confirm_password) { setPwdMsg({ type: 'error', text: '两次输入的新密码不一致' }); return; }
    setPwdSaving(true);
    try {
      await axios.post(`${API_URL}/auth/change-password`, { old_password: pwdForm.old_password, new_password: pwdForm.new_password });
      setPwdMsg({ type: 'success', text: '密码修改成功' });
      setPwdForm({ old_password: '', new_password: '', confirm_password: '' });
      setTimeout(() => setPwdMsg({ type: '', text: '' }), 3000);
    } catch (error) {
      setPwdMsg({ type: 'error', text: error.response?.data?.detail || '修改失败' });
    } finally {
      setPwdSaving(false);
    }
  };

  if (loading) return <div style={{ padding: '2rem', color: 'var(--sp-text-muted)' }}>加载中...</div>;

  return (
    <div style={{ padding: '1.5rem', overflow: 'auto' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: 720 }}>
        <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden' }}>
          <div style={sectionHeader()}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(13, 148, 136,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Bot size={18} color="var(--sp-primary)" />
            </div>
            AI 排障引擎
          </div>
          <form onSubmit={handleSave} style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label style={labelStyle}><Globe size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />API Base URL</label>
              <input type="text" name="llm_base_url" value={settings.llm_base_url}
                onChange={e => setSettings(p => ({ ...p, llm_base_url: e.target.value }))}
                style={inputStyle} placeholder="https://api.openai.com/v1" />
            </div>
            <div>
              <label style={labelStyle}><Lock size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />API Key</label>
              <div style={{ position: 'relative' }}>
                <input type={showPwd.api_key ? 'text' : 'password'} name="llm_api_key" value={settings.llm_api_key}
                  onChange={e => setSettings(p => ({ ...p, llm_api_key: e.target.value }))}
                  style={{ ...inputStyle, paddingRight: '2.5rem' }} placeholder="sk-..." />
                <button type="button" onClick={() => togglePwd('api_key')}
                  style={{ position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', color: 'var(--sp-text-muted)', cursor: 'pointer', padding: 0, display: 'flex' }}>
                  {showPwd.api_key ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>服务端加密存储，不会明文保存</div>
            </div>
            <div>
              <label style={labelStyle}><Cpu size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />Model</label>
              <input type="text" name="llm_model" value={settings.llm_model}
                onChange={e => setSettings(p => ({ ...p, llm_model: e.target.value }))}
                style={inputStyle} placeholder="gpt-4o-mini" />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingTop: '0.3rem' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <Save size={15} /> {saving ? '保存中...' : '保存配置'}
              </button>
              {message.text && (
                <span style={{ fontSize: '0.8rem', color: message.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500 }}>
                  {message.text}
                </span>
              )}
            </div>
          </form>
        </div>

        <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden' }}>
          <div style={sectionHeader()}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <LogIn size={18} color="var(--sp-success)" />
            </div>
            单点登录 (SSO)
          </div>
          <form onSubmit={handleSave} style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <label style={{ ...labelStyle, marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={settings.sso_enabled === 'true'}
                  onChange={e => setSettings(p => ({ ...p, sso_enabled: e.target.checked ? 'true' : 'false' }))}
                  style={{ width: 16, height: 16, accentColor: 'var(--sp-primary)' }} />
                启用 SSO 单点登录
              </label>
            </div>
            <div>
              <label style={labelStyle}><Globe size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />SSO 服务地址</label>
              <input type="text" value={settings.sso_endpoint}
                onChange={e => setSettings(p => ({ ...p, sso_endpoint: e.target.value }))}
                style={inputStyle} placeholder="http://<sso-server-host>:8008" />
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>Casdoor / OAuth2 服务端地址</div>
            </div>
            <div>
              <label style={labelStyle}><Globe size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />回调地址（本系统外部访问地址）</label>
              <input type="text" value={settings.sso_redirect_uri}
                onChange={e => setSettings(p => ({ ...p, sso_redirect_uri: e.target.value }))}
                style={inputStyle} placeholder="http://<panel-public-host>:8089" />
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>智能运维管理系统的外部可访问地址，回调 URI 将自动拼接 /api/auth/sso/callback。留空则从请求中自动推断</div>
            </div>
            <div>
              <label style={labelStyle}>Client ID</label>
              <input type="text" value={settings.sso_client_id}
                onChange={e => setSettings(p => ({ ...p, sso_client_id: e.target.value }))}
                style={inputStyle} placeholder="115b3ddff63f3bb060da" />
            </div>
            <div>
              <label style={labelStyle}><Lock size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />Client Secret</label>
              <div style={{ position: 'relative' }}>
                <input type={showPwd.sso_secret ? 'text' : 'password'} value={settings.sso_client_secret}
                  onChange={e => setSettings(p => ({ ...p, sso_client_secret: e.target.value }))}
                  style={{ ...inputStyle, paddingRight: '2.5rem' }} placeholder="503aaf4f8d586ca36ec62bc323d4757f04cbd085" />
                <button type="button" onClick={() => togglePwd('sso_secret')}
                  style={{ position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', color: 'var(--sp-text-muted)', cursor: 'pointer', padding: 0, display: 'flex' }}>
                  {showPwd.sso_secret ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>服务端加密存储</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingTop: '0.3rem' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <Save size={15} /> {saving ? '保存中...' : '保存配置'}
              </button>
              {message.text && (
                <span style={{ fontSize: '0.8rem', color: message.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500 }}>
                  {message.text}
                </span>
              )}
            </div>
          </form>
        </div>

        <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden' }}>
          <div style={sectionHeader()}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(13, 148, 136,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Globe size={18} color="var(--sp-primary-hover)" />
            </div>
            平台与移动端配置
          </div>
          <form onSubmit={handleSave} style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label style={labelStyle}>平台公网 IP / 域名</label>
              <input type="text" value={settings.platform_ip || ''}
                onChange={e => setSettings(p => ({ ...p, platform_ip: e.target.value }))}
                style={inputStyle} placeholder="192.168.1.100 或 my-platform.com" />
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>配置后，一键跳转等功能将优先使用此地址而非 localhost。</div>
            </div>
            <div>
              <label style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between' }}>
                <span>移动端/客户端工作空间路径 (含SMB存储)</span>
              </label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input type="text" value={settings.mobile_workspace_dir || ''}
                  onChange={e => setSettings(p => ({ ...p, mobile_workspace_dir: e.target.value }))}
                  style={{ ...inputStyle, flex: 1 }} placeholder="例如: D:\\xiangmu 或 \\\\192.168.1.100\\share" />
                <button type="button" onClick={() => setPathModalOpen(true)} className="btn btn-outline" style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '0.5rem 1rem' }}>
                  <FolderOpen size={16} /> 浏览
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>可以填写本地绝对路径，或者 SMB 存储的 UNC 路径。点击“浏览”可进行目录拾取及配置 SMB 凭证。</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingTop: '0.3rem' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <Save size={15} /> {saving ? '保存中...' : '保存配置'}
              </button>
              {message.text && (
                <span style={{ fontSize: '0.8rem', color: message.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500 }}>
                  {message.text}
                </span>
              )}
            </div>
          </form>
        </div>

        <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden' }}>
          <div style={sectionHeader()}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(239,68,68,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <RefreshCw size={18} color="var(--sp-error)" />
            </div>
            GitHub 加速代理
          </div>
          <form onSubmit={handleSave} style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label style={labelStyle}>代理节点池</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.5rem' }}>
                {(() => {
                  const defaultList = ["https://gh-proxy.org", "https://hk.gh-proxy.org", "https://cdn.gh-proxy.org", "https://edgeone.gh-proxy.org", "https://gh-proxy.com"];
                  let list = settings.github_proxies ? settings.github_proxies.split(',').map(s => s.trim()).filter(Boolean) : [];
                  if (list.length === 0) list = defaultList;
                  return list.map((proxy, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: '0.5rem' }}>
                      <input type="text" value={proxy} 
                        onChange={e => {
                          const newList = [...list];
                          newList[idx] = e.target.value;
                          setSettings(p => ({ ...p, github_proxies: newList.join(',') }));
                        }}
                        style={{ ...inputStyle, flex: 1 }} 
                      />
                      <button type="button" onClick={() => {
                        const newList = list.filter((_, i) => i !== idx);
                        // If all are deleted, we save " " (a space) to let backend know it's intentionally empty,
                        // otherwise if it's empty string, backend falls back to default. But backend currently falls back if empty anyway.
                        // Let's just use empty string, which will cause it to show defaults again.
                        setSettings(p => ({ ...p, github_proxies: newList.join(',') }));
                      }} className="btn btn-outline" style={{ padding: '0.5rem', color: 'var(--sp-error)', borderColor: 'rgba(239,68,68,0.2)', display: 'flex' }}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ));
                })()}
                <button type="button" onClick={() => {
                   const currentList = settings.github_proxies ? settings.github_proxies.split(',').map(s => s.trim()).filter(Boolean) : ["https://gh-proxy.org", "https://hk.gh-proxy.org", "https://cdn.gh-proxy.org", "https://edgeone.gh-proxy.org", "https://gh-proxy.com"];
                   setSettings(p => ({ ...p, github_proxies: [...currentList, 'https://'].join(',') }));
                }} className="btn btn-outline" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.5rem', borderStyle: 'dashed', marginTop: '0.2rem' }}>
                  <Plus size={16} /> 添加代理节点
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>
                系统打包或下载时，会自动从该池中测试并挑选最快的可用节点。如果不填则使用系统内置的默认节点池。
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingTop: '0.3rem' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <Save size={15} /> {saving ? '保存中...' : '保存配置'}
              </button>
              <button type="button" onClick={async () => {
                setGhTesting(true);
                setGhMsg({ type: '', text: '' });
                try {
                    const res = await axios.post('/api/system/github-proxy/check');
                    setGhMsg({ type: 'success', text: `测试完成，当前最快节点: ${res.data.active || '无可用'}` });
                } catch (e) {
                    setGhMsg({ type: 'error', text: '节点测速失败' });
                } finally {
                    setGhTesting(false);
                }
              }} className="btn btn-outline" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }} disabled={ghTesting}>
                <RefreshCw size={15} className={ghTesting ? 'spin' : ''} /> {ghTesting ? '测速中...' : '测速挑选'}
              </button>
              {ghMsg.text && (
                <span style={{ fontSize: '0.8rem', color: ghMsg.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500 }}>
                  {ghMsg.text}
                </span>
              )}
            </div>
          </form>
        </div>

        <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden' }}>
          <div style={sectionHeader()}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(234,179,8,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <KeyRound size={18} color="var(--sp-warning)" />
            </div>
            修改登录密码
          </div>
          <form onSubmit={handlePwdChange} style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label style={labelStyle}>当前密码</label>
              <PwdInput value={pwdForm.old_password} onChange={e => setPwdForm({ ...pwdForm, old_password: e.target.value })} placeholder="输入当前密码" field="old" showPwd={showPwd} onTogglePwd={togglePwd} />
            </div>
            <div>
              <label style={labelStyle}>新密码</label>
              <PwdInput value={pwdForm.new_password} onChange={e => setPwdForm({ ...pwdForm, new_password: e.target.value })} placeholder="至少6位" field="new" showPwd={showPwd} onTogglePwd={togglePwd} />
            </div>
            <div>
              <label style={labelStyle}>确认新密码</label>
              <PwdInput value={pwdForm.confirm_password} onChange={e => setPwdForm({ ...pwdForm, confirm_password: e.target.value })} placeholder="再次输入新密码" field="confirm" showPwd={showPwd} onTogglePwd={togglePwd} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingTop: '0.3rem' }}>
              <button type="submit" className="btn btn-primary" disabled={pwdSaving}
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <Shield size={15} /> {pwdSaving ? '修改中...' : '修改密码'}
              </button>
              {pwdMsg.text && (
                <span style={{ fontSize: '0.8rem', color: pwdMsg.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500 }}>
                  {pwdMsg.text}
                </span>
              )}
            </div>
          </form>
        </div>
        <PathSelectorModal 
          isOpen={pathModalOpen} 
          onClose={() => setPathModalOpen(false)} 
          initialPath={settings.mobile_workspace_dir}
          defaultUsername={settings.smb_username}
          defaultPassword={settings.smb_password}
          onSelect={(path, uname, pwd) => {
            setSettings(p => ({ ...p, mobile_workspace_dir: path, smb_username: uname, smb_password: pwd }));
            setPathModalOpen(false);
          }}
        />
      </div>
    </div>
  );
}

export default Settings;
