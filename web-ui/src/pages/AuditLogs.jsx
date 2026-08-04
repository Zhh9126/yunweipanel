import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { ScrollText, Search, Download, RefreshCw, Shield, Filter, ChevronLeft, ChevronRight } from 'lucide-react';
import { bjTime } from '../utils/time';

const API_URL = '/api';

const actionColors = {
  login_success: 'var(--sp-success)', login_failed: 'var(--sp-error)', login_blocked: 'var(--sp-error)',
  login_captcha_required: 'var(--sp-warning)', login_captcha_failed: 'var(--sp-warning)',
  logout: 'var(--sp-text-muted)', change_password: 'var(--sp-primary)',
  ban_ip: 'var(--sp-error)', unban_ip: 'var(--sp-success)', auto_ban: 'var(--sp-error)',
  get: 'var(--sp-text-muted)', post: 'var(--sp-primary)', put: 'var(--sp-warning)', delete: 'var(--sp-error)',
};

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(30);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({ action: '', username: '', ip: '', resource: '' });

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, page_size: pageSize, ...filters };
      const res = await axios.get(`${API_URL}/security/audit-logs`, { params });
      setLogs(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (e) {
      console.error('Failed to fetch audit logs:', e);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, filters]);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  const handleExport = async () => {
    try {
      const params = { ...filters };
      const res = await axios.get(`${API_URL}/security/audit-logs/export`, { params, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url; a.download = `audit_logs_${new Date().toISOString().slice(0, 10)}.json`;
      a.click(); window.URL.revokeObjectURL(url);
    } catch (e) { console.error('Export failed:', e); }
  };

  const totalPages = Math.ceil(total / pageSize);

  const getActionColor = (action) => actionColors[action] || 'var(--sp-text-muted)';

  const formatTime = (ts) => bjTime(ts) || '-';

  return (
    <div style={{ padding: '1.5rem', height: 'calc(100vh - 4rem)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: 'var(--sp-text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <ScrollText size={22} /> 审计日志
        </h2>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button onClick={fetchLogs} className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem' }}>
            <RefreshCw size={14} /> 刷新
          </button>
          <button onClick={handleExport} className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem' }}>
            <Download size={14} /> 导出
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {[
          { key: 'action', placeholder: '操作类型', icon: <Filter size={12} /> },
          { key: 'username', placeholder: '用户名', icon: <Search size={12} /> },
          { key: 'ip', placeholder: 'IP地址', icon: <Search size={12} /> },
          { key: 'resource', placeholder: '资源路径', icon: <Search size={12} /> },
        ].map(f => (
          <div key={f.key} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem',
            background: 'var(--sp-bg-secondary)', border: '1px solid var(--sp-border-base)',
            borderRadius: 6, padding: '0.4rem 0.6rem' }}>
            {f.icon}
            <input
              type="text" placeholder={f.placeholder} value={filters[f.key]}
              onChange={e => { setFilters(prev => ({ ...prev, [f.key]: e.target.value })); setPage(1); }}
              style={{ background: 'transparent', border: 'none', outline: 'none', color: 'var(--sp-text-primary)', fontSize: '0.8rem', width: 100 }}
            />
          </div>
        ))}
      </div>

      <div style={{ flex: 1, overflow: 'auto', borderRadius: 8, border: '1px solid var(--sp-border-base)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
          <thead>
            <tr style={{ background: 'var(--sp-bg-secondary)', position: 'sticky', top: 0, zIndex: 1 }}>
              {['时间', '用户', '操作', '资源', '详情', 'IP', '状态'].map(h => (
                <th key={h} style={{ padding: '0.5rem 0.6rem', textAlign: 'left', color: 'var(--sp-text-muted)', fontWeight: 500, borderBottom: '1px solid var(--sp-border-base)', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)' }}>加载中...</td></tr>
            ) : logs.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--sp-text-muted)' }}>暂无日志</td></tr>
            ) : logs.map(log => (
              <tr key={log.id} style={{ borderBottom: '1px solid var(--sp-border-base)', transition: 'background 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--sp-border-base)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <td style={{ padding: '0.4rem 0.6rem', color: 'var(--sp-text-muted)', whiteSpace: 'nowrap' }}>{formatTime(log.created_at)}</td>
                <td style={{ padding: '0.4rem 0.6rem', color: 'var(--sp-text-primary)' }}>{log.username || '-'}</td>
                <td style={{ padding: '0.4rem 0.6rem' }}>
                  <span style={{
                    padding: '0.15rem 0.5rem', borderRadius: 4, fontSize: '0.7rem', fontWeight: 600,
                    background: `${getActionColor(log.action)}20`, color: getActionColor(log.action),
                  }}>{log.action}</span>
                </td>
                <td style={{ padding: '0.4rem 0.6rem', color: 'var(--sp-border-strong)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{log.resource || '-'}</td>
                <td style={{ padding: '0.4rem 0.6rem', color: 'var(--sp-text-muted)', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.detail}>{log.detail || '-'}</td>
                <td style={{ padding: '0.4rem 0.6rem', color: 'var(--sp-text-muted)', fontFamily: 'monospace', fontSize: '0.72rem' }}>{log.ip || '-'}</td>
                <td style={{ padding: '0.4rem 0.6rem' }}>
                  <span style={{ color: log.status === 'success' ? 'var(--sp-success)' : log.status === 'failed' ? 'var(--sp-error)' : 'var(--sp-warning)', fontSize: '0.72rem', fontWeight: 500 }}>{log.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', padding: '0 0.5rem' }}>
        <span style={{ color: 'var(--sp-text-muted)', fontSize: '0.78rem' }}>共 {total} 条</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
            style={{ background: 'var(--sp-border-base)', border: '1px solid var(--sp-border-base)', borderRadius: 6, padding: '0.3rem 0.6rem', color: 'var(--sp-text-muted)', cursor: page <= 1 ? 'not-allowed' : 'pointer', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4 }}>
            <ChevronLeft size={14} /> 上一页
          </button>
          <span style={{ color: 'var(--sp-text-muted)', fontSize: '0.78rem' }}>{page} / {totalPages || 1}</span>
          <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
            style={{ background: 'var(--sp-border-base)', border: '1px solid var(--sp-border-base)', borderRadius: 6, padding: '0.3rem 0.6rem', color: 'var(--sp-text-muted)', cursor: page >= totalPages ? 'not-allowed' : 'pointer', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4 }}>
            下一页 <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}