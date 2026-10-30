import { Printer } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/lib/errors';
import { useBookingReceiptQuery } from '@/services/api';
import { ReceiptDocument } from '@/features/bookings/components/receipt-document';
import { printElement } from '@/features/bookings/print-element';

// The receipt in a wide dialog, so it fits without scrolling. Print sends only the receipt to the print window.
export function ReceiptDialog({ bookingId, onOpenChange }: { bookingId: string | null; onOpenChange: (open: boolean) => void }) {
  const { data: receipt, isLoading, error } = useBookingReceiptQuery(bookingId ?? '', { skip: !bookingId });
  const receiptRef = useRef<HTMLDivElement>(null);

  return (
    <Dialog open={bookingId !== null} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-5xl">
        {isLoading && <Skeleton className="m-8 h-80" />}
        {error && <p className="p-8 text-sm text-destructive">{getErrorMessage(error)}</p>}
        {receipt && (
          <>
            <div ref={receiptRef}>
              <ReceiptDocument receipt={receipt} />
            </div>
            <DialogFooter className="m-0 rounded-none border-t bg-muted/30 px-10 py-5 sm:justify-end">
              <Button onClick={() => receiptRef.current && printElement(receiptRef.current)}>
                <Printer /> Print receipt
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
