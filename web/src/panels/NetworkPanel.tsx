import { useState } from 'react';
import { Card, Search, Status, muted, num, useData } from './shared';
import { SocialNetwork } from './SocialNetwork';
import { SocialInsights } from './SocialInsights';
import type { Social } from './Social';

export default function NetworkPanel() {
  const [topic, setTopic] = useState('IHSG');
  const result = useData<Social>(`/api/social?q=${encodeURIComponent(topic)}`);
  const data = result.data;
  return <div className="grid gap-5"><Search initial="IHSG" title="Topik jaringan" quick={['IHSG', 'rupiah', 'kedelai', 'Danantara']} onSearch={setTopic}/>
    <Card title="Jaringan & buzzer" info="Peta hanya memakai relasi mention, balasan, repost, dan kutipan yang benar-benar diberikan sumber. Kesamaan pola bukan bukti koordinasi, identitas buzzer, atau niat akun. Akun media/otomatis dibedakan dari warga.">
      {!data ? <Status error={result.error}/> : !data.network?.edges.length ? <Status empty="Belum ada relasi yang tersedia dalam sampel."/> : <><p className={`${muted} mt-3`}>{num(data.network.nodes.length, 0)} akun · {num(data.network.edges.length, 0)} jenis relasi teramati{data.network.truncated ? ' · sampel dibatasi' : ''}</p><SocialNetwork nodes={data.network.nodes} edges={data.network.edges} posts={data.posts}/></>}
    </Card>
    {data?.insights && <SocialInsights data={data.insights}/>}
    {data && <Card title="Pola yang perlu ditinjau"><p className={muted}>{data.origins.verdict} Pola serupa dapat terjadi secara organik; rincian berikut adalah petunjuk untuk pemeriksaan, bukan tuduhan.</p>{data.origins.narratives.filter(n => n.signals.length).slice(0, 10).map((n,i) => <div key={i} className="mt-3 border-t border-[var(--line-hair)] pt-3 text-sm"><strong>{n.suspicionLabel} · {num(n.uniqueAuthors, 0)} akun</strong><p>{n.firstPost.text.slice(0, 240)}</p><p className={muted}>{n.signals.join(' · ')}</p></div>)}{!data.origins.narratives.some(n => n.signals.length) && <p className={`${muted} mt-3`}>Tidak ada indikasi yang dapat diuraikan pada sampel ini.</p>}</Card>}
  </div>;
}
