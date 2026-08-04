import React from 'react';

/**
 * 输入框组件（轻量受控）
 * 支持 label / error / 前置图标 / disabled。
 * 颜色/边框/聚焦态引用 Design Tokens（--sp-*）。
 */
function Input({
  label,
  error,
  value,
  onChange,
  type = 'text',
  placeholder,
  disabled = false,
  icon,
  className = '',
  wrapperClassName = '',
  wrapperStyle,
  id,
  ...rest
}) {
  const inputCls = `sp-input${error ? ' sp-input--error' : ''}${className ? ' ' + className : ''}`;

  return (
    <div className={`sp-form-group${wrapperClassName ? ' ' + wrapperClassName : ''}`} style={wrapperStyle}>
      {label && (
        <label className="sp-form-label" htmlFor={id}>
          {label}
        </label>
      )}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        {icon && (
          <span
            style={{
              position: 'absolute',
              left: 10,
              display: 'inline-flex',
              color: 'var(--sp-text-muted)',
              pointerEvents: 'none',
            }}
          >
            {icon}
          </span>
        )}
        <input
          id={id}
          type={type}
          className={inputCls}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          style={icon ? { paddingLeft: 34 } : undefined}
          {...rest}
        />
      </div>
      {error && <div className="sp-input-hint sp-input-hint--error">{error}</div>}
    </div>
  );
}

export default Input;
