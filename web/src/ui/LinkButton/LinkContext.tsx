import { type AnchorHTMLAttributes, type ComponentType, createContext } from 'react';

export type LinkComponentProps = { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>;

function PlainLink({ to, ...rest }: LinkComponentProps) {
  return <a href={to} {...rest} />;
}

/** The router's Link is supplied here by the app so `ui/` never imports the router. */
export const LinkContext = createContext<ComponentType<LinkComponentProps>>(PlainLink);
