import { Compass, SearchX } from 'lucide-react';
import { AppLink, Button, EmptyState } from '@/ui';

function HomeButton() {
  return (
    <AppLink to="/" className="no-underline">
      <Button variant="secondary" size="sm" tabIndex={-1}>
        חזרה לדף הבית
      </Button>
    </AppLink>
  );
}

/** Shown for an area (or a reserved page) whose feature has not been built yet. */
export function AreaPlaceholder({ title, hint, icon }: { title: string; hint: string; icon?: React.ReactNode }) {
  return (
    <div className="grid place-items-center py-10">
      <EmptyState icon={icon ?? <Compass />} title={`${title} עוד בבנייה`} hint={hint} action={<HomeButton />} />
    </div>
  );
}

/** Shown when the path matches no route. */
export function NotFound() {
  return (
    <div className="grid place-items-center py-10">
      <EmptyState icon={<SearchX />} title="הדף לא נמצא" hint="בדוק את הכתובת, או חזור לדף הבית." action={<HomeButton />} />
    </div>
  );
}
