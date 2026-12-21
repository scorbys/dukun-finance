# Dukun Finance

Dashboard pasar, ekonomi, pangan, berita dan percakapan publik Indonesia dengan prediksi statistik dan Tanya Dukun. **Bukan rekomendasi investasi.** Harga dan model dapat salah; aplikasi tidak membuka atau mengeksekusi order.

![Tampilan Ringkasan Dukun Finance](docs/screenshots/ringkasan.png)

*Ringkasan: ticker pasar, makro ringkas, riwayat IHSG, berita berdampak, dan rapor proyeksi.*

## Menjalankan secara lokal

Butuh Node.js 20.12 atau lebih baru dan npm.

```sh
npm install
npm run build
npm start
```

Buka `http://localhost:3210`. Untuk pengembangan frontend, jalankan server dan `npm run dev:web`. Pemeriksaan frontend: `npm run lint` dan `npm run build`; pengujian Node dapat dijalankan dengan `node --test tests/*.test.mjs test/*.test.js`. Backend Node tanpa framework; driver resmi `mongodb` menyediakan adapter penyimpanan.

## Menu dan kemampuan

Waktu berikut adalah jadwal **server lokal saat proses berjalan**, bukan jaminan data baru dari penyedia. Endpoint dapat melayani cache, hasil kosong, data lama atau kesalahan ketika sumber tidak tersedia. Bagian yang tidak memiliki tugas khusus diperbarui saat diminta sesuai cache sumbernya.

### Ringkasan

Menampilkan IHSG, saham, kurs, yield, emas, kripto, proyeksi dan berita; ticker merangkum data yang tersedia. Endpoint: `GET /api/overview`, `/api/ihsg/chart`, `/api/predict/stock`, `/api/news`. Sumber: Pasardana, kurs dan yield publik, CoinGecko, serta feed berita. Saham dan berita dijadwalkan tiap 10 menit, kripto tiap 3 menit; sumber lain mengikuti cache. Harga dapat tertunda dan proyeksi bukan kepastian.

### Dompet saya

Menampilkan harga bahan pokok, histori tersedia dan simulasi KPR dengan harga rumah, uang muka, bunga, tenor dan pendapatan. Endpoint: `GET /api/housing`, `/api/housing/calculate`, `/api/pangan` dan `/api/pangan/history`. Harga bersumber dari Bapanas dan arsip lokal, diperiksa tiap jam; kalkulator dihitung saat diminta. Simulasi memakai bunga tetap dan tidak mencakup biaya lain atau keputusan kelayakan bank.

### Dapur / Bahan Pokok

![Dapur: peringatan pangan dan tabel harga bahan pokok per kategori](docs/screenshots/dapur.png)

Menampilkan harga per komoditas, wilayah dan tingkat pasar, pembanding provinsi, kisaran historis, konteks harga wajar dan keluhan warga; SIMPASAR Cianjur dipisahkan dari data nasional. Endpoint: `GET /api/pangan`, `/api/pangan/provinces`, `/api/pangan/cities`, `/api/pangan/compare`, `/api/pangan/fair`, `/api/pangan/regional` dan `/api/citizen-evidence`. Sumber Bapanas, SIMPASAR dan arsip yang ditambahkan pengguna; tugas harga nasional dan daerah berjalan tiap jam. Cakupan wilayah dan tanggal tidak selalu sama; kisaran bukan harga resmi dan keluhan bukan bukti sebab-akibat.

### Pasar Saham, IHSG dan sektor

![IHSG: grafik penutupan dengan pilihan rentang, indikator, dan pita proyeksi](docs/screenshots/ihsg.png)

Menampilkan daftar dan snapshot saham BEI, kinerja sektor, grafik dan konteks IHSG, pola, proyeksi serta pemindaian sinyal LONG dengan ukuran lot. Endpoint: `GET /api/stocks/list`, `/api/stocks/snapshot`, `/api/stocks/sectors`, `/api/stocks/pattern-history`, `/api/ihsg/chart`, `/api/ihsg/context`, `/api/predict/stock`, `/api/stocks/signals/scan` dan `/api/stocks/signals/analyze`. Sumber utama Pasardana, dengan sumber riwayat dan cadangan yang tersedia. Snapshot dijadwalkan tiap 10 menit saat pasar buka; analisis dihitung saat diminta. Cakupan Danantara dan BUMN terbatas; pola mirip gorengan adalah penyaring eksploratif, bukan tuduhan. Beberapa indikator bergantung pada histori snapshot yang terkumpul.

### Komoditas Global

Menampilkan harga dan konteks komoditas serta kaitan indikatif dengan emiten Indonesia. Endpoint `GET /api/commodities`; sumber meliputi World Bank Pink Sheet dan data acuan. Acuan pemerintah diperiksa harian dan tampilan mengikuti cache saat diminta. Nilai acuan dapat memiliki tanggal observasi lebih lama dan bukan harga transaksi lokal.

### Kripto & Futures

![Sinyal Futures: rezim pasar BTC, setup terpilih, dan kandidat dengan keyakinan uji balik](docs/screenshots/futures.png)

Menampilkan pasar dan gelembung kripto, proyeksi, serta setup perpetual USDT: arah, entry, stop loss, target, ukuran posisi, batas leverage, uji balik dan rencana alternatif. Endpoint: `GET /api/crypto/markets`, `/api/crypto/bubbles`, `/api/predict/crypto`, `/api/futures/scan` dan `/api/futures/analyze`. Sumber CoinGecko dan API publik Gate.io; tugas pasar kripto dan ticker futures berjalan tiap 3 menit. Grafik memakai widget resmi TradingView tanpa crawl. Kuota, latensi, likuiditas, pendanaan dan perubahan pasar dapat membuat setup tidak berlaku; leverage memperbesar kerugian.

### Ekonomi & kebijakan

![Makro: suku bunga, yield, rupiah, dan likuiditas beserta periode serta sumbernya](docs/screenshots/makro.png)

Menampilkan makro, kurs dan histori, JISDOR, yield, kebijakan dan pidato, anggaran dan lembaga, narasi pemerintah dibanding data, serta konteks Kopdes. Endpoint: `GET /api/macro`, `/api/forex/rates`, `/api/forex/history`, `/api/predict/forex`, `/api/jisdor`, `/api/policy/feed`, `/api/policy/market-study` dan `/api/bps/domains`. Sumber meliputi Bank Indonesia, Frankfurter/ECB, ExchangeRate-API, FRED/Treasury dan katalog yang dikurasi. JISDOR diperiksa tiap jam dan tugas makro harian; sumber mengikuti jadwal penerbit masing-masing. Kurs ECB adalah referensi harian; nilai kurasi dan cakupan Kopdes dapat belum lengkap atau usang.

### Aparat & ruang sipil

Menampilkan kandidat insiden dan pemantauan berita yang berkaitan dengan aparat dan ruang sipil. Endpoint: `GET /api/civic-incidents` dan `/api/civic-monitor`. Sumber berupa katalog dan berita yang dapat diakses dengan pemeriksaan robots; pemantauan dijadwalkan tiap jam. Kandidat, judul, tanggal dan tautan memerlukan pemeriksaan manusia dan tidak membuktikan tuduhan.

### Skenario & radar harian

![Skenario: radar isu ramai 24 jam dengan pembanding media](docs/screenshots/skenario.png)

Menampilkan snapshot peluang, kriteria penyelesaian, indikator, observasi, hasil bersumber dan penilaian Brier; radar mengumpulkan pembanding dan kandidat isu. Endpoint: `GET /api/scenario-forecasts`, `/api/scenario-forecasts/indicators`, `/api/issue-radar`; perubahan melalui endpoint `POST /api/scenario-forecasts`, `/observe`, `/resolve` dan `/api/issue-radar/refresh`, `/candidate`, `/approve`. Radar diperiksa tiap jam dan diperbarui sekali per hari setelah 06.00 WIB jika proses aktif; sumber indikator mengikuti cache masing-masing. Kandidat tidak otomatis mengubah peluang terkunci; penilaian bergantung pada kriteria objektif, data dan tinjauan manusia.

### Berita & Dampak / Peristiwa

![Peristiwa: peta rambatan dari pernyataan ke bukti terukur, pernyataan resmi, dan analisis media](docs/screenshots/peristiwa.png)

Menampilkan feed dan pencarian, detail berita, dampak indikatif, peristiwa terjadwal, studi pasar dan pembingkaian media. Endpoint: `GET /api/news`, `/api/news/search`, `/api/news/item`, `/api/news/impact`, `/api/news/framing-text`, `/api/news/market-events`, `/api/news/market-study`, `/api/events` dan `/api/events/market-study`. Sumber RSS penerbit, Google News dan histori pasar; berita dijadwalkan tiap 10 menit, studi dihitung saat diminta. Artikel hanya diperiksa jika izin akses dan robots memungkinkan. Snapshot daring hanya menggunakan RSS yang izin judul dan tautannya terverifikasi. Status dan batasannya dicatat di [sumber berita](docs/sumber-berita.md); tautan Google News tidak diterbitkan. Studi peristiwa menunjukkan asosiasi, bukan sebab-akibat; peristiwa masa depan belum memiliki observasi sesudahnya.

### Suara warga & bookmarklet

Menampilkan arsip kutipan yang ditempel sendiri, status verifikasi, akun pantauan dan pembanding harga resmi bila tanggal serta komoditas cocok. Endpoint `GET` dan `POST /api/citizen-evidence` serta `/api/watched-accounts`. Data ditambahkan atau diubah oleh pengguna; harga pembanding mengikuti pembaruan pangan tiap jam. Bookmarklet **Simpan ke Dukun** membuka formulir untuk ditinjau sebelum penyimpanan tanpa mengambil cookie atau isi akun. Klaim warga belum tentu terverifikasi; akun pantauan awal kosong dan arsip bersifat privat.

### Medsos

Menampilkan sampel posting, sentimen, topik, jaringan dan indikasi penguatan; tersedia impor manual. Endpoint `GET /api/social` dan `POST /api/social/import`. Sumber mencakup API publik Bluesky dan Mastodon serta sumber opsional dengan kredensial; tugas sampel Bluesky dan Mastodon tiap 30 menit. Klasifikasi akun dan emosi bersifat heuristik, sampel bukan seluruh platform, dan indikasi penguatan bukan bukti koordinasi atau manipulasi.

### Tanya Dukun

Chat berbasis aturan menjawab pertanyaan aset, pangan, berita dan setup melalui `POST /api/chat`, dengan data dari endpoint dan cache sumber terkait saat diminta. Contoh: “Bagaimana IHSG hari ini?”, “Berapa harga beras?” atau “Setup futures SOL”. Buka pertanyaan melalui [`/?ask=setup%20SOL`](/?ask=setup%20SOL) atau langsung ke panel [`#futures/SOL`](#futures/SOL). Jawaban tergantung sumber dan aturan yang tersedia, dapat kosong atau usang, dan bukan nasihat investasi.

### Rapor proyeksi dan uji balik

Rapor menyimpan proyeksi harian pertama yang dibuka dan menilainya bila observasi final tersedia; `GET /api/projection-report` membaca hasil, sedangkan endpoint prediksi saham, kripto dan kurs menyediakan proyeksi. Data berasal dari histori pasar dan arsip lokal yang terakumulasi; penilaian terjadi ketika data dan permintaan tersedia. Sesi yang hilang tidak ditebak. Uji balik teknikal dalam analisis sinyal disajikan terpisah; hasil historis tidak menjamin kinerja mendatang.

### Penjadwal & kesegaran

`GET /api/freshness` menampilkan tugas, status, waktu mulai dan sukses, cache sumber tertua serta kesalahan. Jadwal lokal: kripto dan futures 3 menit; saham saat pasar buka dan berita 10 menit; medsos 30 menit; aparat, JISDOR, pangan dan radar 1 jam; makro dan acuan komoditas 1 hari. Kegagalan memicu jeda ulang; proses harus terus berjalan. Waktu pengambilan cache tidak menjamin tanggal pengamatan sumber terbaru.

## Data, model, dan keterbatasan

Sumber meliputi Pasardana untuk saham BEI; CoinGecko dan Gate.io untuk kripto; Frankfurter/ECB dan ExchangeRate-API untuk kurs; FRED/Treasury untuk yield AS; Bapanas dan SIMPASAR untuk pangan; World Bank Pink Sheet untuk komoditas; RSS penerbit dan Google News untuk berita; serta API publik Bluesky dan Mastodon. Sumber umumnya gratis, tetapi ketersediaan, kuota, lisensi dan izin penyedia tetap berlaku. X, Threads, Reddit, YouTube, BPS, FRED dan CoinGecko dapat memerlukan kredensial atau izin resmi. Threads dinonaktifkan secara bawaan.

Yahoo digunakan sebagai cadangan dengan pembatasan dan jeda setelah HTTP 429. Tidak ada upaya mengakali pembatasan atau meng-crawl situs yang melarangnya. Data hilang tidak diisi dengan tebakan. Kurs ECB adalah referensi harian, bukan harga intraday; proksi emas bukan harga emas fisik; daftar hari libur bursa perlu diperbarui. Data dan analisis media sosial bersifat sampel dan dapat bias.

Prediksi menggabungkan teknikal, makro, sentimen berita dan media sosial menjadi distribusi estimasi. **Confidence sinyal berasal dari uji balik empiris**, bukan skor buatan; setup di bawah 50% tidak ditampilkan. Hasil historis tidak menjamin hasil mendatang. Risiko kerugian tetap ada, khususnya pada futures dan leverage.

## Environment dan privasi

Salin `.env.example` menjadi `.env.local` dan isi hanya variabel yang diperlukan. Variabel proses memiliki prioritas tertinggi, lalu `.env.local`, lalu `.env`; berkas lokal tidak masuk Git. Nama variabel lengkap ada di `.env.example`. `THREADS_ENABLED=1` dan token resmi diperlukan untuk mengaktifkan Threads. Jangan menyimpan nilai rahasia di kode, dokumentasi atau repo.

| Variabel | Fungsi |
| --- | --- |
| `STORAGE_DRIVER` | `file` secara bawaan; gunakan `mongo` secara eksplisit setelah integrasi dan migrasi selesai. Vercel memerlukan `mongo`. |
| `MONGODB_URI`, `MONGODB_DB` | Koneksi dan nama basis MongoDB untuk adapter yang sudah terintegrasi. |
| `ADMIN_TOKEN`, `CRON_SECRET` | Token penulisan dan rahasia dispatcher cron. |
| `EVIDENCE_PUBLIC_KEY`, `PSEUDONYM_KEY` | Kunci publik penyegelan dan rahasia HMAC pseudonim. |
| `EVIDENCE_RETENTION_DAYS` | Retensi segel dalam hari, bawaan 90. |
| `EVIDENCE_PRIVATE_KEY_PATH` | Lokasi kunci privat lokal; jangan pasang di Vercel. |
| `FRED_API_KEY`, `BPS_API_KEY` | Akses opsional ke data resmi FRED dan BPS. |
| `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | Kredensial opsional akses Reddit. |
| `YOUTUBE_API_KEY` | Akses opsional ke API YouTube. |
| `THREADS_ENABLED`, `THREADS_ACCESS_TOKEN` | Mengaktifkan Threads secara eksplisit dan memberikan token resmi. |
| `X_BEARER_TOKEN` | Token opsional untuk API X. |
| `SBN_YIELD_10Y` | Nilai yield SBN 10 tahun yang disediakan secara manual. |
| `COINGECKO_DEMO_API_KEY` | Kunci opsional untuk API demo CoinGecko. |
| `BI_RATE`, `FED_RATE` | Nilai suku bunga acuan manual jika dibutuhkan. |
| `PORT` | Port server lokal; bawaan 3210. |

Keberadaan `MONGODB_URI` saja tidak mengaktifkan MongoDB: driver lokal tetap `file` sampai `STORAGE_DRIVER=mongo` dipilih. Jalankan `node scripts/migrate-to-mongo.js --dry-run` untuk inventaris tanpa koneksi atau penulisan. Migrasi produksi harus menunggu peninjauan dan pengujian privasi.

## Privasi data warga

Akun pantauan hanya disimpan di berkas lokal dan tidak tersedia dari server daring. Bukti warga yang disimpan di Mongo disegel per dokumen dengan X25519, HKDF dan AES-256-GCM. Mongo dan server daring menerima metadata terbatas, pseudonim HMAC dan segel; tanpa kunci privat keduanya tidak dapat membaca isi segel. Respons daring hanya menyajikan agregat, termasuk ketika token admin digunakan. Sel dengan kurang dari lima bukti atau lima akun berbeda ditampilkan sebagai `<5`; tanggal dibulatkan ke hari, wilayah dibatasi provinsi, dan pseudonim tidak dikirim ke klien. Kutipan asli hanya tersedia lokal. Lampiran gambar dan metadatanya tidak disertakan saat penyegelan. Pencarian sosial dan cache yang dapat memuat identitas tidak disimpan di Mongo. Segel kedaluwarsa setelah 90 hari secara bawaan dan dibersihkan oleh dispatcher harian; metadata agregat tetap ada. Status dan pemrosesan pembersihan bergantung pada keberhasilan cron.

Pengguna dapat menjalankan `node scripts/privacy-keygen.js` di Mac untuk membuat pasangan kunci di `~/.dukun/`; skrip tidak menimpa berkas yang ada. Masukkan isi berkas kunci publik ke `EVIDENCE_PUBLIC_KEY` dan buat `PSEUDONYM_KEY` acak yang kuat di lingkungan lokal dan Vercel. Kunci privat tetap di Mac, dengan izin berkas 600. Jangan simpan kunci privat di environment Vercel atau Mongo. Pengguna bertanggung jawab mencadangkan kunci dengan aman: **jika kunci privat hilang, segel lama tidak dapat dibuka**. Untuk rotasi, simpan kunci privat lama secara aman, buka dan segel ulang data yang masih diperlukan di lingkungan lokal dengan pasangan baru sebelum mengganti kunci publik; perubahan `PSEUDONYM_KEY` mengubah identitas pseudonim dan hitungan akun unik lintas periode. Rotasi ulang belum diotomatisasi. Penyegelan tidak menyembunyikan metadata aman, dan tidak melindungi isi yang dibuka pada Mac yang telah dikompromikan.

## Vercel dan MongoDB — perlu verifikasi sebelum publikasi

Konfigurasi menggunakan `STORAGE_DRIVER=mongo`, `MONGODB_URI`, `MONGODB_DB`, `ADMIN_TOKEN`, `CRON_SECRET`, `EVIDENCE_PUBLIC_KEY` dan `PSEUDONYM_KEY`; isi melalui pengaturan environment, bukan berkas publik. Gunakan `node scripts/mongo-init.js` untuk membuat koleksi dan indeks secara idempoten. `api/[...path].js` memakai router yang sama dengan server lokal dan `vercel.json` menyajikan hasil build SPA. Penulisan jarak jauh memerlukan token admin; token dapat dimasukkan melalui antarmuka dan disimpan pada sesi browser. Penyimpanan lokal tetap mode `file` secara bawaan.

Permintaan tulis dari luar localhost dibatasi 30 kali per alamat per menit. `ADMIN_TOKEN` harus sedikitnya 16 byte agar pembatas berfungsi; alamat disimpan sebagai pseudonim berkunci, dengan TTL untuk pembersihan catatan. Pembatas menolak permintaan jika penyimpanan atau alamat tidak tersedia. Batas ini bukan pengganti autentikasi.

Perkiraan kuota dapat dihitung dengan `node scripts/usage-estimate.js --month 2026-12 --visitor-get 100000 --cache-hit-percent 95 --post-requests 1000`. Model menggunakan asumsi jadwal dan waktu CPU yang dapat diubah melalui `--help`; hasil bukan pengukuran penggunaan sebenarnya dan tidak mencakup semua kuota atau retry.

Vercel Hobby mendukung satu dispatcher harian (`GET /api/cron`, bearer `CRON_SECRET`); data lain diperbarui saat diminta dan hasil pasar tertentu memakai cache Mongo dengan TTL. Alternatifnya workflow GitHub Actions terjadwal dapat memanggil endpoint yang sama menggunakan rahasia `CRON_SECRET` dan alamat deployment; jadwal dapat tertunda. Pilih satu penjadwal agar tidak terjadi pekerjaan ganda. Jangan aktifkan atau deploy sebelum audit berkas publik, migrasi yang disetujui, dan uji privasi menyeluruh selesai.

Penulisan migrasi saat ini dibatasi ke database uji. Sumber historis dan seluruh keluaran sosial masih memerlukan audit privasi sebelum aplikasi atau data dipublikasikan.

Skenario dan rapor proyeksi daring mengambil snapshot dari dua berkas publik yang dikurasi; cron harus menyiapkannya lebih dahulu. Perubahan isi kedua berkas memerlukan audit dan pembaruan digest sebelum dapat diterbitkan. Snapshot makro dan saham dibaca dari Mongo dengan cache CDN. Dispatcher menargetkan saham tiap 15 menit saat sesi bursa dan sekali setelah tutup, serta makro harian; frekuensi aktual bergantung pada pemicu cron. Loader saham menggunakan satu batch Pasardana. Loader makro ringan memperbarui kurs USD/IDR dari Frankfurter/ECB dan membaca indikator manual yang dikurasi; indikator dinamis lain pada versi lokal tidak disertakan dalam snapshot baru. Tanggal sumber tiap indikator tetap perlu diperhatikan. Jika pengambilan gagal, snapshot terakhir dipertahankan dan ditandai bila basi. Pada Vercel, GET untuk fitur yang belum dipindahkan ke snapshot menjawab 503 agar kunjungan tidak menjalankan pengambilan data atau analisis; banyak panel karena itu belum siap digunakan daring. Jalur berita serta sosial yang belum lulus audit juga tetap tidak tersedia.

## Struktur

- `server.js`: server HTTP lokal dan router API.
- `lib/`: sumber data, model, analisis, cache, penjadwal, arsip dan adapter penyimpanan.
- `web/`: frontend React/TypeScript dan hasil build di `web/dist/`.
- `public/`: frontend lama.
- `data/`: data acuan dan arsip lokal; hanya data acuan terpilih yang boleh diikutkan ke repo.
- `scripts/`, `test/`, `tests/`: utilitas dan pengujian.

Folder laporan internal, cache, berkas environment dan data privat tidak untuk repo publik. Audit isi semua berkas kandidat sebelum commit dan publikasi.
