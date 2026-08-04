import React from 'react';

/**
 * 通用错误边界（Error Boundary）。
 *
 * 用于包裹可能抛出异常（渲染期崩溃）的 UI，例如各种弹窗子组件。
 * 默认行为：捕获异常后渲染兜底 UI，而不是让整个 React 树卸载导致整页白屏
 *（修复「接管现有服务」弹窗空白页 P0）。
 *
 * 注意：错误边界只能捕获渲染期 / 生命周期内的异常，无法捕获事件回调
 *（如异步 fetch）中的异常；异步异常请在各组件内自行 try/catch。
 *
 * props:
 *  - fallback?: ReactNode | (({ error, onReset }) => ReactNode)  自定义兜底 UI
 *  - onReset?: () => void  点击「重试」后回调（例如重置子组件状态）
 *  - children: ReactNode
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    // 仅记录日志，避免二次抛出中断父级渲染
    console.error('[ErrorBoundary] 已捕获子组件渲染异常：', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      const { fallback } = this.props;
      if (fallback) {
        if (typeof fallback === 'function') {
          const FallbackComp = fallback;
          return <FallbackComp error={this.state.error} onReset={this.handleReset} />;
        }
        return fallback;
      }
      return (
        <div style={{ padding: '2rem 1.5rem', textAlign: 'center', color: 'var(--sp-error)' }}>
          <p style={{ fontWeight: 600, marginBottom: '0.75rem', fontSize: '1rem' }}>加载出错</p>
          <p style={{ fontSize: '0.85rem', color: 'var(--sp-text-muted)', marginBottom: '1.25rem', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
            {this.state.error?.message || '发生未知错误'}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
            <button className="btn btn-outline" onClick={this.handleReset}>重试</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
