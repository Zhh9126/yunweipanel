import React, { useState, useEffect } from 'react';
import { Save, Database, Upload, HardDrive, Globe, Download, FolderOpen, Plus, Trash2 } from 'lucide-react';
import axios from 'axios';
import ServerSelector from '../components/ServerSelector';
import StepBar from '../components/ui/StepBar';

const API_URL = '/api';

const DEFAULT_SUGGESTIONS = ['/opt/service-panel/data', 'service_panel.db', 'config.yaml'];

export default function BackupManage() {
  const [step, setStep] = useState(0);
  const [config, setConfig] = useState({
    local_enabled: false, local_path: '',
    network_enabled: false, network_type: 'smb',
    network_path: '', network_username: '', network_password: '',
    interval_hours: 24, backup_entries: []
  });
  const [entries, setEntries] = useState([]);
  const [customEntry, setCustomEntry] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [serverId, setServerId] = useState(null);

  useEffect(() => {
    fetchBackupSettings();
  }, [serverId]);

  const reqParams = () => (serverId ? { server_id: serverId } : {});

  const fetchBackupSettings = async () => {
    try {
      const res = await axios.get(`${API_URL}/backup/settings`, { params: reqParams() });
      const data = res.data || {};
      setConfig(c => ({ ...c, ...data, backup_entries: data.backup_entries || [] }));
      const initEntries = (data.backup_entries && data.backup_entries.length)
        ? data.backup_entries
        : [...DEFAULT_SUGGESTIONS];
      setEntries(initEntries);
    } catch (e) {
      console.error('Failed to fetch backup settings:', e);
      setEntries([...DEFAULT_SUGGESTIONS]);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (entries.length === 0) {
      setMsg({ type: 'error', text: '请至少选择一个要备份的文件或目录' });
      setStep(0);
      return;
    }
    setSaving(true);
    setMsg({ type: '', text: '' });
    try {
      const payload = { ...config, backup_entries: entries };
      await axios.post(`${API_URL}/backup/settings`, payload, { params: reqParams() });
      setMsg({ type: 'success', text: '配置已保存' });
      setTimeout(() => setMsg({ type: '', text: '' }), 3000);
    } catch (e) {
      setMsg({ type: 'error', text: '保存失败: ' + (e.response?.data?.detail || e.message) });
    } finally {
      setSaving(false);
    }
  };

  const handleTrigger = async () => {
    const target = serverId ? `服务器 #${serverId}` : '本机';
    if (!confirm(`确定要在${target}上立即执行备份吗？`)) return;
    try {
      await axios.post(`${API_URL}/backup/run`, {}, { params: reqParams() });
      alert('备份任务执行成功');
    } catch (e) {
      alert('备份失败: ' + (e.response?.data?.detail || e.message));
    }
  };

  const handleRestore = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!confirm('恢复备份将会覆盖当前的数据库和配置文件，确认继续吗？')) return;
      const formData = new FormData();
      formData.append('file', file);
      try {
        const res = await axios.post(`${API_URL}/backup/restore`, formData);
        alert(res.data.message || '恢复成功');
        setTimeout(() => {
          window.location.reload();
        }, 2500);
      } catch (err) {
        alert('恢复失败: ' + (err.response?.data?.detail || err.message));
      }
    };
    input.click();
  };

  const toggleSuggestion = (path) => {
    setEntries(prev => prev.includes(path) ? prev.filter(p => p !== path) : [...prev, path]);
  };

  const addCustomEntry = () => {
    const v = customEntry.trim();
    if (!v) return;
    if (entries.includes(v)) {
      setCustomEntry('');
      return;
    }
    setEntries(prev => [...prev, v]);
    setCustomEntry('');
  };

  const removeEntry = (path) => {
    setEntries(prev => prev.filter(p => p !== path));
  };

  const labelStyle = { display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--sp-text-secondary)', fontWeight: 500 };
  const inputStyle = { width: '100%', background: 'var(--sp-input-bg)', border: '1px solid var(--sp-border-base)', borderRadius: '6px', padding: '0.5rem 0.75rem', color: 'var(--sp-text-primary)', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' };
  const sectionHeader = (title, icon) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '1rem 1.5rem', borderBottom: '1px solid var(--sp-border-base)', background: 'var(--sp-card-bg)', fontWeight: 600, color: 'var(--sp-text-primary)' }}>
      <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--sp-primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {icon}
      </div>
      {title}
    </div>
  );

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--sp-text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Database size={24} color="var(--sp-primary)" />
          平台配置备份
        </h1>
        <p style={{ margin: 0, color: 'var(--sp-text-muted)', fontSize: '0.9rem', flex: 1 }}>管理系统的配置与数据备份，支持本地与网络双重备份。</p>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)' }}>管理目标:</span>
          <ServerSelector value={serverId} onChange={setServerId} />
        </div>
      </div>

      <StepBar
        steps={['选择备份内容', '选择备份目标']}
        current={step}
        onStepClick={(i) => i <= step && setStep(i)}
      />

      <form onSubmit={handleSave}>
        {step === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden', boxShadow: 'var(--sp-shadow-card)' }}>
              <div style={{ padding: '1.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                  <FolderOpen size={18} color="var(--sp-primary)" />
                  <strong style={{ color: 'var(--sp-text-primary)' }}>选择要备份的文件 / 目录</strong>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--sp-text-muted)', margin: '0 0 1rem' }}>
                  勾选需要纳入备份的内容（可多选）；留空则执行备份时会提示「请先选择要备份的文件/目录」。
                </p>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                  {DEFAULT_SUGGESTIONS.map(s => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => toggleSuggestion(s)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                        padding: '0.45rem 0.85rem', borderRadius: 999,
                        fontSize: '0.82rem', cursor: 'pointer',
                        border: entries.includes(s) ? '1px solid var(--sp-primary)' : '1px solid var(--sp-border-base)',
                        background: entries.includes(s) ? 'var(--sp-primary-light)' : 'transparent',
                        color: entries.includes(s) ? 'var(--sp-primary)' : 'var(--sp-text-muted)',
                      }}
                    >
                      {entries.includes(s) ? <Database size={14} /> : <Plus size={14} />}
                      {s}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
                  <input
                    className="form-control"
                    placeholder="自定义文件或目录绝对路径，如 /opt/service-panel/data"
                    value={customEntry}
                    onChange={e => setCustomEntry(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomEntry(); } }}
                    style={inputStyle}
                  />
                  <button type="button" className="btn btn-outline" onClick={addCustomEntry} style={{ whiteSpace: 'nowrap' }}>
                    <Plus size={14} /> 添加
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {entries.length === 0 ? (
                    <p style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', textAlign: 'center', padding: '1rem' }}>
                      尚未选择任何备份项
                    </p>
                  ) : (
                    entries.map(p => (
                      <div key={p} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.85rem', borderRadius: 8, background: 'var(--sp-page-bg)', border: '1px solid var(--sp-border-base)' }}>
                        <Database size={15} color="var(--sp-primary)" />
                        <span style={{ flex: 1, fontSize: '0.85rem', wordBreak: 'break-all', color: 'var(--sp-text-primary)' }}>{p}</span>
                        <button type="button" onClick={() => removeEntry(p)} style={{ background: 'transparent', border: 'none', color: 'var(--sp-error)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-primary" onClick={() => setStep(1)} disabled={entries.length === 0}>
                下一步：选择备份目标
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '0' }}>

              {/* Local Backup Section */}
              <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden', height: '100%', boxShadow: 'var(--sp-shadow-card)' }}>
                {sectionHeader('本地备份', <HardDrive size={18} color="var(--sp-error)" />)}
                <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                  <label style={{ ...labelStyle, marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={config.local_enabled}
                      onChange={e => setConfig(p => ({ ...p, local_enabled: e.target.checked }))}
                      style={{ width: 16, height: 16, accentColor: 'var(--sp-primary)' }} />
                    启用本地备份
                  </label>

                  <div>
                    <label style={labelStyle}>本地存储路径</label>
                    <input type="text" value={config.local_path} onChange={e => setConfig(p => ({ ...p, local_path: e.target.value }))} style={inputStyle} placeholder="/opt/backups" />
                    <p style={{ margin: '0.4rem 0 0', fontSize: '0.8rem', color: 'var(--sp-text-muted)' }}>系统将会把备份归档(.zip)文件存放在运行本平台的服务器指定的本地目录内。</p>
                  </div>
                </div>
              </div>

              {/* Network Backup Section */}
              <div style={{ background: 'var(--sp-card-bg)', borderRadius: 12, border: '1px solid var(--sp-border-base)', overflow: 'hidden', height: '100%', boxShadow: 'var(--sp-shadow-card)' }}>
                {sectionHeader('网络备份', <Globe size={18} color="var(--sp-primary)" />)}
                <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                  <label style={{ ...labelStyle, marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={config.network_enabled}
                      onChange={e => setConfig(p => ({ ...p, network_enabled: e.target.checked }))}
                      style={{ width: 16, height: 16, accentColor: 'var(--sp-primary)' }} />
                    启用网络备份
                  </label>

                  <div style={{ display: 'flex', gap: '1rem' }}>
                    <div style={{ width: '120px' }}>
                      <label style={labelStyle}>网络类型</label>
                      <select value={config.network_type} onChange={e => setConfig(p => ({ ...p, network_type: e.target.value }))} style={{ ...inputStyle, padding: '0.6rem' }}>
                        <option value="smb">SMB 共享</option>
                        <option value="webdav">WebDAV</option>
                      </select>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>目标 URL / UNC</label>
                      <input type="text" value={config.network_path} onChange={e => setConfig(p => ({ ...p, network_path: e.target.value }))} style={inputStyle} placeholder={config.network_type === 'webdav' ? "https://dav.example.com/backup" : "\\\\192.168.1.100\\backup"} />
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '1rem' }}>
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>认证账号 (可选)</label>
                      <input type="text" value={config.network_username} onChange={e => setConfig(p => ({ ...p, network_username: e.target.value }))} style={inputStyle} placeholder="账号" autoComplete="off" />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>认证密码 (可选)</label>
                      <input type={showPwd ? 'text' : 'password'} value={config.network_password} onChange={e => setConfig(p => ({ ...p, network_password: e.target.value }))} style={inputStyle} placeholder="密码" autoComplete="off" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <button type="button" className="btn btn-outline" onClick={() => setStep(0)} style={{ alignSelf: 'flex-start' }}>
              上一步
            </button>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', background: 'var(--sp-card-bg)', padding: '1.25rem 1.5rem', borderRadius: 12, border: '1px solid var(--sp-border-base)', boxShadow: 'var(--sp-shadow-card)', marginTop: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)' }}>全局定时备份间隔</span>
            <input type="number" value={config.interval_hours} onChange={e => setConfig(p => ({ ...p, interval_hours: parseInt(e.target.value) || 1 }))} style={{ ...inputStyle, width: 70, padding: '0.3rem 0.5rem', textAlign: 'center' }} min="1" />
            <span style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)' }}>小时</span>
          </div>

          <div style={{ width: '1px', height: '24px', background: 'var(--sp-border-base)', margin: '0 0.5rem' }}></div>

          <button type="submit" className="btn btn-primary" disabled={saving}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem', padding: '0.5rem 1rem' }}>
            <Save size={16} /> {saving ? '保存中...' : '保存配置'}
          </button>

          <button type="button" className="btn btn-outline" onClick={handleTrigger} disabled={entries.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem', padding: '0.5rem 1rem' }}>
            <Database size={16} /> 立即备份
          </button>
          <button type="button" className="btn btn-outline" onClick={handleRestore} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem', padding: '0.5rem 1rem' }}>
            <Upload size={16} /> 本地上传恢复
          </button>

          {msg.text && (
            <span style={{ fontSize: '0.85rem', color: msg.type === 'success' ? 'var(--sp-success)' : 'var(--sp-error)', fontWeight: 500, marginLeft: 'auto' }}>
              {msg.text}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
