'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ComprehensionRunner } from '@/components/comprehension/ComprehensionRunner';

function Session() {
  const params = useSearchParams();
  return <ComprehensionRunner id={params.get('id') ?? ''} />;
}

export default function ComprehensionSessionPage() {
  return <Suspense><Session /></Suspense>;
}
