import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Medigrant | Book a doctor',
  description: 'Find a doctor across partner hospitals and book an appointment online.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        <header className="border-b border-slate-200 bg-white">
          <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
            <Link href="/" className="text-lg font-semibold text-[var(--chat-brand)]">
              Medigrant
            </Link>
            <div className="flex gap-5 text-sm text-slate-600">
              <Link href="/doctors" className="hover:text-slate-900">Doctors</Link>
              <Link href="/hospitals" className="hover:text-slate-900">Hospitals</Link>
            </div>
          </nav>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
