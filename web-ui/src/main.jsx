import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// 设计令牌（Design Tokens）唯一来源，必须在其它样式之前引入
import './theme/tokens.css'
import './index.css'
import App from './App.jsx'

// 运行时统一浏览器标签文案（产品更名 R7）
document.title = '智能运维管理系统';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
