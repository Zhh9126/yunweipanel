/**
 * 智能运维管理系统 — Design Tokens (JS 对象镜像)
 * 与 src/theme/tokens.css 中的 --sp-* 变量保持一一对应。
 * 供需要在运行时取色 / 动态计算样式的组件引用。
 * 注意: 静态样式仍应优先使用 CSS 变量（在 JSX 中写 `var(--sp-*)`），
 *       仅在必须读取色值做逻辑判断时使用本对象。
 */

export const tokens = {
  color: {
    primary: '#0D9488',
    primaryHover: '#0F766E',
    primaryLight: '#CCFBF1',
    primaryBg: '#F0FDFA',
    sidebarBg: '#1E293B',
    sidebarHover: '#334155',
    sidebarActive: '#0D9488',
    sidebarText: '#CBD5E1',
    sidebarTextMuted: '#64748B',
    pageBg: '#F8FAFC',
    cardBg: '#FFFFFF',
    inputBg: '#FFFFFF',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#94A3B8',
    textOnDark: '#F1F5F9',
    borderBase: '#E2E8F0',
    borderStrong: '#CBD5E1',
    success: '#059669',
    successLight: '#D1FAE5',
    warning: '#D97706',
    warningLight: '#FEF3C7',
    error: '#DC2626',
    errorLight: '#FEE2E2',
    errorHover: '#B91C1C',
    info: '#0D9488',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 48,
  },
  radius: {
    sm: 4,
    md: 6,
    lg: 8,
    xl: 12,
  },
  shadow: {
    card: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
    modal: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
    sidebar: '2px 0 8px 0 rgb(0 0 0 / 0.15)',
    toolbar: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
  },
  font: {
    familyBase: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    familyCode: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
    sizeXs: 12,
    sizeSm: 13,
    sizeBase: 14,
    sizeMd: 16,
    sizeLg: 18,
    sizeXl: 20,
    sizeXxl: 24,
    weightNormal: 400,
    weightMedium: 500,
    weightSemibold: 600,
    weightBold: 700,
  },
  layout: {
    sidebarWidthExpanded: 240,
    sidebarWidthCollapsed: 64,
    toolbarHeight: 56,
    tabbarHeight: 36,
    menuItemHeight: 48,
    brandLogoSize: 32,
    iconBtnSize: 32,
    transitionSidebar: '250ms ease-in-out',
    transitionFast: '150ms ease-out',
  },
};

export default tokens;
