import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * 通用弹窗组件
 * open 控制显隐；点击遮罩 / ESC / 关闭按钮均可关闭。
 * 150ms 淡入 + 缩放动画由 .sp-modal-overlay / .sp-modal 提供（见 index.css）。
 */
function Modal({
  open,
  title,
  onClose,
  width = 520,
  footer,
  children,
  closeOnOverlay = true,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (onClose) onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="sp-modal-overlay"
      onMouseDown={(e) => {
        if (closeOnOverlay && e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="sp-modal" style={{ width }} role="dialog" aria-modal="true">
        <div className="sp-modal__header">
          <div className="sp-modal__title">{title}</div>
          <button className="sp-modal__close" onClick={onClose} aria-label="关闭" type="button">
            <X size={18} />
          </button>
        </div>
        <div className="sp-modal__body">{children}</div>
        {footer && <div className="sp-modal__footer">{footer}</div>}
      </div>
    </div>
  );
}

export default Modal;
