import { createRoot } from 'react-dom/client';
import styles from './styles.css?inline';
import { Widget } from './Widget';

// Entry point. Reads the hospital key from its own <script> tag:
//   <script src="https://cdn.example/medigrant-chat.js" data-hospital-key="pk_..." data-api="https://api.example/api"></script>
// The widget renders inside a shadow root, so the host page's CSS cannot restyle it, and its CSS cannot leak out.
function boot() {
  const script = document.currentScript as HTMLScriptElement | null;
  const hospitalKey = script?.dataset.hospitalKey;
  if (!hospitalKey) {
    console.error('[medigrant-chat] data-hospital-key is missing from the script tag');
    return;
  }
  const apiBase = script?.dataset.api ?? `${new URL(script!.src).origin}/api`;
  // data-payments points at the payments service when it is not on the API's host under /api/payments (development).
  const paymentsBase = script?.dataset.payments ?? `${apiBase}/payments`;

  const host = document.createElement('div');
  host.id = 'medigrant-chat-host';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  // Tailwind's theme variables are declared on :root, which does not match inside a shadow root.
  style.textContent = styles.replaceAll(':root', ':host');
  shadow.appendChild(style);

  const mount = document.createElement('div');
  shadow.appendChild(mount);
  createRoot(mount).render(<Widget apiBase={apiBase} paymentsBase={paymentsBase} hospitalKey={hospitalKey} />);
}

boot();
