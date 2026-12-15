import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/** The shell is "desktop" from 1024px up; below that components use their phone sizes (44px touch targets, bottom sheets). */
export type Device = 'phone' | 'desktop';

const DESKTOP_QUERY = '(min-width: 64rem)';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

const DeviceContext = createContext<Device | null>(null);

/** Provides the current device class. The #ui gallery overrides it to preview the other layout. */
export function DeviceProvider({ device, children }: { device?: Device; children: ReactNode }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const value: Device = device ?? (isDesktop ? 'desktop' : 'phone');
  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDevice(): Device {
  const d = useContext(DeviceContext);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  return d ?? (isDesktop ? 'desktop' : 'phone');
}

/**
 * Overlays (dialogs, sheets, menus) normally portal to <body>. Inside a preview frame
 * (the #ui gallery) they must stay inside the frame, so the frame provides its own container.
 */
const PortalContext = createContext<HTMLElement | null>(null);
export const PortalContainerProvider = PortalContext.Provider;
export function usePortalContainer(): HTMLElement | null {
  return useContext(PortalContext);
}
