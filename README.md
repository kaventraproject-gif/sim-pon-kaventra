# SIM-PON / Si PESAT

Dashboard pondok pesantren, portal santri/orang tua, dan absensi pengajar berbasis penugasan. Data lama tetap digunakan; perubahan ini tidak mengganti database produksi dengan data lokal.

## Fitur terbaru

- Profil pribadi per identitas admin: nama, foto, ukuran tampilan 90/100/110/125/140%, pengurangan animasi, dan kontras tinggi. Nama pondok dan tahun ajaran tetap pengaturan bersama.
- Unduh PDF rapor langsung dengan nama `E-Raport_NamaSantri_NIM_Tahun_Semester.pdf`; nilai menggunakan bobot dan KKM saat diterbitkan.
- Username/password santri diisi pada formulir data santri. Password minimal 10 karakter, disimpan dengan PBKDF2-SHA256 dan salt acak, tidak dikirim kembali ke browser atau spreadsheet. Mengosongkan password saat mengedit mempertahankan password lama. Sesi menggunakan token acak di cookie HttpOnly/Secure/SameSite dan kedaluwarsa 8 jam; reset password dan penghapusan santri mencabut sesi.
- Hapus satu atau banyak data melalui pilihan checkbox. Santri dan transaksi terkait dipindahkan ke arsip dalam satu revisi. Pemulihan tersedia pada Laporan; konflik ID mencegah pemulihan yang salah. Data induk yang masih dipakai ditolak penghapusannya.
- Absensi santri dan pengajar menggunakan akun aktif dan hak akses per penugasan.

## Menggunakan website utama

https://sim-pon-kaventra.truemaple131.chatgpt.site

Admin yang sudah terdaftar tetap masuk dengan ChatGPT dan mendapat profil berdasarkan ID masing-masing. Santri masuk memakai username/password yang dibuat admin. Website saat pengembangan ini berstatus public di hosting; otorisasi aplikasi tetap memeriksa tiap permintaan. Perubahan akses hosting tidak dilakukan pada pembaruan ini.

## Cloudflare Tunnel lokal

Database lokal terpisah dari website hosted. Alamat admin saat ini ada pada `.tunnel/status.json`, dengan OTP tiga email admin yang telah diizinkan. Masing-masing admin lokal mempunyai tautan aktivasi pada `.tunnel/admin-access.html` dan memilih password sendiri. Alamat portal santri/absensi lokal ada pada `.tunnel/public.json`; pengguna memakai akun Si PESAT sesuai perannya. Portal publik lokal menolak login admin. Kedua proxy menghapus header identitas kiriman pengunjung dan hanya meneruskan cookie sesi aplikasi.

Laptop, jaringan, Worker 8787, proxy 8790/8791, dan proses tunnel harus tetap berjalan untuk mode lokal. URL Quick Tunnel berubah saat dibuat ulang. Jangan membuka port origin ke LAN/internet. Tidak ada layanan Windows yang dipasang.

## Verifikasi

- `node node_modules/typescript/bin/tsc --noEmit`
- `node tests-api.mjs` — autentikasi, pemisahan profil, login santri, relasi wali, hak pengajar, syahriah, bobot nilai, arsip/pemulihan, token anonim, penyimpanan absensi atomik, foto, dan konflik versi.
- `node tests-tunnel.mjs` — pemalsuan header, hostname, origin, dan tautan absensi publik.
- Build produksi melalui helper Sites. Pengujian browser memverifikasi formulir akun santri, konfirmasi hapus massal, halaman absensi tanpa login, dan unduhan PDF dengan nama/isi santri yang benar. Pengeditan Apps Script melalui browser terhenti oleh pemeriksaan URL Windows; persetujuan Google belum dilakukan.

## Batas operasional

Belum ada klaim bebas bug atau uji beban besar. Penyimpanan terstruktur masih memakai snapshot D1 dengan revisi optimistis; foto disimpan di R2. Audit menyimpan 2.000 perubahan terakhir. Pemulihan arsip tersedia; pemulihan backup JSON menyeluruh, backup terjadwal, bukti pelanggaran/prestasi, dan pelacakan GPS belum tersedia. Syahriah adalah pencatatan, bukan transaksi bank.

## Graphify

Integrasi dipasang melalui `graphify codex install`. Query graph sebelum menelusuri kode. Setelah perubahan jalankan `graphify update .`; output lokal AST ada pada `graphify-out/`, tanpa API berbayar. Parser SQL opsional belum terpasang; skema TypeScript tetap masuk graph.
