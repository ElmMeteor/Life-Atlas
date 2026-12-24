import { lazy, Suspense } from 'react'
const LongRecipe = lazy(()=>import('./LongRecipe'))
export default function LongRoute(){
  return <Suspense fallback="加载食谱…"><LongRecipe /></Suspense>
}
