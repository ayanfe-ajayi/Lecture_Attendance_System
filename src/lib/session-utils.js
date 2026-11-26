export function effectiveSessionStatus(session, now = Date.now()) {
  return session.status === 'ACTIVE' && Date.parse(session.expires_at) <= now ? 'CLOSED' : session.status;
}
export function remainingTime(expiresAt, now = Date.now()) {
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
export const formatTime = date => new Date(date).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
