import { Container } from "@/components/common/page-parts";
import { Skeleton } from "@/components/ui/primitives";

export default function Loading() {
  return (
    <Container className="py-14">
      <div aria-busy="true">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="mt-4 h-5 w-96 max-w-full" />
        <div className="mt-12 grid grid-cols-2 gap-6 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i}>
              <Skeleton className="aspect-[4/5] rounded-2xl" />
              <Skeleton className="mt-4 h-4 w-24" />
              <Skeleton className="mt-2 h-6 w-40" />
            </div>
          ))}
        </div>
      </div>
    </Container>
  );
}
