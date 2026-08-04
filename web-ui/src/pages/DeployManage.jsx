import React, { useState, Suspense, lazy } from 'react';
import { Package, FolderArchive } from 'lucide-react';

const Deployments = lazy(() => import('./Deployments'));
const Packaging = lazy(() => import('./Packaging'));

const tabs = [
  { key: 'deploy', label: '部署与源码', icon: <Package size={14} /> },
  { key: 'package', label: '源码打包', icon: <FolderArchive size={14} /> },
];

const tabComponents = { deploy: Deployments, package: Packaging };

export default function DeployManage() {
  const [active, setActive] = useState('deploy');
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