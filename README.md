# AgentsDeck Drive

**File manager pribadi berbasis web** — tampilan dan rasanya seperti Windows Explorer, tapi berjalan di komputer atau server Anda sendiri dan dibuka lewat browser. Cocok untuk diakses dari browser di komputer yang sama (`http://127.0.0.1:8090`) maupun dari HP/laptop lain di jaringan lokal (LAN).

Tidak butuh domain, tidak butuh cloud, tidak butuh database eksternal. Satu proses Node.js, satu folder data.

| Tampilan Daftar (terang) | Tampilan Grid (gelap) |
| :---: | :---: |
| ![Tampilan daftar](docs/screenshots/list-light.webp) | ![Tampilan grid mode gelap](docs/screenshots/grid-dark.webp) |

<img src="docs/screenshots/mobile-light.webp" alt="Tampilan ponsel" width="300">

---

## Daftar Isi

1. [Fitur](#1-fitur)
2. [Prasyarat](#2-prasyarat)
3. [Instalasi cepat (5 menit)](#3-instalasi-cepat-5-menit)
4. [Instalasi dari source (git clone)](#4-instalasi-dari-source-git-clone)
5. [Login pertama, ganti sandi, dan 2FA](#5-login-pertama-ganti-sandi-dan-2fa)
6. [Menjalankan terus-menerus (autostart)](#6-menjalankan-terus-menerus-autostart)
7. [Akses dari HP / perangkat lain di jaringan lokal (LAN)](#7-akses-dari-hp--perangkat-lain-di-jaringan-lokal-lan)
8. [Konfigurasi (variabel lingkungan / `.env`)](#8-konfigurasi-variabel-lingkungan--env)
9. [Lokasi data, backup, dan restore](#9-lokasi-data-backup-dan-restore)
10. [Perintah CLI (lupa sandi, reset 2FA, dll.)](#10-perintah-cli-lupa-sandi-reset-2fa-dll)
11. [Akses dari luar jaringan (internet): domain, Cloudflare Tunnel, atau Tailscale](#11-akses-dari-luar-jaringan-internet-domain-cloudflare-tunnel-atau-tailscale)
12. [Opsional: fail2ban (Linux)](#12-opsional-fail2ban-linux)
13. [Uji otomatis (npm test)](#13-uji-otomatis-npm-test)
14. [Troubleshooting](#14-troubleshooting)
15. [Mode pengembang (build ulang frontend)](#15-mode-pengembang-build-ulang-frontend)
16. [Struktur proyek](#16-struktur-proyek)
17. [Keamanan & catatan penting](#17-keamanan--catatan-penting)
18. [Lisensi & kredit](#18-lisensi--kredit)

---

## 1. Fitur

**Operasi file manager (setara Windows Explorer)**
- Sidebar pohon folder (tree view) yang bisa dibuka-tutup, breadcrumb interaktif, tombol Back / Forward / Up.
- Copy, Cut, Paste (termasuk `Ctrl+C` / `Ctrl+X` / `Ctrl+V`) dengan indikator progres untuk folder besar.
- Rename inline (`F2`) — hanya bagian nama yang tersorot, ekstensi tidak ikut terhapus.
- Hapus ke **Sampah** (`Delete`) dan hapus permanen (`Shift+Delete`), restore dari Sampah, Kosongkan Sampah.
- Multi-select: `Ctrl+Click`, `Shift+Click`, dan tarik kotak seleksi (marquee) di area kosong.
- Drag-and-drop antar folder (di daftar utama maupun ke sidebar) dan drag-and-drop berkas langsung dari OS ke jendela browser.
- Klik kanan (context menu) pada item dan pada ruang kosong: buka/preview, unduh, cut, copy, paste, rename, properti, hapus, folder baru, unggah berkas/folder, refresh, ganti tampilan, urutkan.
- Pencarian instan berdasarkan nama, pengurutan berdasarkan Nama / Tanggal diubah / Tipe / Ukuran.
- Dua tampilan: **Daftar** (padat informasi) dan **Grid** (thumbnail besar).
- Mode terang dan mode gelap, responsif di ponsel (toolbar diringkas ke menu `⋯`).

**Ikon berkas spesifik**
- Word (`.doc`, `.docx`, `.rtf`, `.odt`), Excel (`.xls`, `.xlsx`, `.csv`, `.ods`), PowerPoint (`.ppt`, `.pptx`, `.odp`), PDF, arsip (`.zip`, `.rar`, `.7z`, `.tar`, `.gz`), gambar, video, audio, kode & teks (`.js`, `.ts`, `.py`, `.html`, `.css`, `.json`, `.md`, `.txt`, dll.), dan ikon netral berlabel ekstensi untuk tipe lain.

**Upload & download ukuran tanpa batas**
- Upload **chunked & resumable** memakai protokol **tus 1.0.0** (`/api/tus`): berkas dipotong per chunk di browser, jadi koneksi putus di tengah jalan bisa dilanjutkan dari byte terakhir, bukan dari 0%.
- Panel unggahan mengambang: persentase, kecepatan (MB/s), ETA, tombol **Jeda / Lanjutkan / Batal**.
- Upload banyak berkas sekaligus dan upload satu folder beserta isinya.
- Download streaming dengan dukungan **HTTP Range** (`Accept-Ranges: bytes`, `206 Partial Content`) — bisa di-resume oleh browser/download manager.
- Unduh banyak berkas atau satu folder sekaligus → di-stream sebagai **ZIP on-the-fly** (ZIP64, tanpa berkas temp di disk).
- Pratinjau di browser: gambar, PDF, video, audio, dan teks.

**Thumbnail & metadata**
- Thumbnail gambar (sharp) dan frame video (ffmpeg) di-cache di `data/thumbs/`.
- Panel Properti: ukuran, tipe MIME, tanggal dibuat/diubah, lokasi, jumlah isi folder.

**Keamanan (personal-use)**
- Login satu pengguna, kata sandi di-hash **Argon2id**, sesi cookie `HttpOnly` + `SameSite=Lax` (plus `Secure` bila lewat HTTPS).
- **2FA TOTP** (Google Authenticator / Authy / Bitwarden) + 8 kode pemulihan sekali pakai.
- Rate-limit login: 8 kegagalan / 15 menit per IP → HTTP 429.
- Nama berkas di disk berupa UUID acak; nama asli hanya ada di database SQLite (WAL), sehingga path traversal tidak mungkin.
- Semua endpoint API dan unduhan memerlukan sesi aktif.

---

## 2. Prasyarat

| Kebutuhan | Keterangan |
| :--- | :--- |
| **Node.js ≥ 24.7** (disarankan 24 LTS atau 26) | Wajib. Aplikasi memakai `crypto.argon2` (Argon2id) yang baru ada sejak Node 24.7 dan `node:sqlite` bawaan. Cek dengan `node -v`. |
| **npm** | Ikut terpasang bersama Node.js. |
| **ffmpeg** *(opsional)* | Hanya untuk thumbnail video. Tanpa ffmpeg, aplikasi tetap berjalan penuh; thumbnail video saja yang tidak muncul. |
| **unzip** *(opsional)* | Hanya untuk menjalankan `npm test` di Linux/macOS. |
| **RAM / disk** | RAM 512 MB sudah cukup. Ruang disk = kapasitas berkas yang Anda simpan. |
| **OS** | Linux, macOS, atau Windows. |

### Belum punya Node.js? Pasang dulu

**Ubuntu / Debian (NodeSource, Node 24 LTS):**

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v      # harus 24.7.0 atau lebih tinggi
```

**macOS (Homebrew):**

```bash
brew install node
node -v
```

**Windows:** unduh installer LTS dari <https://nodejs.org> (atau `winget install OpenJS.NodeJS.LTS`), lalu cek `node -v` di PowerShell.

**ffmpeg (opsional):**

```bash
# Ubuntu / Debian
sudo apt-get install -y ffmpeg
# macOS
brew install ffmpeg
# Windows: winget install Gyan.FFmpeg  (atau unduh dari ffmpeg.org)
```

---

## 3. Instalasi cepat (5 menit)

Cara paling gampang: unduh berkas rilis (sudah termasuk frontend yang sudah di-build, jadi **tidak perlu build apa pun**).

**Langkah 1 — Unduh dan ekstrak**

Ambil `agentsdeck-drive-v1.0.0.zip` dari halaman **Releases**:
<https://github.com/dnyndra-sptra/agentsdeck-drive/releases/latest>

```bash
unzip agentsdeck-drive-v1.0.0.zip -d agentsdeck-drive
cd agentsdeck-drive
```

*(Di Windows: ekstrak lewat klik kanan → Extract All, lalu buka PowerShell di folder hasil ekstrak.)*

**Langkah 2 — Pasang dependensi**

```bash
npm install --omit=dev
```

Hanya satu paket yang diunduh (`sharp`, untuk thumbnail gambar, ±18 MB).

> Kalau npm menampilkan peringatan `install-scripts ... sharp@...`, itu normal dan **tidak perlu diapa-apakan** — sharp tetap berfungsi dengan binary prebuilt-nya. Bila Anda ingin menghilangkan peringatan itu: `npm install-scripts approve sharp` lalu ulangi `npm install --omit=dev`.

**Langkah 3 — Jalankan**

```bash
npm start
```

Keluaran pertama kali kira-kira seperti ini:

```
[AgentsDeck Drive] listening on http://127.0.0.1:8090
[AgentsDeck Drive] Initial password generated: XXXXXXXXXXXXXXXXXXXX
[AgentsDeck Drive] (also written to /path/agentsdeck-drive/data/initial-password.txt)
```

**Langkah 4 — Buka di browser**

Buka <http://127.0.0.1:8090>, masukkan **kata sandi awal** dari terminal (atau dari berkas `data/initial-password.txt`).

**Langkah 5 — Amankan akun (wajib untuk pemakaian sungguhan)**

Klik ikon gerigi (kanan atas) → **Keamanan**:

1. Ganti kata sandi awal dengan kata sandi kuat milik Anda (minimal 10 karakter).
2. Aktifkan **2FA** — pindai QR dengan aplikasi autentikator, simpan **8 kode pemulihan** di tempat aman.
3. Setelah itu berkas `data/initial-password.txt` boleh dihapus.

Selesai — drive Anda sudah bisa dipakai 100%: buat folder, unggah berkas (termasuk berkas besar), unduh, hapus, dan seterusnya.

> Port 8090 sedang dipakai aplikasi lain? Jalankan dengan port lain: `PORT=8091 npm start` (Windows PowerShell: `$env:PORT=8091; npm start`), lalu buka `http://127.0.0.1:8091`.

---

## 4. Instalasi dari source (git clone)

Sama seperti di atas, hanya cara mendapat berkasnya yang berbeda. Frontend yang sudah di-build (`web/dist`) ikut di dalam repo, jadi langkahnya tetap pendek.

```bash
git clone https://github.com/dnyndra-sptra/agentsdeck-drive.git
cd agentsdeck-drive
npm install --omit=dev
npm start
```

Lanjutkan ke [Langkah 4](#3-instalasi-cepat-5-menit) di atas.

Butuh Git? `sudo apt-get install -y git` (Ubuntu/Debian) / `brew install git` (macOS) / <https://git-scm.com/downloads> (Windows).

---

## 5. Login pertama, ganti sandi, dan 2FA

- **Kata sandi awal** dibuat otomatis saat pertama kali dijalankan, dicetak di terminal, dan disimpan di `data/initial-password.txt` (hanya bisa dibaca pemilik proses).
- Ganti kata sandi kapan saja di **Pengaturan → Keamanan** (minimal 10 karakter).
- **2FA** diaktifkan di menu yang sama: muncul QR code, pindai dengan aplikasi autentikator (Google Authenticator, Authy, Bitwarden, 1Password), lalu simpan 8 kode pemulihan yang ditampilkan.
- **Sesi** yang aktif (perangkat yang pernah login) terlihat di **Pengaturan → Sesi** dan bisa dicabut satu per satu. Sesi berlaku 30 hari.
- Lupa sandi atau kehilangan perangkat 2FA? Lihat [Perintah CLI](#10-perintah-cli-lupa-sandi-reset-2fa-dll).

---

## 6. Menjalankan terus-menerus (autostart)

`npm start` berhenti kalau terminal ditutup. Supaya drive selalu hidup (dan otomatis jalan setelah komputer restart), jadikan layanan.

### Linux (systemd)

Contoh unit sudah tersedia di `deploy/agentsdeck-drive.service`. Sesuaikan `User`, `WorkingDirectory`, dan path `node`:

```bash
# 1. Pastikan node ada di /usr/bin/node (atau catat hasil `command -v node` sendiri)
command -v node

# 2. Salin contoh unit lalu edit (ganti USERNAME_ANDA dan path)
sudo cp deploy/agentsdeck-drive.service /etc/systemd/system/agentsdeck-drive.service
sudo nano /etc/systemd/system/agentsdeck-drive.service

# 3. Aktifkan
sudo systemctl daemon-reload
sudo systemctl enable --now agentsdeck-drive

# 4. Cek status & log
systemctl status agentsdeck-drive
journalctl -u agentsdeck-drive -f
```

Catatan penting dari unit tersebut:

- `WorkingDirectory` = folder aplikasi (mis. `/opt/agentsdeck-drive`), `DRIVE_ROOT` menunjuk ke folder yang sama → data ada di `<folder aplikasi>/data`.
- Folder aplikasi dan `data/` harus bisa ditulis oleh `User` di unit tersebut (`sudo chown -R USERNAME_ANDA /opt/agentsdeck-drive`).
- `ExecStart` harus memakai path node yang benar (hasil `command -v node`), karena systemd tidak selalu memuat PATH milik user.
- Ingin diakses dari LAN? Ubah `Environment=HOST=127.0.0.1` menjadi `Environment=HOST=0.0.0.0` (lihat [bagian 7](#7-akses-dari-hp--perangkat-lain-di-jaringan-lokal-lan)).

### Windows / macOS (PM2)

```bash
npm install -g pm2
pm2 start server/index.js --name agentsdeck-drive
pm2 logs agentsdeck-drive
pm2 save
pm2 startup        # ikuti perintah yang dicetak untuk mendaftarkan autostart
```

---

## 7. Akses dari HP / perangkat lain di jaringan lokal (LAN)

Secara default aplikasi hanya mendengarkan di `127.0.0.1` (hanya komputer itu sendiri). Untuk membukanya ke perangkat lain di jaringan yang sama (rumah/kantor):

**Langkah 1 — Bind ke semua antarmuka**

```bash
HOST=0.0.0.0 npm start
```

atau, bila memakai `.env` / systemd, set `HOST=0.0.0.0`.

**Langkah 2 — Cari IP lokal komputer server**

```bash
# Linux
ip -4 addr | grep inet
# macOS
ipconfig getifaddr en0
# Windows
ipconfig        # lihat "IPv4 Address" pada adapter Wi-Fi/Ethernet
```

Contoh hasil: `192.168.1.20`.

**Langkah 3 — Buka dari HP**

Di HP yang terhubung ke Wi-Fi yang sama: buka `http://192.168.1.20:8090`.

**Langkah 4 — Bila tidak bisa dibuka, buka firewall untuk port 8090**

```bash
# Ubuntu dengan ufw
sudo ufw allow 8090/tcp

# RHEL / Fedora / Rocky dengan firewalld
sudo firewall-cmd --add-port=8090/tcp --permanent && sudo firewall-cmd --reload
```

Windows: *Windows Defender Firewall → Advanced settings → Inbound Rules → New Rule → Port → TCP 8090 → Allow*. (Saat pertama `npm start` biasanya muncul dialog izin — klik *Allow*.)

**Cek cepat dari perangkat lain:** buka `http://<IP-SERVER>:8090/api/auth/status` — bila muncul `{"authenticated":false,...}` berarti sudah tersambung.

**Siapa saja yang bisa mengakses?** Begitu `HOST=0.0.0.0`, **semua perangkat di jaringan yang sama** bisa membuka *halaman login* drive Anda. Isi berkas tetap terkunci: butuh kata sandi (dan 2FA bila diaktifkan), dan percobaan berulang kena rate-limit. Ini normal untuk Wi-Fi rumah yang tepercaya. Jangan pakai mode ini di Wi-Fi publik/kos/kantor bersama; kalau Anda hanya ingin akses dari perangkat sendiri tanpa terbuka ke LAN, pakai [Tailscale](#11c-tailscale-gratis-tanpa-domain-paling-aman-untuk-pemakaian-pribadi) (aplikasi tetap di `127.0.0.1`).

> ⚠️ Koneksi HTTP biasa (tanpa HTTPS) berarti kata sandi dan berkas dikirim tanpa enkripsi. Ini **aman-aman saja untuk jaringan rumah/LAN tepercaya**, tetapi jangan pernah membuka port 8090 langsung ke internet. Untuk akses dari luar jaringan/HTTPS, lihat [bagian 11](#11-akses-dari-luar-jaringan-internet-domain-cloudflare-tunnel-atau-tailscale).

---

## 8. Konfigurasi (variabel lingkungan / `.env`)

Semua opsional — tanpa konfigurasi apa pun aplikasi langsung jalan. Untuk mengubah, salin `.env.example` menjadi `.env` lalu edit (nilai `.env` tidak menimpa variabel lingkungan yang sudah diset, mis. dari systemd):

```bash
cp .env.example .env
```

| Variabel | Default | Fungsi |
| :--- | :--- | :--- |
| `PORT` | `8090` | Port HTTP aplikasi. |
| `HOST` | `127.0.0.1` | Alamat bind. `0.0.0.0` = terbuka untuk LAN; `127.0.0.1` = hanya komputer sendiri. |
| `DRIVE_ROOT` | folder aplikasi | Lokasi data. Berkas disimpan di `<DRIVE_ROOT>/data`. |
| `DRIVE_WEB` | `<folder aplikasi>/web/dist` | Lokasi hasil build frontend. |
| `FFMPEG` | `ffmpeg` (dicari di PATH) | Path binary ffmpeg untuk thumbnail video. |

---

## 9. Lokasi data, backup, dan restore

Semua data ada di satu folder: `data/` (di dalam folder aplikasi, atau di `<DRIVE_ROOT>/data`).

```
data/
├── drive.db            # metadata SQLite (nama berkas, folder, sampah, sesi, pengaturan)
├── drive.db-wal/-shm   # journal SQLite (WAL)
├── blobs/              # isi berkas (nama = UUID acak, 2 level folder)
├── thumbs/             # cache thumbnail (boleh dihapus kapan saja, akan dibuat ulang)
├── tmp/                # potongan unggahan yang belum selesai (otomatis dibersihkan setelah 7 hari)
└── initial-password.txt# kata sandi awal (hapus setelah ganti sandi)
```

**Backup** (paling aman: hentikan aplikasi dulu agar database konsisten):

```bash
# Linux dengan systemd
sudo systemctl stop agentsdeck-drive
tar czf ~/backup-agentsdeck-$(date +%F).tar.gz -C /opt/agentsdeck-drive data
sudo systemctl start agentsdeck-drive
```

Atau dengan `npm start` di terminal: tekan `Ctrl+C`, jalankan `tar czf backup-agentsdeck-$(date +%F).tar.gz data`, lalu `npm start` lagi.

**Restore:** hentikan aplikasi, ekstrak arsip ke folder aplikasi (sehingga `data/` tergantikan), lalu jalankan lagi.

**Catatan:** Sampah tidak dikosongkan otomatis — bersihkan lewat tampilan Sampah bila perlu. Sisa disk terlihat di bagian bawah sidebar.

---

## 10. Perintah CLI (lupa sandi, reset 2FA, dll.)

Jalankan dari folder aplikasi (aplikasi boleh sedang berjalan):

```bash
# Ganti/lupa kata sandi (semua sesi otomatis dicabut; minimal 10 karakter)
node server/cli.js set-password 'SandiBaruYangPanjang123'

# Matikan 2FA (bila perangkat autentikator hilang)
node server/cli.js reset-2fa

# Hapus kunci rate-limit login (bila terkena HTTP 429)
node server/cli.js clear-throttle

# Ringkasan: jumlah berkas, folder, ukuran, sampah, sisa disk
node server/cli.js info
```

Bila memakai systemd dan data disimpan di folder lain, tambahkan `DRIVE_ROOT` yang sama:

```bash
sudo -u USERNAME_ANDA DRIVE_ROOT=/opt/agentsdeck-drive node server/cli.js set-password 'SandiBaruYangPanjang123'
```

---

## 11. Akses dari luar jaringan (internet): domain, Cloudflare Tunnel, atau Tailscale

Bagian [7](#7-akses-dari-hp--perangkat-lain-di-jaringan-lokal-lan) membuka drive untuk perangkat di **jaringan yang sama (LAN)**. Kalau Anda ingin membukanya dari **mana saja** — seperti layanan cloud pribadi — ada tiga pilihan. Semuanya membiarkan aplikasi tetap di `HOST=127.0.0.1` (tidak terbuka ke LAN); koneksi masuk lewat proxy/tunnel.

| | **A. Domain + IP publik (Caddy)** | **B. Cloudflare Tunnel** | **C. Tailscale (Serve / Funnel)** |
| :--- | :--- | :--- | :--- |
| Butuh domain sendiri | Ya | Ya | Tidak (dapat alamat `*.ts.net`) |
| Butuh IP publik & buka port | Ya (80 & 443) | Tidak | Tidak |
| Bisa di balik CGNAT / Wi-Fi rumah | Tidak (perlu port-forward) | Ya | Ya |
| Biaya | domain + VPS/IP publik | gratis (cukup bayar domain) | gratis (paket Personal) |
| Siapa yang bisa membuka | siapa saja di internet (dilindungi sandi + 2FA) | siapa saja di internet; opsional dibatasi Cloudflare Access | hanya perangkat di akun Tailscale Anda (Funnel: siapa saja) |
| Paling cocok untuk | punya VPS/IP publik + domain — **cara yang dipakai penulis** | ingin URL `drive.domainanda.com` tanpa buka port | akses pribadi dari HP/laptop sendiri, tanpa domain |

**Rekomendasi cepat**

- **Punya VPS / IP publik + domain** → pakai **A**: paling cepat dan langsung, tanpa perantara.
- **Tidak punya IP publik (internet rumah CGNAT) tapi ingin domain sendiri** → **B**: gratis, tidak perlu membuka port apa pun.
- **Hanya untuk Anda sendiri (dan keluarga) — ingin paling aman & tanpa domain** → **C**: tidak ada yang terekspos ke internet, cukup pasang aplikasi Tailscale di HP/laptop.
- Boleh digabung: **C** untuk pemakaian harian, **B** untuk tautan publik.

> ⚠️ **Sebelum membuka ke internet:** ganti kata sandi awal, aktifkan **2FA**, dan pertimbangkan fail2ban ([bagian 12](#12-opsional-fail2ban-linux)). Aplikasi ini single-user — jangan bagikan kata sandi ke orang lain.

### 11.A Domain sendiri + server dengan IP publik (Caddy + Let's Encrypt)

Cocok bila server Anda punya IP publik (VPS, atau komputer rumah dengan port-forward 80 & 443 di router) dan Anda punya domain.

1. Buat record DNS **A** untuk subdomain (mis. `drive.contoh.com`) mengarah ke IP publik server. Buka port 80 dan 443 di firewall server.
2. Pasang Caddy: panduan di <https://caddyserver.com/docs/install> (Ubuntu/Debian: `sudo apt-get install -y caddy`).
3. Salin `deploy/Caddyfile.example` menjadi `/etc/caddy/Caddyfile`, ganti `drive.example.com` dengan domain Anda. Aplikasi tetap di `HOST=127.0.0.1`, `PORT=8090` — Caddy yang mendengarkan 80/443 dan meneruskan ke aplikasi. Baris `flush_interval -1` wajib ada supaya upload/streaming tidak tertahan buffer.
4. `sudo systemctl reload caddy` — sertifikat Let's Encrypt diambil otomatis (port 80 harus bisa diakses dari internet untuk verifikasi awal).
5. Buka `https://drive.contoh.com`.

Catatan: bila internet di rumah memakai **CGNAT** (Anda tidak bisa port-forward 80/443 dari router), opsi ini tidak jalan → pakai **11.B Cloudflare Tunnel**.

### 11.B Cloudflare Tunnel (gratis, tanpa buka port, butuh domain sendiri)

Cloudflare Tunnel membuat koneksi **keluar** dari server Anda ke jaringan Cloudflare, jadi tidak perlu IP publik, port-forward, atau membuka firewall. HTTPS diurus Cloudflare. Aplikasi tetap `HOST=127.0.0.1`.

**Siapkan:** domain sendiri (belum harus di Cloudflare; boleh dibeli di registrar mana saja — domain `.my.id`/`.xyz` dll. murah) dan akun Cloudflare gratis. *Catatan: subdomain gratis seperti DuckDNS/No-IP tidak bisa dipakai di sini karena cara ini butuh zona DNS penuh.*

1. **Masukkan domain ke Cloudflare:** di dashboard Cloudflare → *Add a domain* → pilih paket **Free** → salin 2 nameserver yang diberikan → ganti nameserver domain Anda di registrar → tunggu status *Active* (biasanya beberapa menit, bisa sampai 24 jam).
2. **Pasang `cloudflared` di server** (Linux x86_64):
   ```bash
   curl -L -o cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
   sudo install -m 755 cloudflared /usr/local/bin/cloudflared
   cloudflared --version
   ```
   macOS: `brew install cloudflared` · Windows: `winget install --id Cloudflare.cloudflared` · panduan lengkap: <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/>
3. **Buat tunnel di dashboard (paling mudah):** buka <https://one.dash.cloudflare.com> → **Networks → Tunnels → Create a tunnel** → pilih **Cloudflared** → beri nama (mis. `agentsdeck`) → layar berikutnya menampilkan perintah instalasi untuk server Anda, seperti:
   ```bash
   sudo cloudflared service install <TOKEN-DARI-DASHBOARD>
   ```
   Jalankan di server, lalu di dashboard tunggu sampai status connector **Connected**.
4. **Tambahkan Public Hostname:** di tunnel yang sama → tab **Public Hostname** → *Add a public hostname*:
   - Subdomain: `drive`, Domain: `contoh.com` (pilih dari daftar)
   - Service: **HTTP** → URL: `localhost:8090`
   - Save
5. **Buka `https://drive.contoh.com`** — sertifikat HTTPS otomatis dari Cloudflare, tidak ada port yang perlu dibuka.

**Opsional — kunci lagi dengan Cloudflare Access (gratis s.d. 50 pengguna):** di Zero Trust → **Access → Applications → Add an application → Self-hosted** → domain `drive.contoh.com` → policy **Allow** dengan kriteria *Emails* = email Anda. Pengunjung harus memasukkan kode OTP email dulu sebelum sampai ke halaman login drive.

**Catatan penting:**

- Paket Cloudflare Free/Pro membatasi **body request 100 MB**. Aplikasi ini mengunggah dalam **potongan 8 MB** (tus), jadi berkas besar tetap aman. Jangan pakai Cloudflare gratis untuk streaming video berat (kebijakan CDN mereka).
- Jangan mengaktifkan cache untuk `/api/*` (tunnel secara default hanya meneruskan permintaan — tidak perlu diubah).
- IP asli pengunjung diteruskan Cloudflare, jadi rate-limit login dan fail2ban tetap bekerja.

**Uji coba cepat tanpa akun (sementara):** bila `cloudflared` sudah terpasang, jalankan `cloudflared tunnel --url http://localhost:8090` → Cloudflare memberi URL acak `https://xxxx.trycloudflare.com` selama proses berjalan. Cocok untuk demo; jangan untuk pemakaian permanen.

### 11.C Tailscale (gratis, tanpa domain, paling aman untuk pemakaian pribadi)

Tailscale membentuk jaringan privat (WireGuard) antar perangkat yang login ke akun yang sama. Server tidak perlu membuka port apa pun; hanya perangkat Anda yang bisa masuk. **Ini rekomendasi paling sederhana untuk akses dari HP/laptop sendiri.**

1. **Pasang di server:** <https://tailscale.com/download/linux> atau:
   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up        # login lewat browser dengan akun Google/email Anda
   ```
2. **Pasang di HP/laptop** (aplikasi Tailscale dari App Store / Play Store / <https://tailscale.com/download>) lalu login dengan **akun yang sama**.
3. **Bagikan drive ke perangkat Anda dengan HTTPS otomatis:**
   ```bash
   sudo tailscale serve --bg localhost:8090
   tailscale serve status
   ```
   Perintah ini memproksi `http://127.0.0.1:8090` menjadi `https://<nama-server>.<tailnet>.ts.net` (sertifikat HTTPS asli; `HOST` tetap `127.0.0.1`). Buka URL tersebut dari HP/laptop yang sudah login Tailscale. Syarat: *MagicDNS* dan *HTTPS Certificates* aktif di admin console Tailscale → **DNS** (untuk tailnet baru biasanya sudah aktif). Matikan: `sudo tailscale serve reset`.
4. **Ingin bisa dibuka siapa saja tanpa memasang Tailscale?** Tambahkan **Funnel** (fitur beta, gratis; URL `*.ts.net` bisa diakses publik):
   ```bash
   sudo tailscale funnel --bg localhost:8090
   ```
   Perintah pertama akan menampilkan tautan untuk mengaktifkan Funnel di admin console. Funnel hanya mendengarkan di port 443/8443/10000 dan punya batas bandwidth — lebih pas untuk berbagi tautan sesekali.

Tanpa `tailscale serve`, Anda juga bisa membuka `http://<IP-Tailscale-100.x>:8090` asal `HOST=0.0.0.0` — tapi itu ikut membuka port ke LAN; `tailscale serve` lebih rapi dan sudah HTTPS.

### 11.D HTTPS untuk LAN saja (tanpa internet)

Kalau hanya ingin HTTPS di jaringan lokal, pakai Caddy dengan `tls internal`:

```
192.168.1.20 {
	tls internal
	reverse_proxy 127.0.0.1:8090 {
		flush_interval -1
	}
}
```

Browser akan memperingatkan sertifikat internal Caddy — bisa diabaikan atau dipasang trust-nya.

Pada semua opsi HTTPS di atas, cookie sesi otomatis memakai atribut `Secure`.

---

## 12. Opsional: fail2ban (Linux)

Aplikasi sudah punya rate-limit login sendiri (8 kegagalan / 15 menit per IP → 429). Bila ingin perlindungan tambahan di level firewall + notifikasi, pasang jail fail2ban yang membaca journald:

1. Jalankan aplikasi lewat systemd dengan nama unit **`agentsdeck-drive`** (lihat [bagian 6](#6-menjalankan-terus-menerus-autostart)) supaya log-nya masuk journald.
2. Salin filter dan jail, sesuaikan nama unit dan IP admin Anda:

   ```bash
   sudo cp deploy/fail2ban/agentsdrive.conf /etc/fail2ban/filter.d/agentsdrive.conf
   sudo cp deploy/fail2ban/agentsdrive.local /etc/fail2ban/jail.d/agentsdrive.local
   sudo nano /etc/fail2ban/jail.d/agentsdrive.local     # ganti ignoreip -> IP publik Anda
   ```

3. Uji dan muat ulang:

   ```bash
   sudo fail2ban-client -t && sudo systemctl reload fail2ban
   sudo fail2ban-client status agentsdrive
   # uji filter terhadap journal:
   sudo fail2ban-regex systemd-journal /etc/fail2ban/filter.d/agentsdrive.conf \
        --journalmatch "_SYSTEMD_UNIT=agentsdeck-drive.service"
   ```

Aturan bawaan: 6 kali login gagal dalam 10 menit → ban 1 jam, hanya pada port web (`http,https`), jadi SSH tidak ikut terblokir.

### Jika Anda (atau pengguna lain) ter-ban — cara membuka ban

Gejalanya di browser: halaman drive **sama sekali tidak bisa dibuka** (`ERR_CONNECTION_REFUSED` / "koneksi ditolak"), bukan halaman "kata sandi salah" atau 429. Karena ban hanya mengenai port web, **SSH dan akses langsung ke komputer server tetap bisa dipakai** untuk membuka ban.

```bash
# 1. Lihat apakah ada yang sedang ter-ban
sudo fail2ban-client status agentsdrive

# 2. Buka ban satu IP (jalankan di SSH / terminal server)
sudo fail2ban-client set agentsdrive unbanip 203.0.113.10

# 3. Buka SEMUA ban di semua jail (termasuk IP penyerang yang mungkin masih aktif)
sudo fail2ban-client unban --all
```

Cara lain untuk keluar dari ban:

- **Tunggu habis sendiri** — default 1 jam sejak percobaan gagal terakhir (`bantime = 1h`); tidak perlu melakukan apa pun.
- **Pindah jaringan/IP** — mis. dari Wi-Fi ke hotspot. Tetap perbaiki dulu penyebabnya (sandi lupa, dll.).
- **Lihat riwayat & log:** `sudo grep '\[agentsdrive\]' /var/log/fail2ban.log | tail -20` — baris `Ban <IP>` / `Found <IP>` menunjukkan kejadiannya.
- **Matikan jail sementara:** `sudo fail2ban-client stop agentsdrive` (akan aktif lagi setelah fail2ban di-reload/restart). Permanen: ubah `enabled = false` di `/etc/fail2ban/jail.d/agentsdrive.local` lalu `sudo systemctl reload fail2ban`.
- **Agar IP Anda tidak ter-ban lagi** (mis. IP publik berubah-ubah): cek IP publik Anda (mis. buka <https://ifconfig.me>), lalu tambahkan ke `ignoreip` di `/etc/fail2ban/jail.d/agentsdrive.local` dan `sudo systemctl reload fail2ban`.
- **Ter-ban karena berulang kali salah sandi:** setelah di-unban, reset kata sandi langsung dari server — `node server/cli.js set-password 'SandiBaruYangPanjang123'` lalu `node server/cli.js clear-throttle` — kemudian login lagi.
- **Untuk pengguna lain yang minta bantuan:** minta mereka menjalankan `sudo fail2ban-client status agentsdrive` untuk melihat IP-nya, lalu `sudo fail2ban-client set agentsdrive unbanip <IP>`; cukup itu, tidak perlu mengubah konfigurasi.

---

## 13. Uji otomatis (npm test)

Ada 77 asersi API end-to-end (auth, 2FA, folder & berkas, rename/move/copy, sampah, upload tus + resume, download Range, ZIP, pencarian).

> ⚠️ Tes ini **menulis dan menghapus data**. Jalankan hanya pada instalasi baru / folder data kosong, jangan pada drive yang sudah berisi berkas penting. Butuh perintah `unzip` di PATH.

```bash
# Terminal 1: jalankan server baru di folder aplikasi
npm start

# Terminal 2: jalankan tes (default menuju http://127.0.0.1:8090 dan membaca data/initial-password.txt)
npm test
```

Hasil yang diharapkan: `77 passed, 0 failed`. Bila server memakai port lain: `BASE=http://127.0.0.1:8091 npm test`.

---

## 14. Troubleshooting

| Gejala | Penyebab & solusi |
| :--- | :--- |
| `Error: listen EADDRINUSE: address already in use 127.0.0.1:8090` | Port 8090 sedang dipakai. Jalan dengan port lain: `PORT=8091 npm start`. |
| `crypto.argon2Sync is not a function` / error `node:sqlite` | Node.js terlalu lama. Pasang Node ≥ 24.7 (`node -v` untuk cek). |
| `npm start` gagal dengan `Cannot find package 'sharp'` | Dependensi belum terpasang. Jalankan `npm install --omit=dev` di folder aplikasi. |
| Peringatan `npm warn install-scripts sharp` | Normal, sharp tetap jalan (binary prebuilt). Bisa dihilangkan dengan `npm install-scripts approve sharp` lalu `npm install --omit=dev`. |
| `Cannot find module '@img/sharp-...'` setelah pindah OS/arsitektur | `npm rebuild sharp` (atau hapus `node_modules` lalu `npm install --omit=dev`). |
| Thumbnail video kosong, gambar normal | `ffmpeg` tidak ditemukan. Pasang ffmpeg dan pastikan ada di PATH, atau set `FFMPEG=/path/ke/ffmpeg`. Berkas tetap bisa diunggah/unduh. |
| Login selalu "Kata sandi salah" | Periksa `data/initial-password.txt`; bila sudah pernah diganti, pakai sandi baru. Lupa sandi → `node server/cli.js set-password 'SandiBaruYangPanjang123'`. |
| HTTP 429 "Terlalu banyak percobaan" | Rate-limit internal aplikasi: 8 kegagalan / 15 menit. Tunggu 15 menit atau `node server/cli.js clear-throttle`. |
| Halaman drive tidak bisa dibuka sama sekali ("koneksi ditolak") setelah beberapa kali salah sandi | Kemungkinan IP Anda di-ban oleh fail2ban (hanya bila Anda memasangnya di [bagian 12](#12-opsional-fail2ban-linux)). Buka ban dari SSH/terminal server: `sudo fail2ban-client set agentsdrive unbanip <IP-ANDA>`, lihat daftar dengan `sudo fail2ban-client status agentsdrive`. Atau tunggu 1 jam. |
| 2FA hilang (HP hilang/ganti) | Pakai kode pemulihan, atau `node server/cli.js reset-2fa` dari terminal server lalu login ulang. |
| Drive tidak bisa dibuka dari HP | Pastikan `HOST=0.0.0.0`, HP & server di jaringan yang sama, pakai IP LAN (bukan `127.0.0.1`), dan port 8090 diizinkan firewall. |
| Upload besar berhenti di tengah jalan | Biarkan jaringan pulih lalu tekan **Lanjutkan** di panel unggahan — unggahan diteruskan dari byte terakhir. Jangan tutup tab sebelum selesai. |
| Setelah update, browser masih menampilkan versi lama | Muat paksa: `Ctrl+Shift+R` (Windows/Linux) atau `Cmd+Shift+R` (macOS). |
| Service systemd gagal start (`status=203/EXEC` / permission) | Periksa `ExecStart` (harus path `node` yang benar), `User`, dan kepemilikan folder (`sudo chown -R USER:USER /opt/agentsdeck-drive`). Lihat `journalctl -u agentsdeck-drive -n 50`. |

---

## 15. Mode pengembang (build ulang frontend)

Frontend yang sudah di-build tersedia di `web/dist`, jadi ini hanya perlu bila Anda mengubah kode di `web/src`.

```bash
# Backend dengan auto-reload
npm run dev

# Build ulang frontend (memasang dependensi web sekali saja, ±180 MB)
npm run build

# Opsional: Vite dev server dengan hot reload; proxy /api ke http://127.0.0.1:8090
cd web && npm run dev      # buka http://127.0.0.1:5173
```

Syarat Node yang sama berlaku. Setelah `npm run build`, jalankan/restart aplikasi agar `web/dist` yang baru dipakai.

---

## 16. Struktur proyek

```
agentsdeck-drive/
├── server/                 # Backend Node.js (ESM, tanpa framework web)
│   ├── index.js            # Entry point: HTTP server, static, graceful shutdown
│   ├── api.js              # Semua endpoint /api/*
│   ├── auth.js             # Argon2id, TOTP 2FA, sesi, rate limit
│   ├── fs-service.js       # Logika folder/berkas, trash, pencarian, path aman
│   ├── transfer.js         # Download streaming (Range) + ZIP on-the-fly
│   ├── zip.js              # Penulis ZIP/ZIP64 streaming
│   ├── tus.js              # Server tus 1.0.0 (upload resumable)
│   ├── jobs.js             # Antrean job copy/move dengan progres
│   ├── thumb.js            # Thumbnail gambar (sharp) & video (ffmpeg)
│   ├── db.js               # Skema SQLite (WAL)
│   ├── config.js           # Konfigurasi + pemuatan .env
│   └── cli.js              # Perintah admin (sandi, 2FA, throttle, info)
├── web/                    # Frontend React 19 + TypeScript + Vite + Tailwind
│   ├── src/                # Komponen UI, store (Zustand), query (TanStack Query)
│   └── dist/               # Hasil build (ikut di-commit agar siap pakai)
├── deploy/
│   ├── agentsdeck-drive.service   # Contoh unit systemd
│   ├── Caddyfile.example          # Contoh reverse proxy HTTPS
│   └── fail2ban/                  # Contoh filter + jail fail2ban
├── docs/screenshots/       # Gambar untuk README
├── tests/api-test.mjs      # Uji API end-to-end (77 asersi)
├── .env.example            # Contoh konfigurasi
├── LICENSE                 # MIT
└── package.json            # skrip: start, dev, build, test, cli
```

---

## 17. Keamanan & catatan penting

- **Ganti kata sandi awal** dan aktifkan 2FA sebelum dipakai sungguhan; hapus `data/initial-password.txt` setelahnya.
- **Jangan buka port aplikasi langsung ke internet tanpa HTTPS.** Untuk LAN, HTTP biasa dapat diterima; untuk internet, pasang reverse proxy HTTPS (Caddy) dan biarkan aplikasi tetap di `127.0.0.1`.
- Aplikasi ini dirancang untuk **satu pengguna**. Tidak ada multi-user/RBAC.
- **Backup** folder `data/` secara berkala — semua berkas dan metadata ada di situ.
- Berkas "Sampah" tetap memakai ruang disk sampai dikosongkan manual.
- "Ukuran tanpa batas" berarti tidak ada batas ukuran per berkas di aplikasi (streaming + chunked); batas nyata adalah sisa disk Anda.
- Jangan pernah membagikan `.env`, folder `data/`, atau `initial-password.txt`.

---

## 18. Lisensi & kredit

Dirilis di bawah lisensi **MIT** — lihat [LICENSE](LICENSE).

Dibangun dengan: [Node.js](https://nodejs.org) (`node:sqlite`, `crypto.argon2`), [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), [Radix UI](https://www.radix-ui.com), [TanStack Query](https://tanstack.com/query), [Zustand](https://zustand-demo.pmnd.rs), [lucide](https://lucide.dev), [tus-js-client](https://tus.io), [sharp](https://sharp.pixelplumbing.com), [ffmpeg](https://ffmpeg.org), [Inter](https://rsms.me/inter/).

Kontribusi dan laporan bug sangat diterima lewat halaman **Issues** di repositori ini.
