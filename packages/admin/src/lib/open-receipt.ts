import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';

// Downloads a payment's PDF receipt. Stripe serves the PDF as a download, so the current page stays where it is and
// no extra tab is needed. The link is fetched on each click, because Stripe's links expire.
export async function openReceipt(fetchUrl: () => Promise<{ url: string }>) {
  try {
    const { url } = await fetchUrl();
    window.location.assign(url);
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
