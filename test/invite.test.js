import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteLink, readInvite } from '../js/invite.js';
const times = { '0': 1, '600+0': 1 };
const ext = { protocol: 'chrome-extension:', origin: 'null', pathname: '/index.html' };
test('le lien se relit à l’identique', () => {
  const i = { code: 'ABCDEFGH', name: 'Léa & Co #1', time: '0', color: 'w' };
  const url = inviteLink(i, ext);
  assert.ok(url.startsWith('https://pabdart.github.io/pabchess/#'));
  assert.deepEqual(readInvite(new URL(url).hash, times), i);
  assert.ok(inviteLink(i, { protocol: 'https:', origin: 'https://a.b', pathname: '/c/' }).startsWith('https://a.b/c/#'));
});
test('une invitation abîmée est ignorée ou corrigée', () => {
  for (const h of ['', '#', '#ami=abc', '#ami=<script>']) assert.equal(readInvite(h, times), null);
  assert.deepEqual(readInvite('#ami=ABCDEFGH&temps=constructor&couleur=z', times), { code: 'ABCDEFGH', name: 'Un ami', time: '600+0', color: 'r' });
});
