import { Banknote, CreditCard, Link2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { getErrorMessage } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import { api, BookingRow, useCardPaymentLinkMutation, useTakeCashPaymentMutation } from '@/services/api';
import { useDispatch } from 'react-redux';

const STATUS_LABEL: Record<BookingRow['paymentStatus'], string> = {
  not_required: 'Free',
  pending: 'Awaiting card payment',
  paid: 'Paid',
  due: 'Due at desk',
  expired: 'Not paid',
  refund_due: 'Refund due',
  refunded: 'Refunded',
};

const STATUS_VARIANT: Record<BookingRow['paymentStatus'], 'default' | 'secondary' | 'outline' | 'destructive'> = {
  not_required: 'outline',
  pending: 'outline',
  paid: 'default',
  due: 'secondary',
  expired: 'outline',
  refund_due: 'destructive',
  refunded: 'outline',
};

// The fee and how it stands for one booking. Staff who take payments can record cash or send the patient a card link.
// The payments service records the payment and its copy reaches the API a moment later, so the row shows "Paid" at once
// and the list refreshes shortly after.
export function PaymentCell({
  booking,
  canTakePayment,
  cardAvailable,
}: {
  booking: BookingRow;
  canTakePayment: boolean;
  cardAvailable: boolean;
}) {
  const dispatch = useDispatch();
  const [takeCash, cash] = useTakeCashPaymentMutation();
  const [cardLink, link] = useCardPaymentLinkMutation();
  const [confirmCash, setConfirmCash] = useState(false);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [paidHere, setPaidHere] = useState(false);

  if (booking.priceCents <= 0) return <span className="text-sm text-muted-foreground">Free</span>;

  const amount = formatMoney(booking.priceCents, booking.currency);
  const status = paidHere ? 'paid' : booking.paymentStatus;
  const canCollect = canTakePayment && status === 'due' && booking.status !== 'cancelled';

  async function onCash() {
    try {
      await takeCash(booking.id).unwrap();
      setPaidHere(true);
      setConfirmCash(false);
      toast.success(`${amount} recorded as paid in cash`);
      setTimeout(() => dispatch(api.util.invalidateTags(['Bookings'])), 2500);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function onCardLink() {
    try {
      const { url } = await cardLink(booking.id).unwrap();
      setLinkUrl(url);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium tabular-nums">{amount}</span>
        <Badge variant={STATUS_VARIANT[status]}>
          {status === 'paid' && booking.paymentMethod === 'card' && <CreditCard />}
          {status === 'paid' && (booking.paymentMethod === 'cash' || paidHere) && <Banknote />}
          {STATUS_LABEL[status]}
        </Badge>
      </div>
      {canCollect && (
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={() => setConfirmCash(true)}>
            <Banknote /> Cash
          </Button>
          {cardAvailable && (
            <Button size="sm" variant="outline" onClick={onCardLink} disabled={link.isLoading}>
              <Link2 /> {link.isLoading ? 'Opening...' : 'Card link'}
            </Button>
          )}
        </div>
      )}

      <Dialog open={confirmCash} onOpenChange={(open) => !open && !cash.isLoading && setConfirmCash(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record {amount} paid in cash?</DialogTitle>
            <DialogDescription>
              {booking.patientName} with {booking.doctor.displayName}. The receipt will show the booking as paid in cash.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmCash(false)} disabled={cash.isLoading}>
              Cancel
            </Button>
            <Button onClick={onCash} disabled={cash.isLoading}>
              {cash.isLoading ? 'Recording...' : 'Record cash payment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkUrl !== null} onOpenChange={(open) => !open && setLinkUrl(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Card payment link</DialogTitle>
            <DialogDescription>
              Send this to {booking.patientName}, or open it on the desk screen. It takes {amount} by card through Stripe and
              stays open for 23 hours.
            </DialogDescription>
          </DialogHeader>
          <Input readOnly value={linkUrl ?? ''} onFocus={(e) => e.currentTarget.select()} />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(linkUrl ?? '');
                  toast.success('Link copied');
                } catch {
                  // The browser can refuse clipboard access. The link is selected, so it can be copied by hand.
                  toast.error('Could not copy. Select the link and press Ctrl+C.');
                }
              }}
            >
              Copy link
            </Button>
            <Button onClick={() => window.open(linkUrl ?? '', '_blank', 'noopener')}>Open</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
