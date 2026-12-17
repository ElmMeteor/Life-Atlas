import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import MultiEditor from './MultiEditor.tsx'

// 默认进入当前技术验证阶段；保留已验收单照片原型供回归比较。
const single = new URLSearchParams(window.location.search).get('mode') === 'single'
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {single ? <App /> : <MultiEditor />}
  </StrictMode>,
)
