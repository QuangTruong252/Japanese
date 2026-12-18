import dynamic from 'next/dynamic';
import { notFound } from 'next/navigation';

// Điều kiện NODE_ENV được thay lúc build nên mục lục thử và fixture không vào bản production.
const PreviewIndex = process.env.NODE_ENV === 'production' ? null
  : dynamic(() => import('@/components/roadmap/preview/PreviewIndex'));

export default function PreviewIndexPage() {
  if (!PreviewIndex) notFound();
  return <PreviewIndex />;
}
