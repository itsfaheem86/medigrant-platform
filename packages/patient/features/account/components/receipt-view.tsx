'use client';

import { useQuery } from '@tanstack/react-query';
import JsBarcode from 'jsbarcode';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AccountError, accountApi } from '@/features/account/api';
import { downloadReceiptPdf } from '@/features/account/lib/receipt-pdf';
import { VisitNoteCard } from '@/features/account/components/visit-note-card';

// The receipt for one of the patient's bookings: the appointment, the people and visit, and a barcode of the receipt
// number. The PDF is built in the browser and downloaded.
export function ReceiptView({ bookingId }: { bookingId: string }) {
  const { data: receipt, error, isLoading } = useQuery({
    queryKey: ['patient', 'receipt', bookingId],
    queryFn: () => accountApi.receipt(bookingId),
  });
  const barcodeRef = useRef<SVGSVGElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (receipt && barcodeRef.current) {
      JsBarcode(barcodeRef.current, receipt.receiptNumber, {
        format: 'CODE128',
        width: 1.6,
        height: 56,
        displayValue: true,
        fontSize: 12,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
    }
  }, [receipt]);

  async function onDownload() {
    if (!receipt) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadReceiptPdf(receipt);
    } catch {
      setDownloadError('The PDF could not be created. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  if (isLoading) return <p className="py-16 text-center text-sm text-muted-foreground">Loading receipt...</p>;
  if (error || !receipt) {
    return (
      <div className="space-y-4 py-16 text-center">
        <p className="text-sm text-destructive">{error instanceof AccountError ? error.message : 'Could not load this receipt.'}</p>
        <Link href="/account" className="text-sm underline underline-offset-4">
          Back to my bookings
        </Link>
      </div>
    );
  }

  const start = new Date(receipt.booking.startUtc);
  const end = new Date(receipt.booking.endUtc);
  const zone = receipt.booking.timezone;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/account" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Back to my bookings
        </Link>
        <div className="flex items-center gap-2">
          <Button onClick={onDownload} disabled={downloading}>
            {downloading ? 'Creating PDF...' : 'Download PDF'}
          </Button>
        </div>
      </div>
      {downloadError && <p className="text-sm text-destructive">{downloadError}</p>}

      {/* The receipt itself. Plain black on white, so it also looks right when printed. */}
      <article className="space-y-6 rounded-2xl border bg-white p-8 text-black">
        <header className="flex items-end justify-between gap-6 border-b-2 border-black pb-4">
          <div>
            <p className="text-xl font-bold">{receipt.hospital.name}</p>
            {receipt.hospital.address && <p className="text-sm">{receipt.hospital.address}</p>}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs font-semibold uppercase tracking-wider">Appointment receipt</p>
            <p className="font-mono text-base font-bold">{receipt.receiptNumber}</p>
          </div>
        </header>

        <div className="grid gap-8 md:grid-cols-2">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider">Date and time</p>
            <p className="text-xl font-bold">
              {start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zone })}
            </p>
            <p className="text-lg">
              {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })}
              {' – '}
              {end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })}
            </p>
            <p className="text-xs">Clinic time zone: {zone}</p>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider">Patient</dt>
              <dd className="font-medium">{receipt.booking.patientName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider">Doctor</dt>
              <dd className="font-medium">{receipt.booking.doctorName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider">Visit</dt>
              <dd className="font-medium">{receipt.booking.visitType === 'video' ? 'Video call' : 'In person'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider">Contact</dt>
              <dd className="break-all">{[receipt.booking.patientPhone, receipt.booking.patientEmail].filter(Boolean).join(' · ') || '-'}</dd>
            </div>
            {receipt.booking.reason && (
              <div className="col-span-2">
                <dt className="text-xs font-semibold uppercase tracking-wider">Reason</dt>
                <dd>{receipt.booking.reason}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="flex justify-center border-t border-dashed border-black pt-6">
          <svg ref={barcodeRef} className="h-auto w-full max-w-xs" />
        </div>
      </article>

      {/* The doctor's note and files, once the doctor has written them. */}
      <VisitNoteCard bookingId={bookingId} />
    </div>
  );
}
