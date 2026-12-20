// Indonesian `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Tindakan bahasa',
  'languages.add': 'Tambah bahasa',
  'languages.add.cancel': 'Batal',
  'languages.add.none': 'Tidak ada bahasa yang cocok. Ketik kode seperti fr atau pt-BR.',
  'languages.add.search': 'Cari bahasa atau ketik kode',
  'languages.add.taken': '{code} sudah menjadi salah satu bahasa situs.',
  'languages.add.typed': 'Tambah “{code}”',
  'languages.added': '{name} ditambahkan. Sampai diterjemahkan, bahasa ini menampilkan teks {primary}.',
  'languages.column.code': 'Kode',
  'languages.column.folder': 'Subfolder', // same
  'languages.column.language': 'Bahasa',
  'languages.lead': 'Bahasa situs Anda, dari astro.config. Bahasa baru menampilkan teks bahasa utama sampai diterjemahkan.',
  'languages.locked.blocked': 'Stacki belum bisa mengubah astro.config ini dengan aman. Konfigurasi menjelaskan alasannya.',
  'languages.locked.code': 'astro.config mengatur bahasanya dengan kode, jadi Stacki menampilkannya di sini tetapi tidak mengubahnya.',
  'languages.locked.paths': 'Beberapa bahasa ditulis dengan jalur dan kode sendiri, jadi Stacki menampilkannya di sini tetapi tidak mengubahnya.',
  'languages.makePrimary': 'Jadikan utama',
  'languages.needsCode': 'Mengubah bahasa memerlukan izin untuk mengedit kode.',
  'languages.none': 'Situs ini belum punya bahasa di astro.config. Atur bahasa dan bahasa bawaannya di Konfigurasi agar situs menjadi multibahasa.',
  'languages.openConfig': 'Buka Konfigurasi',
  'languages.primaryBodyPrefixed': 'Setiap bahasa mempertahankan foldernya. Di Stacki, teks yang belum diterjemahkan lalu mewarisi dari {name}.',
  'languages.primaryBodyRoot':
    'Halaman dalam {name} pindah dari {folder} ke akar (/), dan halaman dalam {previous} pindah ke {previousFolder}. Alamat lama mungkin perlu pengalihan. Di Stacki, teks yang belum diterjemahkan lalu mewarisi dari {name}.',
  'languages.primaryConfirm': 'Jadikan utama',
  'languages.primaryTitle': 'Jadikan {name} bahasa utama?',
  'languages.remove': 'Hapus',
  'languages.removeBody':
    'Hanya astro.config yang berubah: {code} keluar dari bahasa situs dan halamannya di {folder} tidak lagi dibuat. Terjemahan di kamus dan CMS tetap disimpan dan kembali jika Anda menambahkan bahasa itu lagi.',
  'languages.removeConfirm': 'Hapus bahasa',
  'languages.removeTitle': 'Hapus {name}?',
  'languages.status.cmsCount': 'Hitung kolom CMS',
  'languages.status.cmsFailed': 'Tidak dapat membaca CMS.',
  'languages.status.cmsLoading': 'Membaca dokumen CMS…',
  'languages.status.cmsNone': 'Tidak ada kolom CMS terjemahan.',
  'languages.status.count': '{translated} diterjemahkan · {inherits} mewarisi · {total} total',
  'languages.status.failed': 'Tidak dapat menghitung terjemahan.',
  'languages.status.loading': 'Menghitung terjemahan…',
  'languages.status.noTexts': 'Tidak ada teks terjemahan di halaman dan komponen situs.',
  'languages.status.refresh': 'Hitung ulang',
  'languages.status.title': 'Status terjemahan',
  'languages.status.usedIn': 'Dipakai di {files}',
  'languages.title': 'Bahasa',
  'languages.undo': 'Ubah bahasa',
} as const satisfies CatalogOf<MessageKey>;
