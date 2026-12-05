import { use } from 'react';
import { type ButtonVariant, buttonClassName } from '../Button/Button';
import { type LinkComponentProps, LinkContext } from './LinkContext';

export type LinkButtonProps = LinkComponentProps & { variant?: ButtonVariant };

/** An anchor that looks like a Button. */
export function LinkButton({ variant = 'primary', className, ...rest }: LinkButtonProps) {
  const Link = use(LinkContext);
  return <Link {...rest} className={buttonClassName(variant, className)} />;
}
