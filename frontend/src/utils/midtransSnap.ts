declare global {
  interface Window {
    snap?: {
      pay: (
        token: string,
        callbacks?: {
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

export function ensureSnapScript(clientKey: string, snapJsUrl: string): Promise<void> {
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-midtrans-snap], script[src*="snap.js"]'
    );
    if (existing) {
      const currentKey = existing.getAttribute('data-client-key') || '';
      const currentSrc = existing.getAttribute('src') || '';
      if (currentKey === clientKey && currentSrc === snapJsUrl && window.snap) {
        resolve();
        return;
      }
      if (currentKey === clientKey && currentSrc === snapJsUrl) {
        existing.addEventListener('load', () => resolve(), { once: true });
        setTimeout(() => resolve(), 1200);
        return;
      }
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = snapJsUrl;
    script.setAttribute('data-client-key', clientKey);
    script.setAttribute('data-midtrans-snap', 'true');
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

export async function loadPublicMidtransSnap(): Promise<{ demoSimulationEnabled: boolean }> {
  try {
    const res = await fetch('/api/settings/public');
    if (!res.ok) return { demoSimulationEnabled: false };
    const json = await res.json();
    if (json?.clientKey) {
      await ensureSnapScript(
        json.clientKey,
        json.snapJsUrl || 'https://app.sandbox.midtrans.com/snap/snap.js'
      );
    }
    return { demoSimulationEnabled: Boolean(json?.demoSimulationEnabled) };
  } catch {
    // ignore public settings network error
    return { demoSimulationEnabled: false };
  }
}

export async function openMidtransSnap(
  snapToken: string
): Promise<'success' | 'pending' | 'error' | 'close'> {
  await loadPublicMidtransSnap();
  return new Promise((resolve) => {
    if (!window.snap?.pay) {
      resolve('error');
      return;
    }
    window.snap.pay(snapToken, {
      onSuccess: () => resolve('success'),
      onPending: () => resolve('pending'),
      onError: () => resolve('error'),
      onClose: () => resolve('close'),
    });
  });
}
