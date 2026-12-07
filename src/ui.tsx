import type { LucideIcon } from "lucide-react"
import { ChevronLeft, X } from "lucide-react"
import type { ReactNode } from "react"
import { createPortal } from "react-dom"
import { APP_NAME } from "./config"

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-mark ${compact ? "brand-mark--compact" : ""}`}>
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <defs>
          <linearGradient id="brand-surface" x1="18" y1="8" x2="110" y2="120" gradientUnits="userSpaceOnUse">
            <stop stopColor="#26343B" />
            <stop offset="1" stopColor="#0A171B" />
          </linearGradient>
          <linearGradient id="brand-page" x1="32" y1="32" x2="96" y2="99" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFDF4" />
            <stop offset="1" stopColor="#DFE9E5" />
          </linearGradient>
        </defs>
        <rect width="128" height="128" rx="28" fill="url(#brand-surface)" />
        <rect x="7" y="7" width="114" height="114" rx="22" fill="none" stroke="#FFFFFF" strokeOpacity=".12" />
        <path d="M29 34c12-5 24-4 35 3v58c-11-7-23-8-35-3V34Z" fill="url(#brand-page)" stroke="#071417" strokeWidth="4" strokeLinejoin="round" />
        <path d="M99 34c-12-5-24-4-35 3v58c11-7 23-8 35-3V34Z" fill="url(#brand-page)" stroke="#071417" strokeWidth="4" strokeLinejoin="round" />
        <path d="M64 37v58" stroke="#071417" strokeWidth="4" />
        <path d="M42 54h12M42 66h12M75 54h11M75 66h11" stroke="#4D7770" strokeWidth="4" strokeLinecap="round" />
        <path d="M85 23h20" stroke="#D8BD72" strokeWidth="6" strokeLinecap="round" />
        <circle cx="94" cy="32" r="6" fill="#C8E9E0" stroke="#071417" strokeWidth="3" />
      </svg>
      {!compact && <span>{APP_NAME}</span>}
    </div>
  )
}

export function PageHeader({ title, description, onBack, action }: { title: string; description?: string; onBack?: () => void; action?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-header__row">
        {onBack && <button className="icon-button" onClick={onBack} aria-label="返回"><ChevronLeft size={20} /></button>}
        <div className="page-header__copy">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
    </header>
  )
}

export function Modal({ title, children, onClose, footer, tone = "paper" }: { title: string; children: ReactNode; onClose?: () => void; footer?: ReactNode; tone?: "paper" | "reward" | "danger" }) {
  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.() }}>
      <section className={`modal modal--${tone}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal__top">
          <h2>{title}</h2>
          {onClose && <button className="icon-button" onClick={onClose} aria-label="关闭"><X size={19} /></button>}
        </div>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__footer">{footer}</footer>}
      </section>
    </div>,
    document.body,
  )
}

export function PrimaryButton({ children, icon: Icon, onClick, disabled, type = "button", full = false }: { children: ReactNode; icon?: LucideIcon; onClick?: () => void; disabled?: boolean; type?: "button" | "submit"; full?: boolean }) {
  return <button className={`primary-button ${full ? "primary-button--full" : ""}`} type={type} onClick={onClick} disabled={disabled}>{Icon && <Icon size={18} />}{children}</button>
}

export function SecondaryButton({ children, icon: Icon, onClick, disabled, type = "button", full = false }: { children: ReactNode; icon?: LucideIcon; onClick?: () => void; disabled?: boolean; type?: "button" | "submit"; full?: boolean }) {
  return <button className={`secondary-button ${full ? "secondary-button--full" : ""}`} type={type} onClick={onClick} disabled={disabled}>{Icon && <Icon size={18} />}{children}</button>
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const safe = Math.max(0, Math.min(100, value))
  return (
    <div className="progress-wrap" aria-label={label || "进度"}>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${safe}%` }} /></div>
      {label && <span>{label}</span>}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return <div className="empty-state"><Icon size={28} /><strong>{title}</strong><p>{text}</p></div>
}
