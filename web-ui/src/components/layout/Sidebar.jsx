import React from 'react';
import { LogOut } from 'lucide-react';
import { MENU } from '../../config/menu';

/**
 * 侧边栏（深色 #1E293B）
 * - 展开 240px / 收起 64px（收起态仅图标）
 * - 顶部菜单搜索过滤
 * - 底部固定「退出系统」
 * 激活态使用 --sp-sidebar-active。
 */
function Sidebar({ collapsed, activePath, onNavigate, onLogout }) {
  return (
    <aside className={`sp-sidebar${collapsed ? ' sp-sidebar--collapsed' : ''}`}>
      <nav className="sp-sidebar__nav">
        {MENU.map((m) => {
          const Icon = m.icon;
          // 激活态匹配：精确相等，或命中以 `m.path + '/'` 开头的子路径。
          // 关键修复：/ai-rules 以 /ai 开头，旧逻辑 startsWith('/ai') 会误高亮「AI 运维」；
          // 改为要求下一个字符是 '/' 或字符串结束（m.path 末尾 + '/'，即 m.path 本身已通过
          // 精确相等判断），确保 /ai-rules 只高亮「规则库」而非「AI 运维」。
          const active =
            activePath === m.path ||
            (m.path !== '/' && activePath.startsWith(m.path + '/'));
          return (
            <button
              key={m.key}
              type="button"
              className={`sp-sidebar__item${active ? ' sp-sidebar__item--active' : ''}`}
              onClick={() => onNavigate(m.path)}
              title={collapsed ? m.label : undefined}
            >
              <span className="sp-sidebar__item-icon">
                <Icon size={20} />
              </span>
              <span className="sp-sidebar__item-label">{m.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sp-sidebar__footer">
        <button type="button" className="sp-sidebar__logout" onClick={onLogout} title={collapsed ? '退出系统' : undefined}>
          <LogOut size={20} />
          <span className="sp-sidebar__logout-label">退出系统</span>
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;
