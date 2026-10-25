import { Check, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
    return <Skeleton className="h-64 max-w-3xl" />;
  }

  const isPro = data.plan === 'pro';
  const usage = data.maxDoctors === null ? null : Math.min(100, Math.round((data.doctorCount / data.maxDoctors) * 100));

  return (
    <div className="space-y-6">
      <PageHeader title="Billing" description="Your plan, what it includes, and how much of it you are using." />

      <div className="grid max-w-4xl gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>Current plan</CardDescription>
            <CardTitle className="flex items-center gap-2 text-2xl">
              {isPro ? 'Pro' : 'Free'}
              <Badge variant={isPro ? 'default' : 'secondary'} className="capitalize">{data.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Doctors</span>
                <span className="tabular-nums">
                  {data.doctorCount}
                  {data.maxDoctors !== null ? ` of ${data.maxDoctors}` : ' (unlimited)'}
                </span>
              </div>
              {usage !== null && (
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary" style={{ width: `${usage}%` }} />
                </div>
              )}
            </div>
            <ul className="space-y-2 text-sm">
              <Feature included>Online booking on the patient site</Feature>
              <Feature included>Chat assistant for patients</Feature>
              <Feature included={isPro}>Embed the assistant on your website</Feature>
              <Feature included={isPro}>Unlimited doctors</Feature>
            </ul>
          </CardContent>
        </Card>

        {!isPro && (
          <Card className="border-primary/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-4" /> Upgrade to Pro
              </CardTitle>
              <CardDescription>Add more doctors and put the assistant on your own website.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={upgrade} disabled={checkoutState.isLoading}>
                {checkoutState.isLoading ? 'Opening checkout...' : 'Continue to checkout'}
              </Button>
              <p className="mt-3 text-center text-xs text-muted-foreground">Payment is handled by Stripe.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function Feature({ included, children }: { included: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-2 ${included ? '' : 'text-muted-foreground line-through'}`}>
      <Check className={`size-4 ${included ? 'text-primary' : 'opacity-30'}`} />
      {children}
    </li>
  );
}
