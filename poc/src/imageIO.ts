// PoC 内存策略：长边最多 2048 像素的工作位图，原始文件不被修改。
// 自由放大不增加工作位图像素，过度放大可能模糊；原始素材保真与持久化后续验证。
export function loadPhoto(file: File): Promise<HTMLImageElement | HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new window.Image()
    image.onload = () => {
      try {
        const w = image.naturalWidth
        const h = image.naturalHeight
        if (!w || !h) throw new Error('图片尺寸无效')
        const factor = Math.min(1, 2048 / Math.max(w, h))
        if (factor === 1) {
          resolve(image)
        } else {
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(w * factor))
          canvas.height = Math.max(1, Math.round(h * factor))
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('无法分配图片画布')
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
          resolve(canvas)
        }
      } catch (error) {
        reject(error)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片无法读取')) }
    image.src = url
  })
}

// 与 01E-R2 一致：手机和平板预览，桌面直接下载。
export function isMobileExport(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function downloadImage(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  try {
    link.href = url
    link.download = file.name
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}


// 仅在用户触发导出后调用；时间戳不参与 React 渲染。
export function createExportFile(blob: Blob, mimeType: 'image/png' | 'image/jpeg'): File {
  return new File([blob], 'life-atlas-' + Date.now() + (mimeType === 'image/png' ? '.png' : '.jpg'), { type: mimeType })
}
