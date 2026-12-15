import { createContext, useContext, type AnchorHTMLAttributes, type ReactNode } from 'react';

/*
  The UI library does not know about the router. Every internal link goes through <AppLink>,
  which renders a plain <a href> by default; the app provides a router-aware renderer
  (client-side navigation, no full reload) with <LinkProvider>.
*/

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string };
export type LinkRenderer = (props: LinkProps) => ReactNode;

const plain: LinkRenderer = ({ to, ...rest }) => <a href={to} {...rest} />;

const LinkCtx = createContext<LinkRenderer>(plain);

export function LinkProvider({ render, children }: { render: LinkRenderer; children: ReactNode }) {
  return <LinkCtx.Provider value={render}>{children}</LinkCtx.Provider>;
}

/** An internal link. `to` is a site path such as `/lesson/m05-l3`. */
export function AppLink(props: LinkProps) {
  const render = useContext(LinkCtx);
  return <>{render(props)}</>;
}

/** An internal path must start with a single "/" and carry no scheme, so a content mistake can never become an external link. */
export function isInternalPath(path: string): boolean {
  return /^\/(?![/\\])[^\s]*$/.test(path) && !/^\/[a-z][a-z0-9+.-]*:/i.test(path);
}
