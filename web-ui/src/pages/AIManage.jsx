import React, { useState, Suspense, lazy } from 'react';
import { Bot, ShieldCheck } from 'lucide-react';

const AIOps = lazy(() => import('./AIOps'));
const Patrol = lazy(() => import('./Patrol'));

const tabs = [
  { key: 'aiops', label: 'AI 排障', icon: <Bot size={14} /> },
  { key: 'patrol', label: 'AI 巡检', icon: <ShieldCheck size={14} /> },
];

const tabComponents = { aiops: AIOps, patrol: Patrol };

export default function AIManage() {
  const [active, setActive] = useState('aiops');
  const TabComp = tabComponents[active];

  return (
    <div style={{ height: 'calc(100vh - 4rem)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: '0.25rem', marginBottom: '1rem', background: 'var(--sp-border-base)', borderRadius: 8, padding: '0.25rem', width: 'fit-content' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setActive(t.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.35rem',
              padding: '0.45rem 1rem', borderRadius: 6, border: 'none',
              fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s',
              background: active === t.key ? 'var(--sp-primary-light)' : 'transparent',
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
