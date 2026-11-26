import { useEffect, useRef, useState } from 'react';
import QrScanner from 'qr-scanner';
import { checkInAttendance } from '../lib/attendance.js';
import { parseAttendanceQr, cameraError } from '../lib/qr.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from './Feedback.jsx';

export function ScannerDialog({ session, onClose, onCheckedIn }) {
  const dialog = useRef(null);
  const video = useRef(null);
  const scanner = useRef(null);
  const alive = useRef(false);
  const inFlight = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [scanned, setScanned] = useState(null);
  const [facing, setFacing] = useState('environment');
  const actions = useRef({ onClose, onCheckedIn });
  actions.current = { onClose, onCheckedIn };

  useEffect(() => {
    alive.current = true;
    const element = dialog.current;
    element.showModal();
    return () => { alive.current = false; element.close(); scanner.current?.destroy(); };
  }, []);

  async function submitPayload(payload) {
    if (inFlight.current || !alive.current) return;
    scanner.current?.stop();
    let parsed;
    try { parsed = parseAttendanceQr(payload, session.id); }
    catch (issue) { setError(issue.message); return; }
    inFlight.current = true; setBusy(true); setError(''); setScanned(parsed);
    try {
      const receipt = await checkInAttendance(parsed.sessionId, parsed.token);
      if (alive.current) actions.current.onCheckedIn(receipt);
    } catch (issue) { if (alive.current) setError(friendlyError(issue)); }
    finally { inFlight.current = false; if (alive.current) setBusy(false); }
  }
  // Rebuild only after a deliberate retry or camera switch. No permission is
  // requested until the student has chosen Scan & check in.
  useEffect(() => {
    let disposed = false;
    setStarting(true); setError(''); setScanned(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera scanning needs HTTPS or localhost. You can also scan a QR image below.');
      setStarting(false); return;
    }
    const camera = new QrScanner(video.current, result => {
      if (!disposed) void submitPayload(result.data);
    }, { preferredCamera: facing, maxScansPerSecond: 5, returnDetailedScanResult: true });
    scanner.current = camera;
    camera.start().then(() => {
      if (disposed) camera.destroy(); else setStarting(false);
    }).catch(issue => {
      if (!disposed) { setStarting(false); setError(cameraError(issue)); }
    });
    return () => { disposed = true; camera.destroy(); if (scanner.current === camera) scanner.current = null; };
  }, [session.id, attempt, facing]);

  async function scanImage(event) {
    const image = event.target.files?.[0];
    event.target.value = '';
    if (!image || inFlight.current) return;
    scanner.current?.stop(); setStarting(false); setError(''); setScanned(null);
    if (image.size > 10 * 1024 * 1024) { setError('Choose a QR image smaller than 10 MB.'); return; }
    inFlight.current = true; setBusy(true);
    let payload;
    try { payload = (await QrScanner.scanImage(image, { returnDetailedScanResult: true })).data; }
    catch { if (alive.current) setError('No readable QR code was found. Choose a clear image or scan again.'); }
    finally { inFlight.current = false; if (alive.current) setBusy(false); }
    if (payload && alive.current) await submitPayload(payload);
  }
  return <dialog ref={dialog} className="scanner-dialog" aria-labelledby="scanner-title" onCancel={event => { event.preventDefault(); actions.current.onClose(); }}>
    <div className="panel-heading"><div><h2 id="scanner-title">Scan &amp; check in</h2><p className="muted">{session.course_code} · {session.lecturer_name}</p></div><button className="button compact" onClick={onClose}>Close</button></div>
    <div className="scanner-view"><video ref={video} playsInline muted aria-label="Camera preview" />{starting && <p role="status">Starting camera…</p>}</div>
    {busy && <p role="status">Confirming attendance…</p>}
    <Feedback error={error} />
    <div className="form-actions spaced-button">
      {error && scanned && <button className="button primary" disabled={busy} onClick={() => submitPayload(`smartattend:v1:${scanned.sessionId}:${scanned.token}`)}>Retry check-in</button>}
      <button className="button" disabled={busy} onClick={() => setAttempt(value => value + 1)}>Scan again</button>
      <button className="button" disabled={busy} onClick={() => setFacing(value => value === 'environment' ? 'user' : 'environment')}>Switch camera</button>
      <label className={`button qr-image-input ${busy ? 'disabled' : ''}`}>Scan QR image<input type="file" accept="image/*" disabled={busy} onChange={scanImage} /></label>
    </div>
  </dialog>;
}
