import React from 'react';
import { Menu, Lock, Settings as SettingsIcon, LogOut, Boxes } from 'lucide-react';
import TabBar from './TabBar';

/**
 * 顶部工具栏
 * - 左侧品牌区宽度与 Sidebar 联动（展开 240 / 收起 64），含折叠按钮 + logo + 系统名
 * - 中间 Tab 栏
 * - 右侧 3 个图标按钮：锁屏 / 设置 / 退出
 */
function Toolbar({
  collapsed,
  onToggleCollapse,
  onNavigate,
  activePath,
  tabs,
  onTabClick,
  onTabClose,
  onLogout,
  onLock,
  onSettings,
}) {
  const brandWidth = collapsed
    ? 'var(--sp-sidebar-width-collapsed)'
    : 'var(--sp-sidebar-width-expanded)';

  return (
    <header className="sp-toolbar">
      <div className="sp-brand" style={{ width: brandWidth }}>
        <button
          type="button"
          className="sp-toolbar__collapse"
          onClick={onToggleCollapse}
          title="折叠 / 展开侧边栏"
        >
          <Menu size={18} />
        </button>
        <span className="sp-brand__logo">
          <Boxes size={20} />
        </span>
        <span className="sp-brand__name" style={{ display: collapsed ? 'none' : 'inline' }}>
          智能运维管理系统
        </span>
      </div>

      <TabBar tabs={tabs} activePath={activePath} onTabClick={onTabClick} onTabClose={onTabClose} />

      <div className="sp-toolbar__actions">
        <button
          type="button"
          className="sp-icon-btn"
          title="锁定屏幕"
          onClick={onLock}
        >
          <Lock size={18} />
        </button>
        <button
          type="button"
          className="sp-icon-btn"
          title="系统设置"
          onClick={onSettings}
        >
          <SettingsIcon size={18} />
        </button>
        <button
          type="button"
          className="sp-icon-btn"
          title="退出系统"
          onClick={onLogout}
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}

export default Toolbar;
