import { ListRow } from "../components/ListRow";
import { Change } from "../components/Change";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "../components/ui/button";
import { FactorBars } from "./FactorBars";
import {
  Card,
  Search,
  Spark,
  Stats,
  Status,
  Table,
  button,
  controls,
  get,
  grid,
  input,
  label,
  linkedValue,
  muted,
  num,
  rows,
  time,
  useData,
  webLink,
} from "./shared";
import { FieldSelect } from "./FieldSelect";
import { SocialNetwork } from './SocialNetwork';
import { SocialTools } from './SocialTools';
import { SocialVolume } from './SocialVolume';
import { SocialInsights, type Insights } from './SocialInsights';

type Post = {
  text: string;
  author?: string;
  authorUrl?: string;
  url?: string;
  platform: string;
  publishedAt: number;
  accountType?: string;
};
export type Social = {
  insights?: Insights;
  marketCorrelation?: { status: string; snapshots: number; source?: string; results: { metric: string; lag: number; correlation: number; pAdjusted: number; n: number }[] };
  sentiment: { score: number; count: number };
  buzz: {
    label: string;
    level: number | null;
    last24h: number;
    dailyBaseline: number;
    baselinePosts?: number;
    baselineDays?: number;
    accounts?: number;
  };
  impact: string;
  byPlatform: { platform: string; sentiment: number; count: number }[];
  origins: {
    coordinationShare: number;
    verdict: string;
    narratives: {
      size: number;
      suspicion: number;
      suspicionLabel: string;
      uniqueAuthors: number;
      platforms: string[];
      signals: string[];
      firstPost: Post;
    }[];
  };
  posts: Post[];
  sources?: Record<string, string>;
  audiences?: { warga: { accounts: number; sentiment: { score: number; count: number }; buzz: { level: number | null; label: string } }; media: { accounts: number; sentiment: { score: number; count: number }; buzz: { level: number | null; label: string } }; duplicatesRemoved: number; relevanceRemoved: number };
  network?: {
    nodes: { id: string; author: string; platform: string; degree: number; posts: number; accountType: string; community: string }[];
    edges: { source: string; target: string; count: number; type: string }[];
    truncated: boolean;
  };
  trend?: { days: string[]; series: { platform: string; counts: number[] }[] };
};

export default function SocialPanel() {
  const initial = linkedValue("IHSG");
  const [topic, setTopic] = useState(initial);
  const [raw, setRaw] = useState("");
  const [platform, setPlatform] = useState("Instagram");
  const [imported, setImported] = useState<{
    data?: Social;
    error?: string;
  } | null>();
  const data = useData<Social>(`/api/social?q=${encodeURIComponent(topic)}`);
  async function importPosts(event: FormEvent) {
    event.preventDefault();
    setImported(null);
    try {
      const result = await get<Social>("/api/social/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw, platform }),
      });
      setImported({ data: result });
    } catch (error) {
      setImported({
        error:
          error instanceof Error ? error.message : "Gagal menganalisis impor.",
      });
    }
  }
  return (
    <div className={rows}>
      <div>
        <Search
          initial={initial}
          title="Topik medsos"
          quick={["IHSG", "BBCA", "GOTO", "Bitcoin", "Solana"]}
          onSearch={setTopic}
        />
      </div>
      <SocialTools topic={topic} />
      {data.data ? (
        <SocialView data={data.data} />
      ) : (
        <Status error={data.error} />
      )}
      <div data-write-action><Card title="Impor postingan">
        <details>
          <summary className="cursor-pointer text-sm">
            Analisis postingan dari platform lain
          </summary>
          <form className="mt-4 grid gap-3" onSubmit={importPosts}>
            <textarea
              required
              aria-label="Postingan"
              className={input}
              rows={4}
              value={raw}
              placeholder="Tanggal dan waktu | @akun | Teks postingan"
              onChange={(event) => setRaw(event.target.value)}
            />
            <div className={controls}>
              <FieldSelect
                title="Platform impor"
                value={platform}
                onChange={setPlatform}
                options={[
                  "Instagram",
                  "Facebook",
                  "TikTok",
                  "WhatsApp",
                  "Telegram",
                  "X/Twitter",
                  "Lainnya",
                ].map((item) => [item, item])}
              />
              <Button
                variant="outline"
                disabled={imported === null}
                className={button}
              >
                Analisis impor
              </Button>
            </div>
          </form>
          {imported?.data ? (
            <SocialView data={imported.data} />
          ) : (
            imported !== undefined && <Status error={imported?.error} />
          )}
        </details>
      </Card></div>
    </div>
  );
}

function SocialView({ data }: { data: Social }) {
  const [postPlatform, setPostPlatform] = useState("semua");
  const [postAudience, setPostAudience] = useState("warga");
  const [postOrder, setPostOrder] = useState("terbaru");
  const platforms = [
    ...new Set(data.posts.map((post) => post.platform)),
  ].sort();
  const posts = data.posts
    .filter(
      (post) => (postPlatform === "semua" || post.platform === postPlatform) && (postAudience === 'semua' || post.accountType === postAudience),
    )
    .sort((a, b) =>
      postOrder === "terbaru"
        ? b.publishedAt - a.publishedAt
        : a.publishedAt - b.publishedAt,
    );
  const narratives = data.origins.narratives
    .filter((item) => item.size >= 2 || item.suspicion >= 30)
    .slice(0, 12);
  return (
    <div className={rows}>
      <Stats
        items={[
          ["Keriuhan warga", <TooltipProvider><Tooltip><TooltipTrigger asChild><span tabIndex={0}>{data.buzz.level === null ? data.buzz.label : `${num(data.buzz.level)}/100 · ${data.buzz.label}`}</span></TooltipTrigger><TooltipContent>{`Relatif sampel: postingan 24 jam terakhir (${data.buzz.last24h}) ÷ rata-rata per hari pada 6 hari sebelumnya (${num(data.buzz.dailyBaseline, 1)}; ${data.buzz.baselinePosts ?? 0} postingan). Sampel: ${data.buzz.accounts ?? data.audiences?.warga.accounts ?? 0} akun, ${data.sentiment.count} postingan. Perlu ≥30 akun, ≥50 postingan, ≥10 postingan di masing-masing periode, dan aktivitas pada ≥3 hari baseline. Cakupan sumber dapat berubah.`}</TooltipContent></Tooltip></TooltipProvider>],
          ["Sentimen warga", <Change value={data.sentiment.score} unit="" />],
          ["Suara warga", `${num(data.audiences?.warga.accounts ?? 0, 0)} akun`],
          ["Indikasi koordinasi warga", data.sentiment.count ? `${num(data.origins.coordinationShare * 100)}%` : "Belum dianalisis"],
        ]}
      />
      <SocialVolume posts={data.posts} />
      {data.marketCorrelation && <Card title="Hubungan percakapan dan pasar"><p className={muted}>{data.marketCorrelation.status} · {data.marketCorrelation.snapshots} hari sampel tersimpan{data.marketCorrelation.source ? ` · sumber harga ${data.marketCorrelation.source}` : ''}</p>{data.marketCorrelation.results.map(r => <p key={`${r.metric}-${r.lag}`} className="mt-2 text-sm">{r.metric === 'count' ? 'Jumlah postingan' : 'Sentimen'} · jeda {r.lag} hari · r {num(r.correlation, 2)} · p terkoreksi {num(r.pAdjusted, 3)} · {r.n} pasangan hari</p>)}<p className={muted}>Eksplorasi sampel, bukan sebab-akibat atau rekomendasi. Uji permutasi dua sisi mengasumsikan observasi independen; perubahan cakupan dan waktu pengambilan sampel dapat membiaskan hasil. Delapan pengujian dikoreksi Bonferroni.</p></Card>}
      <Card title="Sikap dan jangkauan"><p className={muted}>Sikap pro/kontra belum dapat disimpulkan dari sentimen umum. Jangkauan tidak tersedia dari data publik; jumlah interaksi teramati bukan jumlah orang yang melihat.</p></Card>
      <div className={grid}>
        <Card title="Sentimen per platform">
          <p className={muted}>Threads: belum dianalisis (API menunggu akses). Judul Google News tidak dihitung sebagai postingan.</p>
          {data.byPlatform.length ? (
            <FactorBars
              sentiment
              items={data.byPlatform.map((item) => [
                item.platform,
                item.sentiment,
              ])}
            />
          ) : (
            <Status empty="Belum ada postingan terukur." />
          )}
          <p className={`mt-4 ${muted}`}>{data.impact}</p>
          {!!data.trend?.series.length && (
            <div className="mt-4">
              <h3 className={`mb-2 ${label}`}>Aktivitas per platform</h3>
              <Table headers={["Platform", "Posting (total sampel)", "Perubahan harian", "Tren 7 hari"]}>
                {data.trend.series.map((series) => (
                  <ListRow
                    key={series.platform}
                    sortValues={[
                      series.platform,
                      data.byPlatform.find((p) => p.platform === series.platform)?.count ?? 0,
                      series.counts.length > 1 && series.counts.at(-2)
                        ? ((series.counts.at(-1) ?? 0) / series.counts.at(-2)! -
                            1) *
                          100
                        : null,
                    ]}
                    title={`Aktivitas ${series.platform}; grafik menunjukkan jumlah pembahasan dari waktu ke waktu.`}
                  >
                    <td>{series.platform}</td>
                    <td>{num(data.byPlatform.find((p) => p.platform === series.platform)?.count ?? 0, 0)}</td>
                    <td>
                      {series.counts.length > 1 && (series.counts.at(-2) ?? 0) >= 10 && (series.counts.at(-1) ?? 0) >= 10 ? <Change
                        value={
                          series.counts.length > 1 && series.counts.at(-2)
                            ? ((series.counts.at(-1) ?? 0) /
                                series.counts.at(-2)! -
                                1) *
                              100
                            : null
                        }
                      /> : `${series.counts.at(-1) ?? 0} vs ${series.counts.at(-2) ?? 0} postingan`}
                    </td>
                    <td>
                      <Spark values={series.counts} />
                    </td>
                  </ListRow>
                ))}
              </Table>
            </div>
          )}
        </Card>
        <Card title="Pelacakan narasi">
          {narratives.length ? (
            <ul className="divide-y divide-[var(--line-hair)]">
              {narratives.map((item, i) => (
                <ListRow
                  as="li"
                  className="py-4"
                  key={i}
                  title="Narasi yang terlacak"
                >
                  <div className="inline-block rounded border border-[var(--line-hair)] px-2 py-1 text-xs text-[var(--text-secondary)]">
                    {item.suspicionLabel} · {num(item.suspicion)}/100
                  </div>
                  <blockquote className="my-2 text-sm">
                    “{item.firstPost.text.slice(0, 260)}”
                  </blockquote>
                  <p className={muted}>
                    Pertama ·{" "}
                    <a
                      href={webLink(
                        item.firstPost.authorUrl || item.firstPost.url,
                      )}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.firstPost.author || "Akun tidak diketahui"}
                    </a>{" "}
                    · {item.firstPost.platform}
                  </p>
                  <p className={muted}>
                    {num(item.uniqueAuthors)} akun · {item.platforms.join(", ")}
                    {item.signals.length
                      ? ` · ${item.signals.join(" · ")}`
                      : ""}
                  </p>
                </ListRow>
              ))}
            </ul>
          ) : (
            <Status empty="Belum ada narasi berulang." />
          )}
          <p className={`mt-3 ${muted}`}>{data.origins.verdict}</p>
        </Card>
      </div>
      <Card title="Relasi akun teramati">
        <p className={muted}>Relasi dihitung dari mention dan balasan yang diberikan API, bukan bukti koordinasi. Data ini hanya mencakup sampel yang berhasil dikumpulkan.</p>
        {data.network?.edges.length ? (
          <p className="mt-2 text-sm">{num(data.network.nodes.length, 0)} akun · {num(data.network.edges.length, 0)} relasi{data.network.truncated ? " · sampel dibatasi" : ""}</p>
        ) : <Status empty="Belum ada relasi yang tersedia dalam sampel." />}
        {data.network && <SocialNetwork nodes={data.network.nodes} edges={data.network.edges} posts={data.posts} />}
      </Card>
      {data.insights && <SocialInsights data={data.insights} />}
      {data.audiences && <Card title="Media dan akun otomatis"><p className={muted}>Klasifikasi berdasarkan pola nama akun dan judul dengan tautan; dapat keliru. Media dan otomatis dikeluarkan dari indikator koordinasi warga. {data.audiences.duplicatesRemoved} postingan identik per akun dihapus; {data.audiences.relevanceRemoved} postingan tersaring karena konteks topik pangan.</p><p className="mt-2 text-sm">{num(data.audiences.media.accounts, 0)} akun · {num(data.audiences.media.sentiment.count, 0)} postingan · sentimen {num(data.audiences.media.sentiment.score)} · keriuhan {data.audiences.media.buzz.level === null ? data.audiences.media.buzz.label : `${num(data.audiences.media.buzz.level)}/100`}</p></Card>}
      {data.sources && <Card title="Status sumber"><ul className={muted}>{Object.entries(data.sources).map(([name, status]) => <li key={name}>{name}: {status}</li>)}</ul></Card>}
      <Card title="Postingan terbaru">
        <div className={`${controls} mb-3`}>
          <FieldSelect title="Jenis akun" value={postAudience} onChange={setPostAudience} options={[["warga", "Warga"], ["media", "Media/otomatis"], ["semua", "Semua akun"]]} />
          <FieldSelect
            title="Filter platform"
            value={postPlatform}
            onChange={setPostPlatform}
            options={[
              ["semua", "Semua platform"],
              ...platforms.map((platform): [string, string] => [
                platform,
                platform,
              ]),
            ]}
          />
          <FieldSelect
            title="Urutan postingan"
            value={postOrder}
            onChange={setPostOrder}
            options={[
              ["terbaru", "Terbaru"],
              ["terlama", "Terlama"],
            ]}
          />
        </div>
        {posts.length ? (
          <ul className="divide-y divide-[var(--line-hair)]">
            {posts.slice(0, 24).map((item, i) => (
              <ListRow
                as="li"
                className="py-3 text-sm"
                key={i}
                title={`Postingan ${item.platform}`}
              >
                <p>{item.text}</p>
                <a
                  className={label}
                  href={webLink(item.url)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.platform} · {item.author} · {time(item.publishedAt)}
                </a>
              </ListRow>
            ))}
          </ul>
        ) : (
          <Status empty="Tidak ada postingan." />
        )}
      </Card>
      <p className={muted}>
        Indikasi koordinasi didasarkan pada kesamaan pola unggahan dan hanya
        mencakup postingan yang berhasil dikumpulkan.
      </p>
    </div>
  );
}
