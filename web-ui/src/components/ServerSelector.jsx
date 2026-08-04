import React from 'react';
import { Server } from 'lucide-react';
import { useServers } from '../utils/ServerContext';

export default function ServerSelector({ value, onChange, style = {} }) {
  const { servers } = useServers();

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', ...style }}>
      <Server size={16} style={{ color: 'var(--sp-text-muted)', flexShrink: 0 }} />
      <select
        className="form-control"
        style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', minWidth: 160 }}
        value={value || ''}
        onChange={e => onChange(e.target.value ? parseInt(e.target.value) : null)}
      >
        <option value="" style={{ background: 'var(--sp-sidebar-bg)', color: 'var(--sp-page-bg)' }}>本机</option>
        {servers.map(s => (
          <option key={s.id} value={s.id} style={{ background: 'var(--sp-sidebar-bg)', color: 'var(--sp-page-bg)' }}>
            {s.name} ({s.host})
          </option>
        ))}
      </select>
      {value && (
        <span style={{
          width: 8, height: 8, borderRadius: '50%',
          background: servers.find(s => s.id === value)?.status === 'online' ? 'var(--sp-success)' : 'var(--sp-error)',
          display: 'inline-block', flexShrink: 0,
        }} />
      )}
    </div>
  );
}
