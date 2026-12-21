import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, ExternalLink } from "lucide-react";
import { ListRow } from "../components/ListRow";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../components/ui/tooltip";
import { FieldSelect } from "./FieldSelect";
import { newsPath } from "../lib/news-route";
import { Card, Status, label, muted, time, useData, webLink } from "./shared";

export type Article = {
  title: string;
  source?: string;
  link?: string;
  publishedAt: number;
  sentiment?: number;
  highImpact?: string[];
  category?: string;
  food?: boolean;
  sourceType?: string;
};
type Feed = { items: Article[]; errors?: { source: string }[] };
const categories = [
  "Pasar & Ekonomi",
  "Kebijakan & Politik",
  "Global",
  "Kripto",
  "Komoditas & Pangan",
  "Ekonomi rumah tangga",
];
const sentimentName = (score: number) =>
  score > 0.15 ? "positif" : score < -0.15 ? "negatif" : "netral";
function Sentiment({ score }: { score: number }) {
  const kind = sentimentName(score);
  const Icon =
    kind === "positif"
      ? ArrowUpRight
      : kind === "negatif"
        ? ArrowDownRight
        : Minus;
  return (
    <span
      className={`inline-flex items-center gap-1 ${kind === "positif" ? "text-[var(--up)]" : kind === "negatif" ? "text-[var(--down)]" : "text-[var(--text-muted)]"}`}
      aria-label={`Sentimen ${kind}`}
    >
      <Icon size={13} aria-hidden="true" />
      {kind}
    </span>
  );
}
export function ArticleList({ items }: { items: Article[] }) {
  if (!items.length) return <Status empty="Belum ada berita terkait." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <tbody>
          {items.map((item, i) => {
            const link = webLink(item.link);
            const hasSentiment = typeof item.sentiment === "number" && Number.isFinite(item.sentiment);
            return (
              <ListRow
                key={`${item.link || item.title}-${i}`}
                title={hasSentiment ? `Sentimen judul ${sentimentName(item.sentiment!)}; bukan prediksi harga` : undefined}
                onOpen={() => location.assign(newsPath(item))}
              >
                <td
                  className={`w-20 border-b border-[var(--line-hair)] py-3 align-top ${label}`}
                >
                  {time(item.publishedAt)}
                </td>
                <td className="border-b border-[var(--line-hair)] py-3 text-sm">
                  <a className="!text-[var(--text-primary)] hover:underline" href={newsPath(item)} onClick={event => event.stopPropagation()}>{item.title}</a>
                  {link && <TooltipProvider><Tooltip><TooltipTrigger asChild><a className="ml-2 inline-flex min-h-7 min-w-7 items-center justify-center" href={link} target="_blank" rel="noreferrer" aria-label={`Buka artikel asli di ${item.source || "media"}`} onClick={event => event.stopPropagation()}><ExternalLink size={15} /></a></TooltipTrigger><TooltipContent>Buka artikel asli di {item.source || "media"}</TooltipContent></Tooltip></TooltipProvider>}
                  <div
                    className={`${muted} mt-1 flex flex-wrap items-center gap-x-2 gap-y-1`}
                  >
                    <span>Sumber: {item.source || "Media"}</span>{item.source?.startsWith('GDELT ·') && <a href="https://www.gdeltproject.org/" target="_blank" rel="noreferrer" className="underline">Data oleh GDELT Project</a>}{item.sourceType === "riset_investigasi" && <span className="rounded border border-blue-400 px-1 text-blue-500">Riset & investigasi · temuan bukan putusan resmi</span>}
                    {(item.food || hasSentiment) && <span className="rounded border border-current px-1">
                      {item.food ? (/\b(harga|pangan)\b/i.test(item.title) && /\b(naik|melonjak|melambung|mahal)\b/i.test(item.title) && !/\b(tak|tidak|belum|bukan)\s+(?:\w+\s+){0,2}(naik|melonjak|melambung|mahal)\b/i.test(item.title) ? 'Tekanan harga ▲' : 'Berita pangan') : <Sentiment score={item.sentiment!} />}
                    </span>}
                    {Boolean(item.highImpact?.length) && (
                      <span className="rounded border border-[var(--line-hair)] px-1 text-[10px] text-[var(--text-secondary)]">
                        BERDAMPAK TINGGI
                      </span>
                    )}
                  </div>
                </td>
              </ListRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
/** Letakkan dalam panel masing-masing aset; backend mencari alias dan membatasi lima. */
export function RelatedNews({ asset }: { asset: string }) {
  const feed = useData<Feed>(
    asset ? `/api/news?asset=${encodeURIComponent(asset)}` : "",
  );
  return (
    <Card title="Berita terkait">
      {feed.data ? (
        <ArticleList items={feed.data.items.slice(0, 5)} />
      ) : (
        <Status error={feed.error} />
      )}
    </Card>
  );
}
const control =
  "rounded border border-[var(--line-strong)] bg-[var(--bg-base)] px-3 py-2 text-sm";
export default function NewsPage() {
  const feed = useData<Feed>("/api/news", 10 * 60_000);
  const [category, setCategory] = useState("");
  const [media, setMedia] = useState("");
  const [sentiment, setSentiment] = useState("");
  const [impact, setImpact] = useState(false);
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");
  const items = useMemo(() => feed.data?.items ?? [], [feed.data?.items]);
  const limitedFeed = items.length > 0 && items.every(item => item.category === undefined && item.sentiment === undefined && item.highImpact === undefined && item.food === undefined);
  const mediaOptions = useMemo(
    () =>
      [
        ...new Set(
          items
            .map((item) => item.source)
            .filter((source): source is string => !!source),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const filtered = items
    .filter(
      (item) =>
        (!category || item.category === category) &&
        (!media || item.source === media) &&
        (!sentiment || (typeof item.sentiment === "number" && Number.isFinite(item.sentiment) && sentimentName(item.sentiment) === sentiment)) &&
        (!impact || !!item.highImpact?.length) &&
        (!search.trim() ||
          `${item.title} ${item.source || ""}`
            .toLocaleLowerCase("id-ID")
            .includes(search.trim().toLocaleLowerCase("id-ID"))),
    )
    .sort(
      (a, b) =>
        (sortOrder === "newest" ? -1 : 1) *
        (a.publishedAt - b.publishedAt),
    );
  const groups = new Map<string, Article[]>();
  for (const item of filtered) {
    const day = new Date(item.publishedAt).toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    groups.set(day, [...(groups.get(day) || []), item]);
  }
  return (
    <div className="grid gap-5">
      {items.some((item) => typeof item.sentiment === "number" && Number.isFinite(item.sentiment) && sentimentName(item.sentiment) !== "netral") && (
        <Card freshness="berita" title="Ringkasan sentimen per kategori">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {categories.map((name) => {
              const subset = items.filter((item): item is Article & {sentiment:number} => item.category === name && typeof item.sentiment === "number" && Number.isFinite(item.sentiment));
              const mean = subset.length
                ? subset.reduce((sum, item) => sum + item.sentiment, 0) /
                  subset.length
                : 0;
              return (
                <div
                  className="flex items-center gap-2 text-xs"
                  key={name}
                >
                  <div className={label}>{name}</div>
                  <div className="text-xs">
                    {subset.length ? (
                      <Sentiment score={mean} />
                    ) : (
                      "Belum ada berita"
                    )}
                  </div>
                  <div className={muted}>{subset.length} berita</div>
                </div>
              );
            })}
          </div>
          <p className={`${muted} mt-3`}>
            Sentimen dihitung dari kata dalam judul; bukan prediksi arah harga.
          </p>
        </Card>
      )}
      <Card freshness="berita" title="Semua berita">
        <div className="mb-4 flex flex-wrap gap-2">
          {!limitedFeed && <FieldSelect
            title="Kategori berita"
            value={category}
            onChange={setCategory}
            options={[
              ["", "Semua kategori"],
              ...categories.map((v): [string, string] => [v, v]),
            ]}
          />}
          <FieldSelect
            title="Media"
            value={media}
            onChange={setMedia}
            options={[
              ["", "Semua media"],
              ...mediaOptions.map((v): [string, string] => [v, v]),
            ]}
          />
          {!limitedFeed && <FieldSelect
            title="Sentimen"
            value={sentiment}
            onChange={setSentiment}
            options={[
              ["", "Semua sentimen"],
              ["positif", "Positif"],
              ["negatif", "Negatif"],
              ["netral", "Netral"],
            ]}
          />}
          <FieldSelect
            title="Urutkan berita"
            value={sortOrder}
            onChange={setSortOrder}
            options={[
              ["newest", "Terbaru"],
              ["oldest", "Terlama"],
            ]}
          />
          {!limitedFeed && <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={impact}
              onChange={(e) => setImpact(e.target.checked)}
            />{" "}
            Berdampak tinggi
          </label>}
          <input
            aria-label="Cari berita"
            className={control}
            placeholder="Cari berita…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {!feed.data ? (
          <Status error={feed.error} />
        ) : filtered.length ? (
          [...groups].map(([day, list]) => (
            <section key={day}>
              <h3 className={`${label} mt-5`}>{day}</h3>
              <ArticleList items={list} />
            </section>
          ))
        ) : (
          <Status empty="Tidak ada berita yang cocok." />
        )}
        {Boolean(feed.data?.errors?.length) && (
          <p className={`${muted} mt-4`}>
            Sebagian sumber berita tidak tersedia.
          </p>
        )}
      </Card>
    </div>
  );
}
