/** Browser side of phone notifications. Every call is safe on a browser that has none of this. */
export type PhoneState = 'loading' | 'off' | 'on' | 'blocked' | 'install' | 'unsupported';

const registration = async () => (await navigator.serviceWorker.getRegistration('/')) ?? null;
const current = async () => (await registration())?.pushManager.getSubscription() ?? null;
const JSON_TYPE = { 'Content-Type': 'application/json' };
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhones and iPads allow notifications only for a site kept on the home screen. */
const needsInstall = () =>
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
  !window.matchMedia('(display-mode: standalone)').matches;

export async function phoneState(): Promise<PhoneState> {
  if (!supported()) return needsInstall() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const mine = Notification.permission === 'granted' ? await current() : null;
  if (!mine) return 'off';
  // The browser may still be signed up for whoever used it before, or for a request that never reached us.
  const known = await fetch('/api/push', { method: 'PUT', headers: JSON_TYPE, body: JSON.stringify({ endpoint: mine.endpoint }) })
    .then((res) => res.json())
    .catch(() => null);
  return known?.on === false ? 'off' : 'on';
}

function toBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(
    key
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(key.length / 4) * 4, '=')
  );
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

/** Asks the browser, then tells our server. Throws a sentence the reader can act on. */
export async function switchOn(publicKey: string): Promise<{ state: PhoneState; tested: boolean }> {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') return { state: answer === 'denied' ? 'blocked' : 'off', tested: false };
  await navigator.serviceWorker.register('/sw.js');
  const ready = await navigator.serviceWorker.ready;
  // A subscription made with an older key can no longer be reached.
  await (await ready.pushManager.getSubscription())?.unsubscribe();
  const made = await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
  const res = await fetch('/api/push', { method: 'POST', headers: JSON_TYPE, body: JSON.stringify(made.toJSON()) }).catch(() => null);
  const reply = await res?.json().catch(() => null);
  if (!res?.ok) {
    await made.unsubscribe();
    throw new Error(reply?.error ?? 'That did not work. Please try again.');
  }
  return { state: 'on', tested: reply?.tested === true };
}

/** Also runs at sign-out, so a shared computer does not keep showing one reader's stocks to the next. */
export async function switchOff(): Promise<PhoneState> {
  if (!supported()) return 'unsupported';
  const mine = await current();
  if (!mine) return 'off';
  await fetch('/api/push', {
    method: 'DELETE',
    headers: JSON_TYPE,
    body: JSON.stringify({ endpoint: mine.endpoint }),
  }).catch(() => null);
  await mine.unsubscribe();
  return 'off';
}
