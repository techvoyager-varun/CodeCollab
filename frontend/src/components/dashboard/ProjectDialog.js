'use client';
import { useEffect, useId, useRef } from 'react';

export default function ProjectDialog({ title, busy, onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-busy={busy}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-auto border border-brand-borderActive bg-brand-surface1 p-5 text-sm text-brand-text1 backdrop:bg-black/70 sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-xl font-bold">{title}</h2>
        <button type="button" aria-label="Close" disabled={busy} onClick={onClose}
          className="size-9 shrink-0 text-xl text-brand-text2 hover:bg-brand-surface2 hover:text-brand-text1">×</button>
      </div>
      {children}
    </dialog>
  );
}
