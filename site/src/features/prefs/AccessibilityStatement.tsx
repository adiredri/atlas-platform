import { AppLink } from '@/ui';

const UPDATED = '15 בדצמבר 2026';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2">
      <h2 className="m-0 text-xl font-semibold text-t1">{title}</h2>
      {children}
    </section>
  );
}
const Ul = ({ items }: { items: string[] }) => (
  <ul className="m-0 grid gap-1.5 ps-5 text-t1">
    {items.map((t) => (
      <li key={t}>{t}</li>
    ))}
  </ul>
);

/** /accessibility: what is done, how it is checked, what is still missing, and how to report a barrier. */
export default function AccessibilityStatement() {
  return (
    <article className="mx-auto grid max-w-prose gap-6 py-6 text-md">
      <header className="grid gap-1.5">
        <h1 className="m-0 text-2xl font-bold text-t1">הצהרת נגישות</h1>
        <p className="m-0 text-sm text-t2">עודכן לאחרונה: {UPDATED}</p>
      </header>

      <p className="m-0">
        אטלס הדאטה הוא אתר לימוד אישי. אנחנו רוצים שכל אדם יוכל ללמוד בו, בכל מכשיר ובכל תנאי, ולכן בונים אותו לפי תקן WCAG 2.2 ברמה AA ובהתאם לדרישות
        הנגישות הישראליות (ת&quot;י 5568). זו מטרה שאנחנו עובדים לעמוד בה בכל שינוי באתר, ולא הצהרה שהכול מושלם.
      </p>

      <Block title="מה כבר קיים">
        <Ul
          items={[
            'ערכת נושא בהירה, כהה או לפי המכשיר, שנקבעת לפני הציור הראשון ולכן בלי הבהוב.',
            'לוח נגישות (אפשר לפתוח בלחיצה על Alt Shift A): גודל טקסט עד 150%, ריווח שורות ואותיות, גופן קריא, ניגודיות גבוהה, הפחתת תנועה, הדגשת קישורים וטבעת פוקוס עבה, מצב קריאה לשיעור ומצב לעיוורי צבעים.',
            'ניווט מלא במקלדת, קישור "דלג לתוכן", חלון קיצורים (מקש ?), וטבעת פוקוס גלויה.',
            'מבנה עמוד עם אזורי landmark ותפקידי ARIA, והודעות חיות לתוצאות חידון.',
            'גודל מגע מינימלי של 44 פיקסלים בטלפון.',
            'סטטוסים אינם מסומנים בצבע בלבד: תמיד גם במילה, ובמצב לעיוורי צבעים גם בצורה וסמל.',
            'טקסט באנגלית בתוך עברית מסומן כשפה נפרדת, כדי שקוראי מסך יקראו אותו נכון.',
          ]}
        />
      </Block>

      <Block title="איך אנחנו בודקים">
        <Ul
          items={[
            'בדיקות אוטומטיות עם axe בכל שינוי, ברוחב טלפון ובמחשב, בערכה בהירה ובכהה, בגודל טקסט 150% ובניגודיות גבוהה.',
            'בדיקות צילום מסך שמשוות את המראה בכל ערכה.',
            'לפני השקת הגרסה הראשונה נעבור על האתר גם ידנית, עם מקלדת וקורא מסך.',
          ]}
        />
      </Block>

      <Block title="מה עדיין חסר">
        <Ul
          items={[
            'עורך הקוד והרצת הקוד בדפדפן נבדקו פחות מהשאר, ויש בהם תחומים שעדיין לא נוחים לקורא מסך.',
            'תרשימים ואיורים מורכבים מגיעים עם תיאור טקסטואלי, אבל לא בכולם התיאור מלא עדיין.',
            'תוכן חדש מתווסף כל הזמן. אם משהו בו אינו נגיש, זו טעות שנתקן.',
          ]}
        />
      </Block>

      <Block title="נתקלת במחסום?">
        <p className="m-0">
          ספר לנו. הדרך הקלה: <AppLink to="/me/notebook" className="underline">המחברת שלי</AppLink>, סוג &quot;באג&quot;, ושם תכתוב איפה זה קרה ומה לא עבד. אפשר גם ללחוץ על &quot;חסר לי כאן&quot;
          בכל עמוד, וההקשר מצורף אוטומטית. נטפל בפנייה בהקדם.
        </p>
      </Block>

      <p className="m-0">
        <AppLink to="/me/appearance" className="underline">לוח הנגישות</AppLink>
      </p>
    </article>
  );
}
