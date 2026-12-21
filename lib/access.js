// Socket peer only: forwarded headers and Host are intentionally ignored.
export function canWrite(remoteAddress) {
  return remoteAddress === '127.0.0.1' || remoteAddress === '::1' || remoteAddress === '::ffff:127.0.0.1';
}
export function mutatingMethod(method) { return !['GET','HEAD','OPTIONS'].includes(String(method || '').toUpperCase()); }
