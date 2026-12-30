import dynamic from 'next/dynamic';
import { notFound } from 'next/navigation';

const PreviewIndex = process.env.NODE_ENV === 'production' ? null
  : dynamic(() => import('@/components/roadmap/preview/PreviewIndex'));

export default function PreviewIndexPage() {
  if (!PreviewIndex) notFound();
  return <PreviewIndex />;
}
