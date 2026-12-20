// Hebrew `languages` strings (Settings > Languages). Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/languages';

export const messages = {
  'languages.actions': 'פעולות לשפה',
  'languages.add': 'הוסף שפה',
  'languages.add.cancel': 'ביטול',
  'languages.add.none': 'אין שפה מתאימה. הקלד קוד כמו fr או pt-BR.',
  'languages.add.search': 'חפש שפה או הקלד קוד',
  'languages.add.taken': '{code} כבר אחת משפות האתר.',
  'languages.add.typed': 'הוסף „{code}”',
  'languages.added': '{name} נוספה. עד שתתורגם, היא מציגה את הטקסט ב{primary}.',
  'languages.column.code': 'קוד',
  'languages.column.folder': 'תיקיית משנה',
  'languages.column.language': 'שפה',
  'languages.lead': 'שפות האתר שלך, מתוך astro.config. שפה חדשה מציגה את הטקסט של השפה הראשית עד שהוא מתורגם.',
  'languages.locked.blocked': 'Stacki לא יכול לשנות את astro.config הזה בבטחה כרגע. בתצורה מוסבר למה.',
  'languages.locked.code': 'astro.config מגדיר את השפות בקוד, ולכן Stacki מציג אותן כאן אבל לא משנה אותן.',
  'languages.locked.paths': 'חלק מהשפות כתובות עם נתיב וקודים משלהן, ולכן Stacki מציג אותן כאן אבל לא משנה אותן.',
  'languages.makePrimary': 'הפוך לראשית',
  'languages.needsCode': 'כדי לשנות שפות צריך הרשאה לערוך קוד.',
  'languages.none': 'לאתר הזה עדיין אין שפות ב-astro.config. הגדר את השפות ואת שפת ברירת המחדל בתצורה כדי להפוך אותו לרב-לשוני.',
  'languages.openConfig': 'פתח תצורה',
  'languages.primaryBodyPrefixed': 'כל שפה שומרת על התיקייה שלה. ב-Stacki טקסט לא מתורגם יורש אחר כך מ{name}.',
  'languages.primaryBodyRoot':
    'הדפים ב{name} עוברים מ-{folder} לשורש (/), והדפים ב{previous} עוברים ל-{previousFolder}. ייתכן שכתובות ישנות יצטרכו הפניות. ב-Stacki טקסט לא מתורגם יורש אחר כך מ{name}.',
  'languages.primaryConfirm': 'הפוך לראשית',
  'languages.primaryTitle': 'להפוך את {name} לשפה הראשית?',
  'languages.remove': 'הסר',
  'languages.removeBody':
    'רק astro.config משתנה: {code} יוצאת משפות האתר והדפים שלה תחת {folder} כבר לא נבנים. התרגומים במילונים וב-CMS נשמרים וחוזרים אם תוסיף את השפה שוב.',
  'languages.removeConfirm': 'הסר שפה',
  'languages.removeTitle': 'להסיר את {name}?',
  'languages.title': 'שפות',
  'languages.undo': 'שינוי שפות',
} as const satisfies CatalogOf<MessageKey>;
