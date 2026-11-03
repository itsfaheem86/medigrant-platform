import JsBarcode from 'jsbarcode';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { AccountReceipt } from '@/features/account/api';

// A4 in points. Plain black text on white, so the PDF prints cleanly and reads the same on any device.
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 56;

// The barcode is drawn to a canvas and embedded as an image. This runs in the browser only.
function barcodeDataUrl(value: string): string {
  const canvas = document.createElement('canvas');
  JsBarcode(canvas, value, {
    format: 'CODE128',
    width: 2,
    height: 70,
    displayValue: true,
    fontSize: 16,
    margin: 0,
    background: '#ffffff',
    lineColor: '#000000',
  });
  return canvas.toDataURL('image/png');
}

export async function buildReceiptPdf(receipt: AccountReceipt): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0, 0, 0);

  const start = new Date(receipt.booking.startUtc);
  const end = new Date(receipt.booking.endUtc);
  const zone = receipt.booking.timezone;
  const day = start.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
  const time = `${start.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone })} – ${end.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone })}`;
  const contact = [receipt.booking.patientPhone, receipt.booking.patientEmail].filter(Boolean).join(' · ') || '-';

  let y = PAGE_HEIGHT - MARGIN;
  const line = (text: string, size: number, font = regular) => {
    page.drawText(text, { x: MARGIN, y, size, font, color: ink });
    y -= size + 8;
  };
  const field = (label: string, value: string) => {
    page.drawText(label.toUpperCase(), { x: MARGIN, y, size: 9, font: bold, color: ink });
    y -= 14;
    page.drawText(value, { x: MARGIN, y, size: 12, font: regular, color: ink });
    y -= 26;
  };

  // Header: the hospital, and the receipt number on the right.
  line(receipt.hospital.name, 18, bold);
  if (receipt.hospital.address) line(receipt.hospital.address, 11);
  page.drawText('APPOINTMENT RECEIPT', { x: PAGE_WIDTH - MARGIN - 150, y: PAGE_HEIGHT - MARGIN, size: 9, font: bold, color: ink });
  page.drawText(receipt.receiptNumber, { x: PAGE_WIDTH - MARGIN - 150, y: PAGE_HEIGHT - MARGIN - 14, size: 13, font: bold, color: ink });
  y -= 10;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 1.5, color: ink });
  y -= 30;

  // Appointment, then the people and visit.
  field('Date', day);
  field('Time', `${time}  (${zone})`);
  field('Patient', receipt.booking.patientName);
  field('Doctor', receipt.booking.doctorName);
  field('Visit', receipt.booking.visitType === 'video' ? 'Online video consultation' : 'In person');
  field('Contact', contact);
  if (receipt.payment) {
    const p = receipt.payment;
    const amount = `${(p.amountCents / 100).toFixed(2)} ${p.currency.toUpperCase()}`;
    const how =
      p.status === 'paid' ? `paid ${p.method === 'card' ? 'by card' : 'in cash'}`
      : p.status === 'due' ? 'to pay at the hospital'
      : p.status === 'pending' ? 'waiting for card payment'
      : p.status === 'refunded' ? 'refunded'
      : 'not paid';
    field('Payment', `${amount}, ${how}`);
  }
  // The join link for an online visit, in small type and wrapped so the whole address fits the page.
  if (receipt.joinUrl) {
    page.drawText('JOIN THE ONLINE VISIT', { x: MARGIN, y, size: 9, font: bold, color: ink });
    y -= 14;
    for (const part of receipt.joinUrl.match(/.{1,80}/g) ?? []) {
      page.drawText(part, { x: MARGIN, y, size: 9, font: regular, color: ink });
      y -= 12;
    }
    y -= 14;
  }
  if (receipt.booking.reason) field('Reason', receipt.booking.reason);

  // Barcode of the receipt number, at the bottom of the page.
  const barcode = await pdf.embedPng(barcodeDataUrl(receipt.receiptNumber));
  const barcodeWidth = 260;
  const barcodeHeight = (barcode.height / barcode.width) * barcodeWidth;
  page.drawLine({ start: { x: MARGIN, y: 150 }, end: { x: PAGE_WIDTH - MARGIN, y: 150 }, thickness: 0.8, color: ink, dashArray: [4, 4] });
  page.drawImage(barcode, { x: (PAGE_WIDTH - barcodeWidth) / 2, y: 90, width: barcodeWidth, height: barcodeHeight });

  return pdf.save();
}

// Builds the PDF and starts a download of it, named after the receipt number.
export async function downloadReceiptPdf(receipt: AccountReceipt) {
  const bytes = await buildReceiptPdf(receipt);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${receipt.receiptNumber}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
