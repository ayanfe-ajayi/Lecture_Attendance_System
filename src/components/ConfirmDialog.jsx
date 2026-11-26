import { useEffect, useRef } from 'react';

export function ConfirmDialog({ title, children, actionLabel, onConfirm, onCancel, busy, error }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
    return () => { element.close(); };
  }, []);
  return <dialog ref={dialog} className="confirm-dialog" aria-labelledby="confirm-title"
    aria-describedby="confirm-description" onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h2 id="confirm-title">{title}</h2>
    <p id="confirm-description">{children}</p>
    {error && <div className="notice error" role="alert">{error}</div>}
    <div className="form-actions"><button className="button" onClick={onCancel} disabled={busy} autoFocus>Cancel</button>
      <button className="button primary" onClick={onConfirm} disabled={busy}>{busy ? 'Please wait…' : actionLabel}</button></div>
  </dialog>;
}
