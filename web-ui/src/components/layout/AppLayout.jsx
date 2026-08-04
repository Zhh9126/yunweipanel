import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Boxes } from 'lucide-react';
import Sidebar from './Sidebar';
import Toolbar from './Toolbar';
import { getLabelByPath } from '../../config/menu';

let tabSeq = 0;

/**
 * 三栏布局容器：Sidebar + Toolbar(Tab) + Content
 * - 管理 Sidebar 收起态、Tab 列表与激活态
 * - 路由跳转由 react-router 控制；Tab 与 URL 双向同步
 */
function AppLayout({ children, onLogout }) {
  const location = useLocation();
  const navigate = useNavigate();
  const activePath = location.pathname;

  const [collapsed, setCollapsed] = useState(false);
  const [tabs, setTabs] = useState([]);
  const tabsRef = useRef(tabs);
  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  // URL 变化时，确保对应 Tab 存在
  useEffect(() => {
    const path = location.pathname;
    setTabs((prev) => {
      if (prev.some((t) => t.path === path)) return prev;
      return [...prev, { key: `tab-${tabSeq++}`, path, label: getLabelByPath(path) }];
    });
  }, [location.pathname]);

  const handleNavigate = useCallback(
    (path) => {
      navigate(path);
    },
    [navigate]
  );

  const handleTabClick = useCallback(
    (path) => {
      navigate(path);
    },
    [navigate]
  );

  const handleTabClose = useCallback(
    (path) => {
      const prev = tabsRef.current;
      const idx = prev.findIndex((t) => t.path === path);
      const next = prev.filter((t) => t.path !== path);
      setTabs(next);
      if (path === activePath) {
        const fallback = next[idx] || next[idx - 1] || next[0];
        navigate(fallback ? fallback.path : '/');
      }
    },
    [activePath, navigate]
  );

  const handleLock = useCallback(() => {
    localStorage.removeItem('token');
    window.location.href = '/';
  }, []);

  const openSettings = useCallback(() => navigate('/system'), [navigate]);

  return (
    <div className="sp-app">
      <Sidebar
        collapsed={collapsed}
        activePath={activePath}
        onNavigate={handleNavigate}
        onLogout={onLogout}
      />
      <div className="sp-main">
        <Toolbar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onNavigate={handleNavigate}
          activePath={activePath}
          tabs={tabs}
          onTabClick={handleTabClick}
          onTabClose={handleTabClose}
          onLogout={onLogout}
          onLock={handleLock}
          onSettings={openSettings}
        />
        <main className="sp-content">
          {tabs.length === 0 ? (
            <div className="sp-welcome">
              <span className="sp-welcome__logo">
                <Boxes size={48} />
              </span>
              <div className="sp-welcome__title">欢迎使用 智能运维管理系统</div>
              <div className="sp-welcome__subtitle">
                从左侧菜单选择功能开始运维工作
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

export default AppLayout;
