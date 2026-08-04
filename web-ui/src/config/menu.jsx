import React from 'react';
import {
  LayoutDashboard,
  ServerCog,
  Boxes,
  Network,
  Server,
  BarChart3,
  Database,
  ClipboardCheck,
  Bot,
  Settings,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';

/**
 * 全局菜单配置（Sidebar / TabBar 共用）
 * 单一事实来源：新增菜单项只需在此维护。
 */
export const MENU = [
  { key: 'dashboard', label: '服务看板', path: '/', icon: LayoutDashboard },
  { key: 'services', label: '服务管理', path: '/deploy', icon: ServerCog },
  { key: 'middlewares', label: '中间件', path: '/middlewares', icon: Boxes },
  { key: 'ports', label: '端口管理', path: '/ports', icon: Network },
  { key: 'servers', label: '远程服务器', path: '/servers', icon: Server },
  { key: 'monitor', label: '系统监控', path: '/monitor', icon: BarChart3 },
  { key: 'backup', label: '备份管理', path: '/backup', icon: Database },
  { key: 'patrol', label: '巡检', path: '/patrol', icon: ClipboardCheck },
  { key: 'ai', label: 'AI 运维', path: '/ai', icon: Bot },
  { key: 'ai-rules', label: '规则库', path: '/ai-rules', icon: SlidersHorizontal },
  { key: 'security', label: '安全', path: '/security', icon: ShieldCheck },
  { key: 'system', label: '系统管理', path: '/system', icon: Settings },
  { key: 'audit', label: '审计日志', path: '/audit-logs', icon: ScrollText },
];

/** 路径 -> Tab 标题（含别名路由） */
export const PATH_LABEL = {
  '/': '服务看板',
  '/deploy': '服务管理',
  '/package': '服务管理',
  '/middlewares': '中间件',
  '/ports': '端口管理',
  '/servers': '远程服务器',
  '/monitor': '系统监控',
  '/backup': '备份管理',
  '/patrol': '巡检',
  '/ai': 'AI 运维',
  '/ai-ops': 'AI 运维',
  '/ai-rules': '规则库',
  '/security': '安全',
  '/system': '系统管理',
  '/settings': '系统管理',
  '/audit-logs': '审计日志',
};

/** 根据路径取 Tab 标题（支持前缀匹配） */
export function getLabelByPath(path) {
  if (PATH_LABEL[path]) return PATH_LABEL[path];
  const match = Object.keys(PATH_LABEL).find((p) => p !== '/' && path.startsWith(p));
  return match ? PATH_LABEL[match] : '未命名';
}

export default MENU;
