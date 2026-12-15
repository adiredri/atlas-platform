import type { ReactNode } from 'react';
import { Modal, Sheet, useDevice } from '@/ui';

/** A centred dialog on desktop and a full-height bottom sheet on a phone (a form needs the room, not the half detent). */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const device = useDevice();
  if (device === 'phone') {
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title={title} description={description} detents={['full']}>
        {children}
      </Sheet>
    );
  }
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={description}>
      {children}
    </Modal>
  );
}
