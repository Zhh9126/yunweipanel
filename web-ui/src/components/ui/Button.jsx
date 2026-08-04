import React from 'react';

/**
 * 按钮组件（轻量受控）
 * variant: primary | default | danger | text
 * size: standard | compact
 * 所有颜色/状态均引用 Design Tokens（--sp-*），无硬编码色。
 */
const VARIANT_CLASS = {
  primary: 'sp-btn sp-btn--primary',
  default: 'sp-btn sp-btn--default',
  danger: 'sp-btn sp-btn--danger',
  text: 'sp-btn sp-btn--text',
};

function Button({
  variant = 'default',
  size = 'standard',
  icon,
  disabled = false,
  loading = false,
  onClick,
  children,
  type = 'button',
  className = '',
  title,
  ...rest
}) {
  const base = VARIANT_CLASS[variant] || VARIANT_CLASS.default;
  const sizeCls = size === 'compact' ? ' sp-btn--compact' : '';
  const cls = `${base}${sizeCls}${className ? ' ' + className : ''}`;

  return (
    <button
      type={type}
      className={cls}
      disabled={disabled || loading}
      onClick={onClick}
      title={title}
      {...rest}
    >
      {loading && <span className="spinner" style={{ width: 14, height: 14 }} />}
      {!loading && icon}
      {children && <span>{children}</span>}
    </button>
  );
}

export default Button;
