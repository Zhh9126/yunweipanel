import React from 'react';

/**
 * 通用步骤条（轻量主题，统一使用 --sp-* 设计令牌）。
 *
 * props:
 *  - steps:  string[] | { label: string, icon?: ReactNode }[]
 *  - current: number  (0-based，当前步骤索引；idx < current 视为已完成)
 *  - onStepClick?: (index: number) => void  (允许点击已到的步骤回退)
 *  - className?: string
 */
export default function StepBar({ steps = [], current = 0, onStepClick, className = '' }) {
  const items = steps.map((s) => (typeof s === 'string' ? { label: s } : s));

  return (
    <div
      className={`sp-stepbar ${className}`}
      style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 0, marginBottom: '1.5rem' }}
    >
      {items.map((it, idx) => {
        const done = idx < current;
        const active = idx === current;
        const clickable = !!onStepClick && idx <= current;
        return (
          <React.Fragment key={idx}>
            <button
              type="button"
              disabled={!clickable}
              onClick={() => clickable && onStepClick(idx)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: 'transparent',
                border: 'none',
                cursor: clickable ? 'pointer' : 'default',
                padding: 0,
                font: 'inherit',
              }}
            >
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  flexShrink: 0,
                  background: done ? 'var(--sp-primary)' : active ? 'var(--sp-primary-light)' : 'var(--sp-border-base)',
                  color: done ? 'var(--sp-text-on-dark)' : active ? 'var(--sp-primary)' : 'var(--sp-text-muted)',
                  border: active ? '2px solid var(--sp-primary)' : '2px solid transparent',
                  transition: 'all 0.2s',
                }}
              >
                {it.icon ? it.icon : done ? '✓' : idx + 1}
              </span>
              <span
                style={{
                  fontSize: '0.9rem',
                  fontWeight: active ? 600 : 500,
                  whiteSpace: 'nowrap',
                  color: done || active ? 'var(--sp-text-primary)' : 'var(--sp-text-muted)',
                }}
              >
                {it.label}
              </span>
            </button>
            {idx < items.length - 1 && (
              <div
                style={{
                  flex: 1,
                  height: 2,
                  margin: '0 0.75rem',
                  background: done ? 'var(--sp-primary)' : 'var(--sp-border-base)',
                  borderRadius: 2,
                  minWidth: 24,
                }}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
