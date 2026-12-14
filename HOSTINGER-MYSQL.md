# Menjalankan Si PESAT di Hostinger

Paket ini ditujukan untuk deployment Node.js di Hostinger. Gunakan Node.js 22
dan pertahankan pengaturan NextConfig `output: "standalone"`.

## 1. Terapkan patch di Mac

Di Terminal, masuk ke repo `sim-pon-kaventra` dan cek `git status`.
Pilih satu patch yang sesuai dengan isi repo saat ini.

- `hostinger-mysql.patch` jika patch backup sebelumnya belum diterapkan.
- `hostinger-mysql-lanjutan.patch` jika patch backup sebelumnya sudah diterapkan.

Contoh untuk patch penuh yang Anda ekstrak ke Downloads:

```sh
git apply --check ~/Downloads/hostinger-mysql.patch
git apply ~/Downloads/hostinger-mysql.patch
npm install mysql2@3.26.6
npm run build
```

Jika pengecekan patch gagal, periksa perbedaan file sebelum menerapkan.
Build yang selesai dengan benar mencetak lokasi `dist/standalone/server.js`.

## 2. Siapkan MySQL dan admin awal

Pastikan tabel pondok_state, simpon_people, simpon_users, simpon_user_links
dan simpon_position_events sudah diimpor. Pilih database aplikasi di
phpMyAdmin lalu impor `db/hostinger-objects.sql` untuk penyimpanan unggahan.

Jalankan skrip admin satu kali dari mesin yang sudah memiliki akses ke MySQL
Hostinger. Jika Mac belum bisa terhubung ke MySQL, gunakan lingkungan
hosting atau minta administrator hosting membantu menjalankan skrip.

Simpan pengaturan berikut di file privat di luar repo, misalnya
`~/ponpes-hostinger.env`. Isi nilainya sesuai hPanel dan pilih username
Admin aktif yang telah diotorisasi pemilik aplikasi.

```dotenv
DB_HOST=HOST_MYSQL_DARI_HPANEL
DB_PORT=3306
DB_NAME=NAMA_DATABASE
DB_USER=USER_MYSQL
DB_PASSWORD=PASSWORD_MYSQL
SIMPON_ADMIN_USERNAME=USERNAME_ADMIN_YANG_DIOTORISASI
SIMPON_ADMIN_PASSWORD=PASSWORD_BARU_YANG_UNIK
```

Jalankan di folder repo setelah instalasi dependensi:

```sh
chmod 600 ~/ponpes-hostinger.env
node --env-file="$HOME/ponpes-hostinger.env" scripts/hostinger-init-admin.mjs
```

Skrip mengunci baris payload, memeriksa akun admin aktif yang sudah terdaftar,
lalu menyimpan hash bcrypt. Skrip menolak dijalankan lagi jika autentikasi
sudah ada. Akun selain admin pertama masih perlu aktivasi dan password baru.

## 3. Deploy dan uji

Di hPanel, tambahkan DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD dan
SIMPON_PUBLIC_ORIGIN di Variabel Environment. Isi SIMPON_PUBLIC_ORIGIN dengan
`https://ponpesdarussalamtengah.id` jika itu alamat yang digunakan pengguna.
SIMPON_ADMIN_PASSWORD hanya diperlukan oleh skrip satu kali. Jangan masukkan
file env ke GitHub.

Commit perubahan kode beserta package.json dan package-lock.json. Push
ke main ketika siap memicu deploy. Gunakan preset Other, Node.js 22,
build command npm run build dan entry file dist/standalone/server.js.

Uji halaman login, login admin, daftar santri, satu perubahan data, dan
unduhan backup. Unggah ulang foto dan templat lama jika dibutuhkan.
File R2 lama tidak ikut dipindahkan melalui file SQL.

API operasional membaca dan menulis pondok_state. Tabel direktori dan
riwayat yang sebelumnya diperbarui trigger D1 tetap menjadi snapshot
migrasi. Jangan gunakan tabel snapshot untuk pelaporan perubahan baru
sebelum sinkronisasi MySQL dibuat dan diuji.

Pengujian lokal menggunakan Vinext standalone. Koneksi dan migrasi data
ke MySQL Hostinger harus diuji pada akun hosting yang dituju.
