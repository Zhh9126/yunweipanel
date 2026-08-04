import React from 'react';

/**
 * 卡片组件（轻量受控）
 * title / actions 组成可选标题区；body 包裹 children。
 */
function Card({
  title,
  actions,
  children,
  padding,
  className = '',
  bodyClassName = '',
  ...rest
}) {
  const hasHeader = title !== undefined || actions !== undefined;
  return (
    <div className={`sp-card${className ? ' ' + className : ''}`} {...rest}>
      {hasHeader && (
        <div className="sp-card__header">
          {title !== undefined && <div className="sp-card__title">{title}</div>}
          {actions !== undefined && <div className="sp-card__actions">{actions}</div>}
        </div>
      )}
      <div
        className={`sp-card__body${bodyClassName ? ' ' + bodyClassName : ''}`}
        style={padding !== undefined ? { padding } : undefined}
      >
        {children}
      </div>
    </div>
  );
}

export default Card;
