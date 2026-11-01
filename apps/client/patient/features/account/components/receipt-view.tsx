'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarClock, Download, Loader2, MapPin, Stethoscope, Video, Building2 } from 'lucide-react';
import JsBarcode from 'jsbarcode';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AccountError, accountApi } from '@/features/account/api';
import { downloadReceiptPdf } from '@/features/account/lib/receipt-pdf';
import { VisitNoteCard } from '@/features/account/components/visit-note-card';

// The receipt for one of the patient's bookings. The receipt itself stays plain black on white, so it prints the same
// way it looks here. The page around it shows the actions and the doctor's note, when there is one.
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

  if (isLoading) return <p className="py-24 text-center text-sm text-muted-foreground">Loading your receipt...</p>;
  if (error || !receipt) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-24 text-center">
        <p className="text-lg font-semibold">We could not find this receipt</p>
        <p className="text-sm text-muted-foreground">{error instanceof AccountError ? error.message : 'Please try again.'}</p>
        <Link href="/account" className="inline-block text-sm font-medium text-teal-700 hover:underline">
          Back to my bookings
        </Link>
      </div>
    );
  }

  const start = new Date(receipt.booking.startUtc);
  const end = new Date(receipt.booking.endUtc);
  const zone = receipt.booking.timezone;
  const isVideo = receipt.booking.visitType === 'video';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/account" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground">
          <ArrowLeft className="size-4" />
          Back to my bookings
        </Link>
        <Button onClick={onDownload} disabled={downloading} className="rounded-full bg-teal-600 px-5 hover:bg-teal-700">
          {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          {downloading ? 'Creating PDF...' : 'Download PDF'}
        </Button>
      </div>
      {downloadError && <p className="text-sm text-destructive">{downloadError}</p>}

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Your appointment receipt</h1>
        <p className="text-sm text-muted-foreground">Keep this for your records. It shows the same details as the confirmation.</p>
      </div>

      {/* The receipt. Plain black on white, so it looks the same on screen and on paper. */}
      <article className="overflow-hidden rounded-3xl border bg-white text-black shadow-sm print:border-0 print:shadow-none">
        <header className="flex items-end justify-between gap-6 border-b-2 border-black px-8 pb-4 pt-8">
          <div>
            <p className="text-xl font-bold">{receipt.hospital.name}</p>
            {receipt.hospital.address && <p className="text-sm">{receipt.hospital.address}</p>}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs font-semibold uppercase tracking-wider">Appointment receipt</p>
            <p className="font-mono text-base font-bold">{receipt.receiptNumber}</p>
          </div>
        </header>

        <div className="grid gap-8 px-8 py-7 md:grid-cols-2">
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
              <CalendarClock className="size-3.5" />
              Date and time
            </p>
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

          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 text-sm">
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
                <Stethoscope className="size-3.5" />
                Doctor
              </dt>
              <dd className="font-medium">{receipt.booking.doctorName}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
                {isVideo ? <Video className="size-3.5" /> : <Building2 className="size-3.5" />}
                Visit
              </dt>
              <dd className="font-medium">{isVideo ? 'Video call' : 'In person'}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">Patient</dt>
              <dd className="font-medium">{receipt.booking.patientName}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
                <MapPin className="size-3.5" />
                Contact
              </dt>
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

        <div className="flex justify-center border-t border-dashed border-black px-8 py-7">
          <svg ref={barcodeRef} className="h-auto w-full max-w-xs" />
        </div>
      </article>

      {/* The doctor's note and files, shown when the doctor has written them. */}
      <VisitNoteCard bookingId={bookingId} />
    </div>
  );
}
