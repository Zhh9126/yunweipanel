import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Plus, Pencil, Trash2, X, Save, Bot, Power, ListChecks, AlertCircle } from 'lucide-react';

const API_URL = '/api';

const ACTION_LABELS = {
  none: '仅回复',
  system_metrics: '采集系统指标',
  basic_patrol: '基础巡检',
  execute_command: '执行命令',
};

const EMPTY_FORM = {
  id: null,
  name: '',
  keywords: '',
  enabled: true,
  reply: '',
  action_type: 'none',
  command: '',
};

export default function AIRuleManage() {
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');

  const fetchRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/ai/rules`);
      setRules(res.data || []);
    } catch (e) {
      setError('加载规则失败: ' + (e.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchRules(); }, [fetchRules]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setError('');
    setDrawerOpen(true);
  };

  const openEdit = (rule) => {
    setForm({
      id: rule.id,
      name: rule.name,
      keywords: (rule.keywords || []).join(', '),
      enabled: !!rule.enabled,
      reply: rule.reply || '',
      action_type: rule.action_type || 'none',
      command: rule.command || '',
    });
    setError('');
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('请填写规则名称');
      return;
    }
    if (!form.reply.trim()) {
      setError('请填写回复内容');
      return;
    }
    if (form.action_type === 'execute_command' && !form.command.trim()) {
      setError('执行命令类型的规则必须填写要执行的命令内容');
      return;
    }
    setSaving(true);
    setError('');
    const keywords = form.keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    const payload = {
      name: form.name.trim(),
      keywords,
      enabled: form.enabled,
      reply: form.reply,
      action_type: form.action_type,
      command: form.command,
    };
    try {
      if (form.id) {
        await axios.put(`${API_URL}/ai/rules/${form.id}`, payload);
      } else {
        await axios.post(`${API_URL}/ai/rules`, payload);
      }
      setDrawerOpen(false);
      fetchRules();
    } catch (e) {
      setError('保存失败: ' + (e.response?.data?.detail || e.message));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rule) => {
    if (!confirm(`确定删除规则「${rule.name}」吗？此操作不可恢复。`)) return;
    try {
      await axios.delete(`${API_URL}/ai/rules/${rule.id}`);
      fetchRules();
    } catch (e) {
      alert('删除失败: ' + (e.response?.data?.detail || e.message));
    }
  };

  const toggleEnabled = async (rule) => {
    try {
      await axios.put(`${API_URL}/ai/rules/${rule.id}`, { enabled: !rule.enabled });
      fetchRules();
    } catch (e) {
      alert('更新启用状态失败: ' + (e.response?.data?.detail || e.message));
    }
  };

  const inputStyle = {
    width: '100%',
    background: 'var(--sp-input-bg)',
    border: '1px solid var(--sp-border-base)',
    borderRadius: '6px',
    padding: '0.55rem 0.75rem',
    color: 'var(--sp-text-primary)',
    fontSize: '0.9rem',
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--sp-text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <ListChecks size={24} color="var(--sp-primary)" />
          规则库
        </h1>
        <p style={{ margin: 0, color: 'var(--sp-text-muted)', fontSize: '0.9rem', flex: 1 }}>
          管理 AI 离线对话的自定义规则：命中关键词后返回指定回复，并可触发采集系统指标 / 基础巡检等离线动作。
        </p>
        <button className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6 }} onClick={openCreate}>
          <Plus size={16} /> 新增规则
        </button>
      </div>

      <div className="sp-card" style={{ overflow: 'hidden' }}>
        {error && (
          <div style={{ padding: '0.75rem 1rem', background: 'var(--sp-error-light)', color: 'var(--sp-error)', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr style={{ background: 'var(--sp-bg-secondary)', color: 'var(--sp-text-secondary)', textAlign: 'left' }}>
              <th style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>名称</th>
              <th style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>关键词</th>
              <th style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>动作类型</th>
              <th style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>启用</th>
              <th style={{ padding: '0.85rem 1rem', fontWeight: 600, textAlign: 'right' }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)' }}>加载中...</td></tr>
            ) : rules.length === 0 ? (
              <tr><td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)' }}>暂无规则，点击右上角「新增规则」。</td></tr>
            ) : (
              rules.map((rule) => (
                <tr key={rule.id} style={{ borderTop: '1px solid var(--sp-border-base)' }}>
                  <td style={{ padding: '0.75rem 1rem', color: 'var(--sp-text-primary)', fontWeight: 500 }}>{rule.name}</td>
                  <td style={{ padding: '0.75rem 1rem', color: 'var(--sp-text-secondary)' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                      {(rule.keywords || []).map((kw, i) => (
                        <span key={i} style={{ background: 'var(--sp-primary-light)', color: 'var(--sp-primary)', borderRadius: 999, padding: '0.15rem 0.55rem', fontSize: '0.75rem' }}>{kw}</span>
                      ))}
                      {(rule.keywords || []).length === 0 && <span style={{ color: 'var(--sp-text-muted)' }}>—</span>}
                    </div>
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <span className={`badge ${rule.action_type === 'none' ? 'badge-default' : 'badge-primary'}`}>
                      {ACTION_LABELS[rule.action_type] || rule.action_type}
                    </span>
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <button
                      onClick={() => toggleEnabled(rule)}
                      title={rule.enabled ? '点击停用' : '点击启用'}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                        background: 'transparent', border: 'none', cursor: 'pointer',
                        color: rule.enabled ? 'var(--sp-success)' : 'var(--sp-text-muted)', fontSize: '0.85rem',
                      }}
                    >
                      <Power size={16} /> {rule.enabled ? '已启用' : '已停用'}
                    </button>
                  </td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button className="btn btn-outline" style={{ padding: '0.35rem 0.6rem', fontSize: '0.8rem', marginRight: '0.4rem' }} onClick={() => openEdit(rule)}>
                      <Pencil size={14} /> 编辑
                    </button>
                    <button className="btn btn-outline" style={{ padding: '0.35rem 0.6rem', fontSize: '0.8rem', color: 'var(--sp-error)', borderColor: 'var(--sp-error)' }} onClick={() => handleDelete(rule)}>
                      <Trash2 size={14} /> 删除
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 抽屉表单 */}
      {drawerOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1000, display: 'flex', justifyContent: 'flex-end' }}
          onClick={() => !saving && setDrawerOpen(false)}
        >
          <div
            style={{ width: '440px', maxWidth: '100%', height: '100%', background: 'var(--sp-card-bg)', boxShadow: '-8px 0 32px rgba(0,0,0,0.2)', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.1rem 1.5rem', borderBottom: '1px solid var(--sp-border-base)' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--sp-text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Bot size={18} color="var(--sp-primary)" /> {form.id ? '编辑规则' : '新增规则'}
              </h3>
              <button onClick={() => !saving && setDrawerOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--sp-text-muted)', cursor: 'pointer' }}><X size={20} /></button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>规则名称</label>
                <input style={inputStyle} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="如：系统状态查询" />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>关键词（英文逗号分隔）</label>
                <input style={inputStyle} value={form.keywords} onChange={(e) => setForm((f) => ({ ...f, keywords: e.target.value }))} placeholder="系统状态, 查看状态, 监控" />
                <p style={{ margin: '0.35rem 0 0', fontSize: '0.78rem', color: 'var(--sp-text-muted)' }}>命中任一关键词即触发该规则（忽略大小写，按 id 升序取首条）。</p>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>动作类型</label>
                <select style={inputStyle} value={form.action_type} onChange={(e) => setForm((f) => ({ ...f, action_type: e.target.value }))}>
                  <option value="none">仅回复（不执行动作）</option>
                  <option value="system_metrics">采集系统指标（CPU/内存/磁盘/端口）</option>
                  <option value="basic_patrol">基础巡检（离线健康评分）</option>
                  <option value="execute_command">执行命令（命中后执行指定 shell 命令）</option>
                </select>
              </div>

              {form.action_type === 'execute_command' && (
                <div>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>要执行的命令</label>
                  <textarea style={{ ...inputStyle, minHeight: '90px', resize: 'vertical', fontFamily: 'monospace' }} value={form.command} onChange={(e) => setForm((f) => ({ ...f, command: e.target.value }))} placeholder={'命中关键词后由后端执行，如：\ndf -h\nfree -m'} />
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.78rem', color: 'var(--sp-text-muted)' }}>命令在后端本地（或指定远程服务器）执行；危险命令（rm -rf /、mkfs、dd 写设备等）会被安全策略拒绝。</p>
                </div>
              )}

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--sp-text-secondary)', fontWeight: 500 }}>回复内容</label>
                <textarea style={{ ...inputStyle, minHeight: '110px', resize: 'vertical', fontFamily: 'inherit' }} value={form.reply} onChange={(e) => setForm((f) => ({ ...f, reply: e.target.value }))} placeholder="命中后返回的回复文本（离线回复将自动带上 [离线模式] 前缀）" />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--sp-text-primary)', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.enabled} onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))} style={{ width: 16, height: 16, accentColor: 'var(--sp-primary)' }} />
                启用该规则
              </label>
            </div>

            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--sp-border-base)', display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              {error && <span style={{ marginRight: 'auto', color: 'var(--sp-error)', fontSize: '0.82rem', alignSelf: 'center' }}>{error}</span>}
              <button className="btn btn-outline" onClick={() => setDrawerOpen(false)} disabled={saving}>取消</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Save size={16} /> {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
