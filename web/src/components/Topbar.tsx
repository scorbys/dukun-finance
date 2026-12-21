import { Hint } from "./Hint";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Sun, Moon, Search, X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Skeleton } from "./ui/skeleton";
import { MarketStatus } from "../MarketStatus";

function Chat({ initial = "" }: { initial?: string }) {
  const [text, setText] = useState(initial);
  useEffect(() => setText(initial), [initial]);
  const [messages, setMessages] = useState<{ role: string; text: string }[]>(
    [],
  );
  const [busy, setBusy] = useState(false);
  async function send(input = text) {
    if (!input.trim() || busy) return;
    setText("");
    setMessages((m) => [...m, { role: "user", text: input }]);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: input }),
      });
      const d = await res.json();
      setMessages((m) => [
        ...m,
        {
          role: "bot",
          text: d.reply || d.answer || d.message || JSON.stringify(d),
        },
      ]);
    } catch {
      setMessages((m) => [
        ...m,
        { role: "bot", text: "Layanan sedang tidak tersedia." },
      ]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content className="drawer">
        <div className="drawerHead">
          <Dialog.Title>Tanya Dukun</Dialog.Title>
          <Dialog.Close className="ghost">
            Tutup <X size={16} />
          </Dialog.Close>
        </div>
        <div className="chatMessages">
          {messages.length === 0 && (
            <>
              <p>Selamat datang. Apa yang ingin Anda ketahui?</p>
              <div className="chips">
                {[
                  "Bagaimana IHSG hari ini?",
                  "Setup BBCA",
                  "Sinyal futures hari ini",
                ].map((q) => (
                  <button onClick={() => send(q)} key={q}>
                    {q}
                  </button>
                ))}
              </div>
            </>
          )}
          {messages.map((m, i) => (
            <div key={i} className={"message " + m.role}>
              {m.text}
            </div>
          ))}
          {busy && <Skeleton className="skeleton" />}
        </div>
        <form
          className="chatForm"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Tanyakan apa saja…"
          />
          <button className="primary">Kirim</button>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

export function Topbar({
  title,
  now,
  search,
  setSearch,
  chatOpen,
  setChatOpen,
  theme,
  setTheme,
}: {
  title: string;
  now: Date;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  chatOpen: boolean;
  setChatOpen: Dispatch<SetStateAction<boolean>>;
  theme: string;
  setTheme: Dispatch<SetStateAction<string>>;
}) {
  return (
    <header>
      <div>
        <Hint content={`${now.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "full", timeStyle: "short" })} WIB`}><div className="eyebrow" tabIndex={0}>
          {now.toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit", minute: "2-digit",
          })}{" "}
          WIB
        </div></Hint>
        <Hint content={title}><h1 tabIndex={0}>{title}</h1></Hint>
      </div>
      <div className="headerActions">
        <MarketStatus compact />
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (search.trim()) setChatOpen(true);
          }}
        >
          <Search size={16} />
          <Input
            id="search"
            placeholder="Cari…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <kbd>⌘K</kbd>
        </form>
        <Dialog.Root open={chatOpen} onOpenChange={setChatOpen}>
          <Dialog.Trigger asChild>
            <Button className="primary">Tanya Dukun</Button>
          </Dialog.Trigger>
          <Chat initial={search} />
        </Dialog.Root>
        <div className="theme">
          <button
            className={theme === "light" ? "selected" : ""}
            onClick={() => setTheme("light")}
          >
            <Sun size={15} /> Terang
          </button>
          <button
            className={theme === "dark" ? "selected" : ""}
            onClick={() => setTheme("dark")}
          >
            <Moon size={15} /> Gelap
          </button>
        </div>
      </div>
    </header>
  );
}
