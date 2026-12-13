import { Skeleton } from "../ui/Skeleton";

export default function AnalyzeSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <div className="flex gap-4 items-center">
        <Skeleton className="size-14 rounded-full" />
        <Skeleton className="w-48 h-10" />
      </div>
      <div className="overview">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
      <Skeleton className="h-56" />
    </div>
  );
}
