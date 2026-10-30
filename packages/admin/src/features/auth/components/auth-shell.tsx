import { ArrowLeft, Globe2 } from 'lucide-react';
import { Link } from 'react-router-dom';

// Both pages share the sign-in look: a gradient header and a floating card.
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="relative overflow-hidden bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-600 pb-24 pt-14 text-white">
        <div className="pointer-events-none absolute -left-16 -top-16 size-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-0 size-80 rounded-full bg-white/10" />
        <div className="relative mx-auto max-w-md px-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-white/15 shadow-lg ring-1 ring-white/30">
            <Globe2 className="size-6" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-white/85">{subtitle}</p>
        </div>
      </header>
      <main className="relative mx-auto -mt-16 max-w-md px-4 pb-16">
        <div className="rounded-3xl bg-background p-8 shadow-2xl ring-1 ring-border">{children}</div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link to="/" className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
            <ArrowLeft className="size-3.5" /> Back to sign in
          </Link>
        </p>
      </main>
    </div>
  );
}
