'use client';

import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { downloadReceiptPdf } from '@/features/account/lib/receipt-pdf';
import { fetchGuestReceipt } from '@/features/booking/api';

// Downloads the receipt of a booking made without an account. The page keeps the token in its link, so the receipt
// can be downloaded again from the same page.
export function ReceiptDownload({ bookingId, token }: { bookingId: string; token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDownload() {
    setBusy(true);
    setError(null);
    try {
      const receipt = await fetchGuestReceipt(bookingId, token);
      await downloadReceiptPdf(receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download the receipt. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button onClick={onDownload} disabled={busy} className="w-full">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        {busy ? 'Preparing receipt...' : 'Download receipt (PDF)'}
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </div>
  );
}
