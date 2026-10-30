// jsbarcode ships without types. This declares the part the receipt uses: drawing a barcode into an SVG or canvas.
declare module 'jsbarcode' {
  type Options = {
    format?: 'CODE128' | 'CODE39' | 'EAN13' | 'UPC';
    width?: number;
    height?: number;
    displayValue?: boolean;
    fontSize?: number;
    font?: string;
    margin?: number;
    background?: string;
    lineColor?: string;
    textMargin?: number;
  };
  function JsBarcode(element: SVGElement | HTMLCanvasElement, value: string, options?: Options): void;
  export default JsBarcode;
}
