import { lazy, Suspense, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import MultiEditor from './MultiEditor.tsx'
import TemplateStudio from './TemplateStudio.tsx'

// 默认进入当前技术验证阶段；保留已验收单照片原型供回归比较。
const LongRecipe = lazy(()=>import('./long/LongRecipe'))
const mode = new URLSearchParams(window.location.search).get('mode')
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {mode === 'long' ? <Suspense fallback="加载食谱…"><LongRecipe /></Suspense> : mode === 'single' ? <App /> : mode === 'multi' ? <MultiEditor /> : <TemplateStudio />}
  </StrictMode>,
)
