import JsBarcode from 'jsbarcode';
import { useEffect, useRef } from 'react';

// Code 128 barcode of the receipt number, drawn as SVG so it stays sharp when printed.
export function ReceiptBarcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (ref.current) {
      JsBarcode(ref.current, value, {
        format: 'CODE128',
        width: 1.6,
        height: 48,
        displayValue: true,
        fontSize: 12,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
    }
  }, [value]);

  return <svg ref={ref} className="h-auto w-full max-w-xs" />;
}
