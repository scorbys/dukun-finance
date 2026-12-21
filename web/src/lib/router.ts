export function currentDetail() {
  const match = location.pathname.match(
    /^\/(saham|kripto|forex|komoditas|pangan|berita)\/([^/]+)\/?$/,
  );
  if (!match) return null;
  try {
    return { kind: match[1], symbol: decodeURIComponent(match[2]) };
  } catch {
    return null;
  }
}
