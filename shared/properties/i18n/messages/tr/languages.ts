// Turkish `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'Dil işlemleri',
  'languages.add': 'Dil ekle',
  'languages.add.cancel': 'İptal',
  'languages.add.none': 'Eşleşen dil yok. fr veya pt-BR gibi bir kod yazın.',
  'languages.add.search': 'Dil arayın veya bir kod yazın',
  'languages.add.taken': '{code} zaten sitenin dillerinden biri.',
  'languages.add.typed': '“{code}” ekle',
  'languages.added': '{name} eklendi. Çevrilene kadar {primary} metni gösterir.',
  'languages.column.code': 'Kod',
  'languages.column.folder': 'Alt klasör',
  'languages.column.language': 'Dil',
  'languages.lead': 'Sitenizin dilleri, astro.config dosyasından. Yeni bir dil, çevrilene kadar ana dilin metnini gösterir.',
  'languages.locked.blocked': 'Stacki bu astro.config dosyasını şu anda güvenle değiştiremiyor. Nedenini Yapılandırma açıklar.',
  'languages.locked.code': 'astro.config dillerini kodla ayarlıyor; Stacki onları burada gösterir ama değiştirmez.',
  'languages.locked.paths': 'Bazı diller kendi yolu ve kodlarıyla yazılmış; Stacki onları burada gösterir ama değiştirmez.',
  'languages.makePrimary': 'Ana dil yap',
  'languages.needsCode': 'Dilleri değiştirmek için kod düzenleme izni gerekir.',
  'languages.none':
    'Bu sitenin astro.config dosyasında henüz dil yok. Siteyi çok dilli yapmak için Yapılandırma bölümünde dillerini ve varsayılan dilini ayarlayın.',
  'languages.openConfig': 'Yapılandırmayı aç',
  'languages.primaryBodyPrefixed': 'Her dil kendi klasörünü korur. Stacki’de çevrilmemiş metin bundan sonra {name} dilinden devralır.',
  'languages.primaryBodyRoot':
    '{name} sayfaları {folder} konumundan köke (/) taşınır, {previous} sayfaları ise {previousFolder} konumuna geçer. Eski adresler için yönlendirme gerekebilir. Stacki’de çevrilmemiş metin bundan sonra {name} dilinden devralır.',
  'languages.primaryConfirm': 'Ana dil yap',
  'languages.primaryTitle': '{name} ana dil yapılsın mı?',
  'languages.remove': 'Kaldır',
  'languages.removeBody':
    'Yalnızca astro.config değişir: {code} sitenin dillerinden çıkar ve {folder} altındaki sayfaları artık oluşturulmaz. Sözlüklerdeki ve CMS’teki çeviriler korunur; dili yeniden eklerseniz geri gelir.',
  'languages.removeConfirm': 'Dili kaldır',
  'languages.removeTitle': '{name} kaldırılsın mı?',
  'languages.status.cmsCount': 'CMS alanlarını say',
  'languages.status.cmsFailed': 'CMS okunamadı.',
  'languages.status.cmsLoading': 'CMS belgeleri okunuyor…',
  'languages.status.cmsNone': 'Çevrilmiş CMS alanı bulunamadı.',
  'languages.status.count': '{translated} çevrildi · {inherits} devralıyor · toplam {total}',
  'languages.status.failed': 'Çeviriler sayılamadı.',
  'languages.status.loading': 'Çeviriler sayılıyor…',
  'languages.status.noTexts': 'Sitenin sayfalarında ve bileşenlerinde çevrilmiş metin bulunamadı.',
  'languages.status.refresh': 'Yeniden say',
  'languages.status.title': 'Çeviri durumu',
  'languages.status.usedIn': 'Kullanıldığı yer: {files}',
  'languages.title': 'Diller',
  'languages.undo': 'Dilleri değiştir',
} as const satisfies CatalogOf<MessageKey>;
