// This format contains no student identity. Supabase derives that from Auth.
const attendanceQr = /^smartattend:v1:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}):([a-f0-9]{64})$/;

export function parseAttendanceQr(payload, expectedSessionId, origin = window.location.origin) {
  let value = payload;
  if (typeof value === 'string' && !value.startsWith('smartattend:')) {
    try {
      const url = new URL(value);
      if (url.origin !== origin || url.pathname !== '/check-in' || url.search) throw new Error();
      const params = new URLSearchParams(url.hash.slice(1));
      if (params.getAll('session').length !== 1 || params.getAll('token').length !== 1) throw new Error();
      value = `smartattend:v1:${params.get('session')}:${params.get('token')}`;
    } catch { throw new Error('This is not a SmartAttend attendance QR code.'); }
  }
  const match = typeof value === 'string' && value.match(attendanceQr);
  if (!match) throw new Error('This is not a SmartAttend attendance QR code.');
  if (expectedSessionId && match[1] !== expectedSessionId) throw new Error('This code is for another session. Scan the code for your selected class.');
  return { sessionId: match[1], token: match[2] };
}

export function attendanceLink(payload, origin = window.location.origin) {
  const { sessionId, token } = parseAttendanceQr(payload, undefined, origin);
  // Fragments stay in the browser rather than appearing in hosting request logs.
  return `${origin}/check-in#session=${sessionId}&token=${token}`;
}

export function cameraError(issue) {
  if (issue?.name === 'NotAllowedError' || /permission|denied/i.test(String(issue))) return 'Camera access was denied. Allow camera access in your browser settings, then try again.';
  if (issue?.name === 'NotFoundError' || /not found|no camera/i.test(String(issue))) return 'No camera was found on this device.';
  if (issue?.name === 'NotReadableError') return 'Your camera is in use. Close other camera apps and try again.';
  return 'The camera could not start. Check your camera permissions and try again.';
}
