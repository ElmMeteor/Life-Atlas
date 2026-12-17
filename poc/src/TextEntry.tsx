import { useEffect, useRef, useState } from 'react'
import { validRecordDate } from './templateModel'
import './textEntry.css'

type Props = { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; type?: 'text' | 'date' }

// 手机输入使用独立的原生对话框，避免键盘压缩画布与嵌套滚动区。
// 桌面仍可直接在表单输入。日期控件复用统一校验。
export function TextEntry({ label, value, onChange, multiline = false, type = 'text' }: Props) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(value)
  const dialog = useRef<HTMLDialogElement>(null)
  const valid = type !== 'date' || validRecordDate(pending)

  useEffect(() => {
    if (!open) return
    const el = dialog.current
    if (!el) return
    const viewport = window.visualViewport
    const oldOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const fit = () => {
      el.style.setProperty('--entry-height', (viewport?.height ?? window.innerHeight) + 'px')
      el.style.setProperty('--entry-top', (viewport?.offsetTop ?? 0) + 'px')
      el.style.setProperty('--entry-left', (viewport?.offsetLeft ?? 0) + 'px')
      el.style.setProperty('--entry-width', (viewport?.width ?? window.innerWidth) + 'px')
    }
    fit()
    el.showModal()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    return () => {
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
      if (el.open) el.close()
      document.body.style.overflow = oldOverflow
    }
  }, [open])

  function start() {
    setPending(value)
    setOpen(true)
  }

  function finish() {
    if (!valid) return
    onChange(pending)
    setOpen(false)
  }

  return <div className="text-entry">
    <label className="text-entry-desktop">{label}
      {multiline ? <textarea rows={4} value={value} onChange={e => onChange(e.target.value)} /> :
        <input type={type} min={type === 'date' ? '0001-01-01' : undefined} max={type === 'date' ? '9999-12-31' : undefined}
          value={value} onChange={e => { if (type !== 'date' || validRecordDate(e.target.value)) onChange(e.target.value) }} />}
    </label>
    <div className="text-entry-mobile">
      <span>{label}</span>
      <button type="button" className="text-entry-trigger" onClick={start}>{value || '点击填写'}</button>
    </div>
    {open && <dialog ref={dialog} className="text-entry-dialog" aria-label={'编辑' + label}
      onCancel={e => { e.preventDefault(); setOpen(false) }}>
      <header className="text-entry-head">
        <button type="button" className="secondary" onClick={() => setOpen(false)}>取消</button>
        <strong>编辑{label}</strong>
        <button type="button" disabled={!valid} onClick={finish}>完成</button>
      </header>
      <label className="text-entry-field">{label}
        {type === 'date' ? <input type="date" min="0001-01-01" max="9999-12-31" value={pending}
          onChange={e => setPending(e.target.value)} /> :
          <textarea rows={5} value={pending} onChange={e => setPending(e.target.value)} placeholder={'请输入' + label} />}
      </label>
      {!valid && <p role="alert">请选择有效日期。</p>}
    </dialog>}
  </div>
}
