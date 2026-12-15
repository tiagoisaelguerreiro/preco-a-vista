// Public hosted links only. The project owner, not a URL pattern, verifies the recipient.
// Match the entire original string so that URL normalisation cannot conceal paths or credentials.
const providers = [
  ['PayPal', /^https:\/\/(?:www\.)?paypal\.me\/[A-Za-z0-9]{1,20}\/?$/],
  ['PayPal', /^https:\/\/(?:www\.)?paypal\.com\/paypalme\/[A-Za-z0-9]{1,20}\/?$/],
  ['PayPal', /^https:\/\/(?:www\.)?paypal\.com\/donate\/?\?hosted_button_id=[A-Z0-9]{13}$/],
  ['Stripe', /^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9]{12,100}\/?$/],
  ['Ko-fi', /^https:\/\/ko-fi\.com\/[A-Za-z0-9][A-Za-z0-9_-]{0,49}\/?$/],
  ['Buy Me a Coffee', /^https:\/\/(?:www\.)?buymeacoffee\.com\/[A-Za-z0-9][A-Za-z0-9_-]{0,49}\/?$/]
];

export function supportLink(url) {
  if (typeof url !== 'string' || url.length > 150 || url !== url.trim()) return null;
  const provider = providers.find(([, pattern]) => pattern.test(url));
  if (!provider) return null;
  return { href: url, name: provider[0], host: new URL(url).hostname };
}
