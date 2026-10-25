import { Button, Card, ErrorText } from '../../components/ui';
import { useCurrentPlanQuery, useStartCheckoutMutation } from '../../services/api';

// Current plan and the upgrade path. Stripe Checkout takes over for payment.
export function BillingPage() {
  const { data, isLoading, error } = useCurrentPlanQuery();
  const [startCheckout, checkoutState] = useStartCheckoutMutation();

  async function upgrade() {
    const { url } = await startCheckout().unwrap();
    window.location.href = url;
  }

  if (isLoading || !data) return <p className="text-slate-500">Loading...</p>;

  const isPro = data.plan === 'pro';
  return (
    <Card title="Plan and billing">
      <div className="space-y-3 text-sm">
        <p>
          Current plan: <span className="font-semibold">{isPro ? 'Pro' : 'Free'}</span>{' '}
          <span className="text-slate-500">({data.status})</span>
        </p>
        <p>
          Doctors: {data.doctorCount}
          {data.maxDoctors !== null ? ` of ${data.maxDoctors}` : ' (unlimited)'}
        </p>
        <p>Patient website chat embed: {data.chatbotEmbed ? 'included' : 'Pro only'}</p>
        <ErrorText error={error ?? checkoutState.error} />
        {!isPro && (
          <Button onClick={upgrade} disabled={checkoutState.isLoading}>
            {checkoutState.isLoading ? 'Opening checkout...' : 'Upgrade to Pro'}
          </Button>
        )}
      </div>
    </Card>
  );
}
