import test from 'node:test';
import assert from 'node:assert/strict';
import { supportLink } from '../public/support-link.mjs';
import { readFile } from 'node:fs/promises';

test('Donativos: só aceita páginas de apoio públicas com domínios e caminhos previstos', () => {
  for (const [url, name] of [
    ['https://paypal.me/SupportFixture', 'PayPal'],
    ['https://www.paypal.com/paypalme/SupportFixture/', 'PayPal'],
    ['https://www.paypal.com/donate/?hosted_button_id=ABCD123456789', 'PayPal'],
    ['https://buy.stripe.com/abc123456789012345', 'Stripe'],
    ['https://ko-fi.com/support_fixture', 'Ko-fi'],
    ['https://www.buymeacoffee.com/support-fixture', 'Buy Me a Coffee']
  ]) {
    assert.deepEqual(supportLink(url), {name, href: url, host: new URL(url).hostname});
  }
});

test('Donativos: sem link válido não há destino nem conversão de dados', () => {
  for (const value of [
    '', null, undefined, {}, true, [], ['https://paypal.me/SupportFixture'], 123,
    'javascript:example()', 'http://paypal.me/SupportFixture', '//ko-fi.com/profile',
    'https://paypal.me/', 'https://www.paypal.com/donate/', 'https://ko-fi.com:443/profile',
    'https://paypal.me.example.com/profile', 'https://example.com@ko-fi.com/profile',
    'https://ko-fi.com/profile?redirect=example', 'https://ko-fi.com/profile#data',
    'https://buy.stripe.com/test_abc123456789012345', 'https://buy.stripe.com/abc123456789?a=b',
    'https://www.paypal.com/donate/?hosted_button_id=ABCD123456789&a=b',
    'https://paypal.me/profile/20', 'https://paypal.me/%75ser', 'https://ko-fi.com/../profile',
    'https://ko-fi.com/pro\tfile', 'https://ko-fi.com/profile\n', 'https://ko-fi.com/profile\\more',
    'https://ko-fi.com/'+'a'.repeat(200)
  ]) assert.equal(supportLink(value),null);
});

test('Donativos: configuração pública só contém o endereço ou fica desligada', async () => {
  const config = JSON.parse(await readFile(new URL('../public/support-config.json',import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(config),['url']);
  assert.ok(config.url === '' || supportLink(config.url));
});
