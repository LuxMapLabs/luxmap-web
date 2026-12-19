import React from 'react'

export const LoadError: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-3"
  >
    <span>{message}</span>
    <button type="button" onClick={onRetry} className="font-bold underline cursor-pointer hover:text-rose-900">
      Thử lại
    </button>
  </div>
)
