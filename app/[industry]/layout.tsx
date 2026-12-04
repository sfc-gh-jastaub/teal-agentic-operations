import { AppShell } from '@/components/shell/app-shell';
import { INDUSTRIES, isIndustry } from '@/lib/types';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

/** One page set per business (needed for the static sample's export; pre-rendered in the live build too). */
export function generateStaticParams() {
  return INDUSTRIES.map((industry) => ({ industry }));
}

export default async function IndustryLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ industry: string }>;
}) {
  const { industry } = await params;
  if (!isIndustry(industry)) notFound();
  return (
    <AppShell industry={industry}>
      <Suspense>{children}</Suspense>
    </AppShell>
  );
}
