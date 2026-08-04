import React, { useState, useEffect } from 'react';
import { ShieldAlert, Ban, Plus, Trash2, RefreshCw, Bot, Save } from 'lucide-react';
import axios from 'axios';

const API_URL = '/api';

const inputStyle = {
  width: '100%', padding: '0.65rem 0.9rem', fontSize: '0.85rem',
  background: 'var(--sp-bg-secondary)', border: '1px solid var(--sp-border-base)',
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

export default function SecurityTab() {
  const [secSettings, setSecSettings] = useState({
    security_captcha_threshold: 3,
    security_ban_threshold: 5,
    security_ban_minutes: 15,
  });
  const [secSaving, setSecSaving] = useState(false);
  const [secMsg, setSecMsg] = useState({ type: '', text: '' });

  const [bans, setBans] = useState([]);
  const [newBanIp, setNewBanIp] = useState('');
  const [newBanReason, setNewBanReason] = useState('');
  const [banMsg, setBanMsg] = useState({ type: '', text: '' });

  useEffect(() => {
    fetchSettings();
    fetchBans();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await axios.get(`${API_URL}/system/settings`);
      setSecSettings(prev => {
        const next = { ...prev };
        res.data.forEach(item => {
          if (next[item.key] !== undefined) next[item.key] = item.value;
        });
        return next;
      });
    } catch (e) {}
  };

  const fetchBans = async () => {
    try {
      const res = await axios.get(`${API_URL}/security/bans`);
      setBans(res.data.bans || []);
    } catch (e) {}
  };

  const handleSecSave = async (e) => {
    e.preventDefault();
    setSecSaving(true);
    setSecMsg({ type: '', text: '' });
    try {
      await Promise.all(
        Object.entries(secSettings).map(([key, value]) =>
          axios.post(`${API_URL}/system/settings`, { key, value: Number(value) })
        )
      );
      setSecMsg({ type: 'success', text: '保存成功' });
      setTimeout(() => setSecMsg({ type: '', text: '' }), 3000);
    } catch (error) {
      setSecMsg({ type: 'error', text: `保存失败: ${error.message}` });
    } finally {
      setSecSaving(false);
    }
  };

  const handleAddBan = async () => {
    if (!newBanIp.trim()) return;
    try {
      await axios.post(`${API_URL}/security/bans`, { ip: newBanIp.trim(), reason: newBanReason.trim() || '手动封禁' });
      setNewBanIp(''); setNewBanReason('');
      setBanMsg({ type: 'success', text: 'IP已封禁' });
      setTimeout(() => setBanMsg({ type: '', text: '' }), 3000);
      fetchBans();
    } catch (e) {
      setBanMsg({ type: 'error', text: e.response?.data?.detail || '封禁失败' });
    }
  };

  const handleDeleteBan = async (id) => {
    try { await axios.delete(`${API_URL}/security/bans/${id}`); fetchBans(); } catch (e) {}
  };

  const handleAiCheck = async () => {
    try {
      await axios.post(`${API_URL}/security/ai-check`);
      setBanMsg({ type: 'success', text: 'AI检测完成' });
      setTimeout(() => setBanMsg({ type: '', text: '' }), 3000);
      fetchBans();
    } catch (e) {
      setBanMsg({ type: 'error', text: 'AI检测失败' });
    }
  };

  return (
    <div style={{ padding: '1.5rem', overflow: 'auto' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: 720 }}>
        <div style={{ background: 'var(--sp-bg-secondary)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden' }}>
          <div style={sectionHeader()}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(239,68,68,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ShieldAlert size={18} color="var(--sp-error)" />
            </div>
            安全防护配置
          </div>
          <form onSubmit={handleSecSave} style={{ padding: '0 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label style={labelStyle}>验证码触发次数（同一IP连续失败次数）</label>
              <input type="number" min={1} max={20} value={secSettings.security_captcha_threshold}
                onChange={e => setSecSettings(p => ({ ...p, security_captcha_threshold: e.target.value }))}
                style={inputStyle} />
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>同一IP连续登录失败达到此次数后需要输入验证码</div>
            </div>
            <div>
              <label style={labelStyle}>IP封禁触发次数</label>
              <input type="number" min={1} max={50} value={secSettings.security_ban_threshold}
                onChange={e => setSecSettings(p => ({ ...p, security_ban_threshold: e.target.value }))}
                style={inputStyle} />
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>同一IP连续登录失败达到此次数后自动封禁</div>
            </div>
            <div>
              <label style={labelStyle}>封禁时长（分钟）</label>
              <input type="number" min={1} max={1440} value={secSettings.security_ban_minutes}
                onChange={e => setSecSettings(p => ({ ...p, security_ban_minutes: e.target.value }))}
                style={inputStyle} />
              <div style={{ fontSize: '0.72rem', color: 'var(--sp-text-secondary)', marginTop: '0.3rem' }}>IP被封禁后的持续时间，0为永久封禁</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingTop: '0.3rem' }}>
              <button type="submit" className="btn btn-primary" disabled={secSaving}
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <Save size={15} /> {secSaving ? '保存中...' : '保存配置'}
              </button>
              {secMsg.text && (
                <span style={{ fontSize: '0.8rem', color: secMsg.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500 }}>
                  {secMsg.text}
                </span>
              )}
            </div>
          </form>
        </div>

        <div style={{ background: 'var(--sp-bg-secondary)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden' }}>
          <div style={sectionHeader()}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(249,115,22,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Ban size={18} color="var(--sp-warning)" />
            </div>
            IP 封禁管理
          </div>
          <div style={{ padding: '0 1.5rem 1.5rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <input type="text" placeholder="IP地址" value={newBanIp}
                onChange={e => setNewBanIp(e.target.value)}
                style={{ ...inputStyle, flex: 1 }} />
              <input type="text" placeholder="封禁原因" value={newBanReason}
                onChange={e => setNewBanReason(e.target.value)}
                style={{ ...inputStyle, flex: 2 }} />
              <button onClick={handleAddBan} className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem', whiteSpace: 'nowrap', padding: '0.5rem 0.8rem' }}>
                <Plus size={14} /> 封禁
              </button>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <button onClick={fetchBans} className="btn btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.78rem' }}>
                <RefreshCw size={13} /> 刷新
              </button>
              <button onClick={handleAiCheck} className="btn btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.78rem' }}>
                <Bot size={13} /> AI检测恶意IP
              </button>
              {banMsg.text && (
                <span style={{ fontSize: '0.78rem', color: banMsg.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500, display: 'flex', alignItems: 'center' }}>
                  {banMsg.text}
                </span>
              )}
            </div>
            <div style={{ maxHeight: 300, overflow: 'auto', borderRadius: 8, border: '1px solid var(--sp-border-base)' }}>
              {bans.length === 0 ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--sp-text-muted)', fontSize: '0.8rem' }}>暂无封禁记录</div>
              ) : bans.map(ban => (
                <div key={ban.id} style={{
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  padding: '0.5rem 0.7rem', borderBottom: '1px solid var(--sp-border-base)',
                  background: ban.expired ? 'var(--sp-border-base)' : 'rgba(239,68,68,0.03)',
                }}>
                  <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--sp-text-primary)', minWidth: 120 }}>{ban.ip}</span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--sp-text-muted)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ban.reason || '-'}</span>
                  <span style={{ fontSize: '0.68rem', color: ban.expired ? 'var(--sp-text-muted)' : 'var(--sp-error)', fontWeight: 500 }}>
                    {ban.expired ? '已过期' : ban.auto_banned ? 'AI封禁' : '手动封禁'}
                  </span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--sp-text-muted)' }}>{ban.banned_by}</span>
                  <button onClick={() => handleDeleteBan(ban.id)} title="解封"
                    style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 4, padding: '0.15rem 0.4rem', cursor: 'pointer', color: 'var(--sp-success)', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Trash2 size={10} /> 解封
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}