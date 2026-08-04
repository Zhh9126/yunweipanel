import React, { useEffect } from 'react';
import { AlertTriangle, Info } from 'lucide-react';

/**
 * 二次确认弹窗
 * danger=true 时左侧带 error 图标（危险操作：删除/停止/退出等）。
 * 宽 400px，150ms 淡入 + 缩放；点击遮罩或按 ESC 视为取消。
 */
function ConfirmDialog({
  open,
  title,
  message,
  danger = false,
  confirmText = '确认',
  cancelText = '取消',
  onConfirm,
  onCancel,
  width = 400,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (onCancel) onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="sp-confirm-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onCancel) onCancel();
      }}
    >
      <div className="sp-confirm" style={{ width }} role="alertdialog" aria-modal="true">
        <div className="sp-confirm__header">
          {danger ? (
            <span className="sp-confirm__icon sp-confirm__icon--danger">
              <AlertTriangle size={18} />
            </span>
          ) : (
            <span className="sp-confirm__icon sp-confirm__icon--info">
              <Info size={18} />
            </span>
          )}
          <div className="sp-confirm__title">{title}</div>
        </div>
        <div className="sp-confirm__message">{message}</div>
        <div className="sp-confirm__footer">
          <button type="button" className="sp-btn sp-btn--default" onClick={onCancel}>
            {cancelText}
          </button>
          <button
            type="button"
            className={`sp-btn ${danger ? 'sp-btn--danger' : 'sp-btn--primary'}`}
            onClick={onConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmDialog;
