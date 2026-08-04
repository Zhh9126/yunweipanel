import React from 'react';
import { X } from 'lucide-react';

/**
 * Tab 页签栏
 * - 点击激活并跳转
 * - 右侧关闭按钮 / 鼠标中键关闭
 * - 关闭后由父级决定回退到相邻 Tab
 */
function TabBar({ tabs, activePath, onTabClick, onTabClose }) {
  return (
    <div className="sp-tabbar">
      {tabs.map((tab) => (
        <div
          key={tab.key}
          className={`sp-tab${tab.path === activePath ? ' sp-tab--active' : ''}`}
          onClick={() => onTabClick(tab.path)}
          onAuxClick={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              onTabClose(tab.path);
            }
          }}
          title={tab.label}
        >
          <span>{tab.label}</span>
          <span
            className="sp-tab__close"
            onClick={(e) => {
              e.stopPropagation();
              onTabClose(tab.path);
            }}
            title="关闭"
          >
            <X size={12} />
          </span>
        </div>
      ))}
    </div>
  );
}

export default TabBar;
