import React from 'react';

/**
 * 状态徽标
 * status: running | stopped | deploying | error | deleted | success | warning | info
 * 颜色引用 Design Tokens（--sp-*）。
 */
const STATUS_MAP = {
  running: { cls: 'sp-badge--success', text: '运行中' },
  success: { cls: 'sp-badge--success', text: '成功' },
  stopped: { cls: 'sp-badge--default', text: '已停止' },
  deploying: { cls: 'sp-badge--warning', text: '部署中' },
  error: { cls: 'sp-badge--error', text: '错误' },
  deleted: { cls: 'sp-badge--default', text: '已删除' },
  warning: { cls: 'sp-badge--warning', text: '警告' },
  info: { cls: 'sp-badge--info', text: '信息' },
  pending: { cls: 'sp-badge--warning', text: '等待中' },
};

function StatusBadge({ status, text }) {
  const map = STATUS_MAP[status] || STATUS_MAP.info;
  return <span className={`sp-badge ${map.cls}`}>{text || map.text}</span>;
}

export default StatusBadge;
