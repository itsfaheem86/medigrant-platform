import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';
import { SiteFooter } from '@/components/site-footer';
import { QueryProvider } from '@/components/query-provider';
import { SiteHeader } from '@/components/site-header';
import { cn } from '@/lib/utils';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  title: 'Medigrant | Book a doctor',
  description: 'Find a doctor across partner hospitals and book an appointment online.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn('font-sans', geist.variable)}>
      <body className="min-h-screen bg-muted/30 text-foreground antialiased">
        <QueryProvider>
          <SiteHeader />
          <main className="mx-auto max-w-6xl px-4 py-8 md:py-10">{children}</main>
          <SiteFooter />
        </QueryProvider>
      </body>
    </html>
  );
}
