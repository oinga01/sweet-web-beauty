import { Container } from "@/components/common/page-parts";
import { Skeleton } from "@/components/ui/primitives";

export default function Loading() {
  return (
    <Container className="py-10">
      <div aria-busy="true" className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <Skeleton className="aspect-[4/5] rounded-3xl" />
        <div>
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-4 h-12 w-3/4" />
          <Skeleton className="mt-6 h-5 w-full" />
          <Skeleton className="mt-2 h-5 w-2/3" />
          <Skeleton className="mt-10 h-10 w-40" />
          <Skeleton className="mt-8 h-11 w-full rounded-full" />
          <Skeleton className="mt-3 h-11 w-full rounded-full" />
        </div>
      </div>
    </Container>
  );
}
