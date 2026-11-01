import bwipjs from 'bwip-js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// The receipt as BookingsService.receipt returns it.
export type ReceiptData = {
  receiptNumber: string;
  hospital: { name: string; address: string | null };
  booking: {
    startUtc: Date | string;
    endUtc: Date | string;
    timezone: string;
    visitType: 'in_person' | 'video';
    patientName: string;
    patientEmail: string | null;
    patientPhone: string | null;
    reason: string | null;
    doctorName: string;
  };
};

// A4 in points. Plain black text on white, so it prints cleanly. The same layout as the patient site's receipt, built
// on the server so the chat widget can offer it as a plain download, without leaving the hospital's site.
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 56;

// viewerTimezone is the patient's own timezone. When it differs from the hospital's, a "Your time" line is added.
export async function buildReceiptPdf(receipt: ReceiptData, viewerTimezone?: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Appointment receipt ${receipt.receiptNumber}`);
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0, 0, 0);

  const start = new Date(receipt.booking.startUtc);
  const end = new Date(receipt.booking.endUtc);
  const zone = receipt.booking.timezone;
  const day = start.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
  const clock = (d: Date, tz: string) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  // The standard fonts only cover basic Latin, so a plain hyphen, not an en dash.
  const time = `${clock(start, zone)} - ${clock(end, zone)}`;
  const ownZone = viewerTimezone && viewerTimezone !== zone ? viewerTimezone : null;
  const ownDay = ownZone
    ? start.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ownZone })
    : null;
  const contact = [receipt.booking.patientPhone, receipt.booking.patientEmail].filter(Boolean).join(' / ') || '-';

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

  field('Date', day);
  field('Time', `${time}  (${zone})`);
  if (ownZone) field('Your time', `${ownDay}, ${clock(start, ownZone)} - ${clock(end, ownZone)}  (${ownZone})`);
  field('Patient', receipt.booking.patientName);
  field('Doctor', receipt.booking.doctorName);
  field('Visit', receipt.booking.visitType === 'video' ? 'Online video consultation' : 'In person');
  field('Contact', contact);
  if (receipt.booking.reason) field('Reason', receipt.booking.reason);

  // Barcode of the receipt number at the bottom. bwip-js draws it without a browser canvas.
  const png = await bwipjs.toBuffer({
    bcid: 'code128',
    text: receipt.receiptNumber,
    scale: 3,
    height: 12,
    includetext: true,
    textxalign: 'center',
  });
  const barcode = await pdf.embedPng(png);
  const barcodeWidth = 220;
  const barcodeHeight = (barcode.height / barcode.width) * barcodeWidth;
  // A dashed tear line, then the barcode below it, placed from its real height so the two never overlap.
  const lineY = 70 + barcodeHeight + 18;
  page.drawLine({ start: { x: MARGIN, y: lineY }, end: { x: PAGE_WIDTH - MARGIN, y: lineY }, thickness: 0.8, color: ink, dashArray: [4, 4] });
  page.drawImage(barcode, { x: (PAGE_WIDTH - barcodeWidth) / 2, y: 70, width: barcodeWidth, height: barcodeHeight });

  return pdf.save();
}
