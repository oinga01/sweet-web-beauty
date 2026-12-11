import { DemoVisual } from "@/components/product/demo-visual";
import { cn } from "@/lib/utils";

/** Small product picture for admin tables: real photo, or the labelled demo drawing. */
export function ProductThumb({ url, alt, uid, className }: { url: string | null; alt: string; uid: string; className?: string }) {
  return (
    <span className={cn("block size-12 shrink-0 overflow-hidden rounded-lg bg-sand/50", className)}>
      {url?.startsWith("demo:") ? (
        <DemoVisual spec={url} uid={uid} />
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} className="size-full object-cover" loading="lazy" />
      ) : null}
    </span>
  );
}
