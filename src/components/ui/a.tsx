import * as React from 'react';
import { withBase } from '@/lib/paths';

/** Internal anchor that honours the deployment basePath (use instead of a raw <a> for app paths). */
export const A = React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>(({ href, ...props }, ref) => (
  <a ref={ref} href={typeof href === 'string' ? withBase(href) : href} {...props} />
));
A.displayName = 'A';
