import { Check, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/lib/errors';
import { useCurrentPlanQuery, useStartCheckoutMutation } from '@/services/api';

// Current plan, usage against the plan's limits, and the upgrade path. Stripe Checkout takes over for payment.
export function BillingPage() {
  const { data, isLoading } = useCurrentPlanQuery();
  const [startCheckout, checkoutState] = useStartCheckoutMutation();

  async function upgrade() {
    try {
      const { url } = await startCheckout().unwrap();
      window.location.href = url;
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  if (isLoading || !data) {
    return <Skeleton className="h-64 max-w-4xl" />;
  }

  const isPro = data.plan === 'pro';
  const usage = data.maxDoctors === null ? null : Math.min(100, Math.round((data.doctorCount / data.maxDoctors) * 100));

  return (
    <div className="space-y-6">
      <PageHeader title="Billing" description="Your plan, what it includes, and how much of it you are using." />

      <div className="grid max-w-4xl items-stretch gap-6 md:grid-cols-2">
        <Card className="h-full">
          <CardContent className="flex flex-1 flex-col gap-6 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Current plan</p>
                <p className="mt-1 text-4xl font-semibold tracking-tight">{isPro ? 'Pro' : 'Free'}</p>
              </div>
              <Badge variant={isPro ? 'default' : 'secondary'} className="capitalize">
                {data.status}
              </Badge>
            </div>

            <div className="space-y-2 rounded-xl bg-muted/50 p-4">
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">Doctors</span>
                <span className="tabular-nums text-muted-foreground">
                  <span className="text-base font-semibold text-foreground">{data.doctorCount}</span>
                  {data.maxDoctors !== null ? ` of ${data.maxDoctors}` : ' · unlimited'}
                </span>
              </div>
              {usage !== null && (
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-300/70 dark:bg-slate-600">
                  <div className="h-full rounded-full bg-teal-600 transition-all dark:bg-teal-400" style={{ width: `${usage}%` }} />
                </div>
              )}
            </div>

            <ul className="space-y-3 text-sm">
              <Feature included>Online booking on the patient site</Feature>
              <Feature included>Chat assistant for patients</Feature>
              <Feature included={isPro}>Embed the assistant on your website</Feature>
              <Feature included={isPro}>Unlimited doctors</Feature>
            </ul>
          </CardContent>
        </Card>

        {!isPro && (
          <div className="relative flex flex-col overflow-hidden rounded-2xl bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-600 p-6 text-white shadow-lg shadow-teal-600/25">
            <div className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-white/10" />
            <div className="pointer-events-none absolute -bottom-16 -left-10 size-48 rounded-full bg-white/10" />

            <div className="relative flex flex-1 flex-col gap-6">
              <div className="flex size-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30">
                <Sparkles className="size-5" />
              </div>
              <div>
                <p className="text-xl font-semibold">Upgrade to Pro</p>
                <p className="mt-1 text-sm text-white/85">Grow your roster and bring the assistant to your own website.</p>
              </div>

              <div className="flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight">$34</span>
                <span className="text-sm text-white/80">/ month</span>
              </div>

              <ul className="space-y-2.5 text-sm">
                <li className="flex items-center gap-2.5">
                  <span className="flex size-5 items-center justify-center rounded-full bg-white/20"><Check className="size-3.5" /></span>
                  Unlimited doctors
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="flex size-5 items-center justify-center rounded-full bg-white/20"><Check className="size-3.5" /></span>
                  Assistant embedded on your website
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="flex size-5 items-center justify-center rounded-full bg-white/20"><Check className="size-3.5" /></span>
                  Pay securely with Stripe
                </li>
              </ul>

              <div className="mt-auto space-y-3 pt-2">
                <Button
                  onClick={upgrade}
                  disabled={checkoutState.isLoading}
                  className="h-11 w-full bg-white text-teal-800 hover:bg-white/90"
                >
                  {checkoutState.isLoading ? 'Opening checkout...' : 'Continue to checkout'}
                </Button>
                <p className="text-center text-xs text-white/75">You can cancel anytime. Payment is handled by Stripe.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Included features get a green check. Features outside the plan get a muted cross, without strikethrough.
function Feature({ included, children }: { included: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span
        className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
          included ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'
        }`}
      >
        {included ? <Check className="size-3.5" /> : <X className="size-3" />}
      </span>
      <span className={included ? 'text-foreground' : 'text-muted-foreground'}>{children}</span>
    </li>
  );
}
