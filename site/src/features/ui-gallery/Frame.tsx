import { useState, type ReactNode } from 'react';
import { DeviceProvider, PortalContainerProvider, cn, type Device } from '@/ui';

/**
 * A preview frame. It forces a theme (data-theme) and a device class for everything inside it, and gives
 * overlays (menus, dialogs, sheets) a container inside the frame so they keep the frame's theme and size.
 */
export function Frame({
  mode,
  device,
  children,
  className,
  stage,
}: {
  mode: 'light' | 'dark';
  device: Device;
  children: ReactNode;
  className?: string;
  /** a fixed-height stage for overlay demos */
  stage?: boolean;
}) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <div
      ref={setEl}
      data-theme={mode}
      data-testid="ui-frame"
      className={cn(
        'relative mx-auto w-full overflow-hidden rounded-xl border border-bd bg-bg text-t1',
        device === 'phone' && 'max-w-phone',
        stage && 'h-80',
        className,
      )}
    >
      <DeviceProvider device={device}>
        <PortalContainerProvider value={el}>{children}</PortalContainerProvider>
      </DeviceProvider>
    </div>
  );
}
