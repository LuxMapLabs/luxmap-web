import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useExitTransition } from '../hooks/useExitTransition'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  children: React.ReactNode
  footer?: React.ReactNode
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '5xl'
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  maxWidth = 'md',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isOpen) return
      // Báo cho useModalEscape biết phím này đã có popup nhận, không đóng thêm popup bên dưới
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const { mounted, closing } = useExitTransition(isOpen)
  if (!mounted) return null

  const widthStyles: Record<string, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '5xl': 'max-w-5xl',
  }

  return createPortal(
    <div data-esc-self className={`fixed inset-0 z-[9999] flex items-center justify-center p-4 ${closing ? 'ui-closing pointer-events-none' : ''}`}>
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-fadeIn"
      />

      {/* Dialog Window */}
      <div className={`relative bg-white rounded-2xl shadow-2xl border border-slate-200 w-full ${widthStyles[maxWidth]} z-10 overflow-hidden flex flex-col max-h-[90dvh] md:max-h-[90vh] animate-scaleUp`}>
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
          <h3 className="text-sm font-bold text-slate-900">{title || 'Thông báo'}</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="px-5 py-4 overflow-y-auto flex-1 text-xs text-slate-700 leading-relaxed">
          {children}
        </div>

        {/* Footer Actions */}
        {footer && (
          <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

