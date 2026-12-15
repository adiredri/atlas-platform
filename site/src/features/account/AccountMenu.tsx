import { useNavigate } from 'react-router';
import { LogIn, LogOut, UserRound } from 'lucide-react';
import { IconButton, Menu } from '@/ui';
import { logout, useAuth } from '@/platform/auth/store';
import { usePendingCount } from '@/platform/progress/store';

/** The top-bar account slot: a sign-in button for visitors, a menu for signed-in people. */
export default function AccountMenu() {
  const navigate = useNavigate();
  const auth = useAuth();
  const pending = usePendingCount();

  if (auth.status !== 'authed') {
    return (
      <IconButton label="התחברות" variant="secondary" onClick={() => navigate('/login')} disabled={auth.status === 'loading'}>
        <LogIn />
      </IconButton>
    );
  }
  const name = auth.profile?.display_name ?? auth.profile?.username ?? '';
  return (
    <Menu
      label="החשבון שלי"
      trigger={
        <IconButton label={name ? `החשבון של ${name}` : 'החשבון שלי'} variant="secondary">
          <UserRound />
        </IconButton>
      }
      entries={[
        { type: 'item', label: 'הפרופיל שלי', icon: <UserRound className="size-4" />, onSelect: () => navigate('/me') },
        ...(pending ? [{ type: 'item' as const, label: `${pending} פעולות ממתינות לסנכרון`, onSelect: () => navigate('/me') }] : []),
        { type: 'separator' },
        { type: 'item', label: 'התנתקות', danger: true, icon: <LogOut className="size-4" />, onSelect: () => void logout().then(() => navigate('/')) },
      ]}
    />
  );
}
