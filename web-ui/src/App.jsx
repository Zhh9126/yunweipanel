import React, { Suspense, lazy, useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import AIFloatingAssistant from './components/AIFloatingAssistant';
import { ServerProvider } from './utils/ServerContext';
import AppLayout from './components/layout/AppLayout';
import Login from './pages/Login';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const AIManage = lazy(() => import('./pages/AIManage'));
const AIOps = lazy(() => import('./pages/AIOps'));
const SecurityTab = lazy(() => import('./pages/SecurityTab'));
const Servers = lazy(() => import('./pages/Servers'));
const Monitor = lazy(() => import('./pages/Monitor'));
const DeployManage = lazy(() => import('./pages/DeployManage'));
const SystemManage = lazy(() => import('./pages/SystemManage'));
const BackupManage = lazy(() => import('./pages/BackupManage'));
const Patrol = lazy(() => import('./pages/Patrol'));
const Ports = lazy(() => import('./pages/Ports'));
const AuditLogs = lazy(() => import('./pages/AuditLogs'));
const Middlewares = lazy(() => import('./pages/Middlewares'));
const AIRuleManage = lazy(() => import('./pages/AIRuleManage'));

const API_URL = '/api';

axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

axios.interceptors.response.use(
  (response) => {
    const newToken = response.headers['x-new-token'];
    if (newToken) localStorage.setItem('token', newToken);
    return response;
  },
  (error) => {
    if (error.response?.status === 401) {
      const isLoginRequest = error.config?.url?.includes('/auth/login');
      const params = new URLSearchParams(window.location.search);
      if (!isLoginRequest && params.get('standalone') !== '1') {
        localStorage.removeItem('token');
        localStorage.removeItem('username');
        window.location.href = '/';
      }
    }
    return Promise.reject(error);
  }
);

function Loading() {
  return (
    <div className="loading">加载中...</div>
  );
}

/** 监控页独立路由：standalone 时脱离主布局直接渲染；否则纳入主布局 */
function MonitorRoute({ loggedIn, onLogin, onLogout }) {
  const [searchParams] = useSearchParams();
  const standalone = searchParams.get('standalone') === '1';
  if (standalone) {
    return (
      <Suspense fallback={<Loading />}>
        <Monitor standalone />
      </Suspense>
    );
  }
  if (!loggedIn) {
    return <LoginBridge onLogin={onLogin} />;
  }
  return (
    <AppLayout onLogout={onLogout}>
      <Suspense fallback={<Loading />}>
        <Monitor standalone={false} />
      </Suspense>
    </AppLayout>
  );
}

// 登录组件桥接
function LoginBridge({ onLogin }) {
  return <Login onLogin={onLogin} />;
}

/** 主布局内的子路由（与菜单/URL 对应） */
function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/deploy" element={<DeployManage />} />
      <Route path="/package" element={<DeployManage />} />
      <Route path="/middlewares" element={<Middlewares />} />
      <Route path="/ports" element={<Ports />} />
      <Route path="/servers" element={<Servers />} />
      <Route path="/backup" element={<BackupManage />} />
      <Route path="/patrol" element={<Patrol />} />
      <Route path="/ai" element={<AIManage />} />
      <Route path="/ai-ops" element={<AIOps />} />
      <Route path="/security" element={<SecurityTab />} />
      <Route path="/system" element={<SystemManage />} />
      <Route path="/settings" element={<SystemManage />} />
      <Route path="/audit-logs" element={<AuditLogs />} />
      <Route path="/ai-rules" element={<AIRuleManage />} />
      <Route path="*" element={<Dashboard />} />
    </Routes>
  );
}

function App() {
  const [loggedIn, setLoggedIn] = useState(!!localStorage.getItem('token'));
  const [username, setUsername] = useState(localStorage.getItem('username') || '');

  useEffect(() => {
    if (loggedIn) {
      axios.get(`${API_URL}/auth/check`).catch(() => {
        localStorage.removeItem('token');
        localStorage.removeItem('username');
        setLoggedIn(false);
      });
    }
  }, [loggedIn]);

  const handleLogin = (name) => {
    setUsername(name);
    setLoggedIn(true);
  };

  const handleLogout = async () => {
    const token = localStorage.getItem('token');
    const isSso = localStorage.getItem('sso_login') === 'true';
    try {
      if (token) {
        await axios
          .post('/api/auth/logout', {}, { headers: { Authorization: `Bearer ${token}` } })
          .catch(() => {});
      }
    } catch (e) {
      /* ignore */
    }
    localStorage.removeItem('token');
    localStorage.removeItem('username');
    localStorage.removeItem('sso_login');
    setLoggedIn(false);
    if (isSso) {
      try {
        const res = await axios.get('/api/auth/sso/config');
        if (res.data.enabled && res.data.logout_url) {
          window.location.href = res.data.logout_url;
          return;
        }
      } catch (e) {
        /* ignore */
      }
    }
  };

  return (
    <ServerProvider enabled={loggedIn}>
      <BrowserRouter>
        <Routes>
          <Route
            path="/monitor"
            element={
              <MonitorRoute loggedIn={loggedIn} onLogin={handleLogin} onLogout={handleLogout} />
            }
          />
          <Route
            path="*"
            element={
              !loggedIn ? (
                <LoginBridge onLogin={handleLogin} />
              ) : (
                <>
                  <AppLayout onLogout={handleLogout}>
                    <Suspense fallback={<Loading />}>
                      <AppRoutes />
                    </Suspense>
                  </AppLayout>
                  <AIFloatingAssistant />
                </>
              )
            }
          />
        </Routes>
      </BrowserRouter>
    </ServerProvider>
  );
}

export default App;
