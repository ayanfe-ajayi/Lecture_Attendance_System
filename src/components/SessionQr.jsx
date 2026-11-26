import { useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useResource } from '../hooks/useResource.js';
import { sessionQr } from '../lib/attendance.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from './Feedback.jsx';
import { attendanceLink } from '../lib/qr.js';

export function SessionQr({ session, now }) {
  const load = useCallback(() => sessionQr(session.id), [session.id]);
  const { data, error, reload } = useResource(load, 2000);
  // Use the server clock supplied with the challenge, rather than the device's
  // wall clock, to hide stale codes and show the rotation countdown.
  const serverNow = data ? Date.parse(data.server_now) + Math.max(0, now - data.received_at) : 0;
  const valid = data && !error && serverNow < Date.parse(data.expires_at);
  const seconds = data ? Math.max(0, Math.ceil((Date.parse(data.rotates_at) - serverNow) / 1000)) : 0;
  return <div className="session-qr">
    <h3>Scan to mark attendance</h3>
    <Feedback error={error && friendlyError(error)} />
    {valid ? <><div className="qr-image"><QRCodeSVG value={attendanceLink(data.payload)} size={280} level="M" marginSize={4} title="Attendance check-in QR code" /></div><p className="muted">Scan with your phone camera, open the link, and sign in to check in.</p><p className="muted">{seconds ? `New code in ${seconds}s` : 'Refreshing code…'}</p></>
      : error ? <button className="button" onClick={reload}>Retry QR code</button>
        : <div className="qr-placeholder" role="status"><span className="loader" />Loading QR code…</div>}
  </div>;
}
