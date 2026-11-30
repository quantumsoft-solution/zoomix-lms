import Image from 'next/image';
import { cn } from '@/lib/utils';
import logo from '@/assets/zoomix-logo.png';

/**
 * Official ZOOMIX wordmark (white + gold on the logo blue `--brand`, D66). The artwork has its own blue background,
 * so on brand surfaces it blends in; on light surfaces it reads as a rounded blue badge. Height drives the size.
 */
export function BrandLogo({ className, height = 32, priority }: { className?: string; height?: number; priority?: boolean }) {
  const width = Math.round((height * logo.width) / logo.height);
  return (
    <Image
      src={logo}
      alt="ZOOMIX"
      width={width}
      height={height}
      priority={priority}
      sizes={`${width}px`}
      className={cn('block shrink-0 rounded-[8px] bg-brand', className)}
      style={{ width, height }}
    />
  );
}
