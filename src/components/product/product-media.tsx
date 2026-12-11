import Image from "next/image";
import type { Locale, ProductImage } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { DemoVisual } from "./demo-visual";

/** Renders a product image: real photo via next/image, or a clearly labelled demo illustration. */
export function ProductMedia({
  image,
  locale,
  uid,
  demoLabel,
  sizes = "(min-width: 1024px) 25vw, 50vw",
  priority = false,
  className,
}: {
  image: ProductImage | null | undefined;
  locale: Locale;
  uid: string;
  demoLabel: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-sand/40", className)}>
      {image && image.url.startsWith("demo:") ? (
        <>
          <DemoVisual spec={image.url} uid={uid} />
          <span className="sr-only">{image.alt[locale]}</span>
        </>
      ) : image ? (
        <Image src={image.url} alt={image.alt[locale]} fill sizes={sizes} priority={priority} className="object-cover" />
      ) : null}
      {image?.isDemo ? (
        <span className="absolute bottom-2 left-2 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-medium tracking-wide text-cocoa/80 backdrop-blur">
          {demoLabel}
        </span>
      ) : null}
    </div>
  );
}
