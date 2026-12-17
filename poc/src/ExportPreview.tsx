import { useEffect, useRef, useState } from 'react'
import './exportPreview.css'

export type ExportResult = {
  file: File
  url: string
  width: number
  height: number
}

type Props = { result: ExportResult; onDismiss: () => void }

// 只检测实际文件，不将网页地址作为分享内容；异常时保留长按图片保存路径。
function canShareImage(file: File): boolean {
  try {
    return typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

export function ExportPreview({ result, onDismiss }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const sharingRef = useRef(false)
  const [sharing, setSharing] = useState(false)
  const [supported] = useState(() => canShareImage(result.file))
  const [message, setMessage] = useState('图片已经生成，尚未保存到设备。')

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  // 必须在用户点击事件中调用 share，不在异步画布生成后自动调用。
  async function shareImage() {
    if (sharingRef.current) return
    if (!canShareImage(result.file)) {
      setMessage('当前浏览器不支持文件分享。请长按图片保存到相册；必要时改用 Safari。')
      return
    }
    sharingRef.current = true
    setSharing(true)
    try {
      await navigator.share({ files: [result.file] })
      // share 返回成功不等于已经保存到相册或发送给联系人。
      setMessage('系统分享操作已返回，请在相册或目标 APP 中确认结果。')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setMessage('分享已取消或未选择目标，图片仍可继续保存。')
      } else {
        setMessage('系统分享未完成。请重试，或长按图片保存到相册。')
      }
    } finally {
      sharingRef.current = false
      setSharing(false)
    }
  }

  return (
    <dialog className="export-preview-dialog" ref={dialogRef} aria-labelledby="export-preview-title"
      onCancel={event => { event.preventDefault(); if (!sharingRef.current) onDismiss() }}>
      <div className="export-preview-content">
        <header className="export-preview-header">
          <h2 id="export-preview-title">导出作品</h2>
          <button type="button" className="secondary" disabled={sharing} onClick={onDismiss}>返回编辑</button>
        </header>
        <p className="export-preview-meta">{result.file.type === 'image/png' ? 'PNG' : 'JPG'} · 目标尺寸 {result.width} × {result.height} · {(result.file.size / 1024).toFixed(0)} KB</p>
        {/* 使用普通 img，使浏览器可以提供原生长按图片菜单；不套用编辑画布手势。 */}
        <img className="export-preview-image" src={result.url} alt="已生成的作品图片，可尝试长按保存" />
        <p className="export-preview-hint">{supported ? '长按图片可保存到相册，也可点击「保存／分享图片」，在系统菜单中保存图像或选择目标 APP。' : '当前浏览器未提供文件分享能力。请长按上方图片保存到相册；必要时改用 Safari。'}</p>
        {supported && <div className="export-preview-actions">
          <button type="button" disabled={sharing} onClick={() => void shareImage()}>保存／分享图片</button>
        </div>}
        <p className="export-preview-message" role="status">{sharing ? '正在调用系统分享…' : message}</p>
      </div>
    </dialog>
  )
}
