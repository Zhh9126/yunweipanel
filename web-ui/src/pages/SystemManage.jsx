import React, { useState, Suspense, lazy } from 'react';
import { Settings, ShieldAlert, ScrollText } from 'lucide-react';

const SettingsPage = lazy(() => import('./Settings'));
const AuditLogs = lazy(() => import('./AuditLogs'));

const tabs = [
  { key: 'settings', label: '系统设置', icon: <Settings size={14} /> },
  { key: 'security', label: '安全防护', icon: <ShieldAlert size={14} /> },
  { key: 'logs', label: '审计日志', icon: <ScrollText size={14} /> },
];

const SecurityTab = lazy(() => import('./SecurityTab'));

const tabComponents = { settings: SettingsPage, security: SecurityTab, logs: AuditLogs };

export default function SystemManage() {
  const [active, setActive] = useState('settings');
  const TabComp = tabComponents[active];

  return (
    <div style={{ height: 'calc(100vh - 4rem)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: '0.25rem', marginBottom: '1rem', background: 'var(--sp-bg-secondary)', borderRadius: 8, padding: '0.25rem', width: 'fit-content' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setActive(t.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.35rem',
              padding: '0.45rem 1rem', borderRadius: 6, border: 'none',
              fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s',
              background: active === t.key ? 'rgba(13, 148, 136,0.2)' : 'transparent',
              color: active === t.key ? 'var(--sp-primary)' : 'var(--sp-text-muted)',
            }}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        <Suspense fallback={<div style={{padding:'2rem',color:'var(--sp-text-muted)'}}>加载中...</div>}>
          <TabComp />
        </Suspense>
      </div>
    </div>
  );
}