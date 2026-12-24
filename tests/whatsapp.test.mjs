import test from 'node:test';
import assert from 'node:assert/strict';
import { waNumber, fillTemplate, unfilledPlaceholders, waUrl, waDisabledReason } from '../docs/js/whatsapp.js';

test('waNumber adds 91 to 10-digit numbers and keeps foreign ones', () => {
  assert.equal(waNumber('9000000001'), '919000000001');
  assert.equal(waNumber('90000 00001'), '919000000001');
  assert.equal(waNumber('09000000001'), '919000000001');
  assert.equal(waNumber('919000000001'), '919000000001');
  assert.equal(waNumber('+91 90000-00001'), '919000000001');
  assert.equal(waNumber('+971500000000'), '971500000000');
});

test('waNumber rejects missing or unusable values', () => {
  for (const bad of ['', null, undefined, '12345', 'call later', '9000000001/9000000002', '+0123456789', '9000000001\n9000000002']) {
    assert.equal(waNumber(bad), '', String(bad));
  }
});

test('fillTemplate replaces known values and leaves the rest visible', () => {
  const out = fillTemplate('Hi {name}, {staff} here. Flat {flat}. {name}!', { name: 'Asha', staff: 'Ravi', flat: '  ' });
  assert.equal(out, 'Hi Asha, Ravi here. Flat {flat}. Asha!');
  assert.deepEqual(unfilledPlaceholders(out), ['{flat}']);
  assert.deepEqual(unfilledPlaceholders('{nmae} {nmae}'), ['{nmae}']);
  assert.equal(fillTemplate('{toString}', {}), '{toString}');
  // A value containing braces or $ is inserted literally, not expanded again.
  assert.equal(fillTemplate('{name}', { name: '$& {staff}', staff: 'x' }), '$& {staff}');
});

test('waUrl encodes Hindi, Bengali, newlines, & and #', () => {
  const message = 'नमस्ते आशा\nনমস্কার\r\nA & B #2 50% ?x=1+1';
  const url = waUrl('9000000001', message);
  assert.ok(url.startsWith('https://wa.me/919000000001?text='));
  const query = url.split('?text=')[1];
  assert.doesNotMatch(query, /[&#+ \n?]/);
  assert.match(query, /%0A/);
  assert.equal(new URL(url).searchParams.get('text'), message.replace(/\r\n/g, '\n'));
});

test('waUrl survives a broken character and refuses a bad number', () => {
  assert.equal(new URL(waUrl('9000000001', 'a\uD800b 😀')).searchParams.get('text'), 'a\uFFFDb 😀');
  assert.equal(waUrl('', 'hi'), '');
});

test('waDisabledReason explains why the action is unavailable', () => {
  assert.match(waDisabledReason({ mobile: '' }), /No mobile number/);
  assert.match(waDisabledReason({ mobile: '123' }), /not a usable/);
  assert.equal(waDisabledReason({ mobile: '9000000001' }), '');
});
