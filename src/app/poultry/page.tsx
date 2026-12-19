'use client';

import dynamic from 'next/dynamic';

const PoultryContent = dynamic(() => import('@/components/poultry/PoultryContent'), {
  loading: () => (
    <div className="flex items-center justify-center h-64">
      <p className="text-muted-foreground font-medium">Loading poultry records...</p>
    </div>
  ),
  ssr: false,
});

export default function PoultryPage() {
  return <PoultryContent />;
}
