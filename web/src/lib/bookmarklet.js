export function parseSaveHash(hash) {
  if (!hash.startsWith('#simpan?')) return null;
  const p = new URLSearchParams(hash.slice(8));
  let url = '';
  try { const parsed = new URL(p.get('url') || ''); if (['http:', 'https:'].includes(parsed.protocol)) url = parsed.href.slice(0, 2000); } catch { /* URL kosong atau tidak sah. */ }
  let host = '', account = '';
  if (url) { const u = new URL(url); host = u.hostname.toLowerCase(); try { account = decodeURIComponent(u.pathname).match(/(?:^|\/)@([\w.\-]+)/)?.[1] || ''; } catch { account = ''; } }
  const domain = d => host === d || host.endsWith(`.${d}`);
  const media = ['detik.com','kompas.com','tempo.co','katadata.co.id','cnbcindonesia.com','antaranews.com','projectmultatuli.org','republika.co.id','liputan6.com','kontan.co.id','bisnis.com','cnnindonesia.com','bbc.com','thegeckoproject.org'].some(domain);
  const platform = domain('threads.net') || domain('threads.com') ? 'Threads' : domain('instagram.com') ? 'Instagram' : domain('stockbit.com') ? 'Stockbit' : domain('x.com') || domain('twitter.com') ? 'X' : domain('facebook.com') || domain('fb.com') ? 'Facebook' : domain('tiktok.com') ? 'TikTok' : domain('youtube.com') || domain('youtu.be') ? 'YouTube' : media ? 'Berita/Media' : 'Lainnya';
  return {url, platform, account: account ? `@${account}` : '', text:(p.get('text') || p.get('description') || p.get('title') || '').slice(0,1500), title:(p.get('title') || '').slice(0,300)};
}
export function makeBookmarklet(base) {
  const u = new URL(base); if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('Alamat aplikasi harus berupa URL HTTP atau HTTPS');
  const destination = `${u.origin}/#simpan?`;
  const code = `(()=>{const p=new URLSearchParams({url:location.href,title:(document.querySelector('meta[property="og:title"]')?.content||document.title||'').slice(0,300),text:String(window.getSelection()||'').slice(0,1500),description:(document.querySelector('meta[property="og:description"]')?.content||'').slice(0,1500)});window.open(${JSON.stringify(destination)}+p.toString(),'dukunSimpan','width=720,height=760,scrollbars=yes')})()`;
  return 'javascript:' + code;
}
