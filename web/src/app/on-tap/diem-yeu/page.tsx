import { Suspense } from 'react';
import { WeakPointsContent } from '@/components/review/WeakPointsContent';
import { Skeleton } from '@/components/ui/skeleton';

export default function WeakPointsPage() {
  return <Suspense fallback={<Skeleton className="mx-4 mt-8 h-64 rounded-xl" />}><WeakPointsContent /></Suspense>;
}
