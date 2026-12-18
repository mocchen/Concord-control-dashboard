import test from 'node:test';
import assert from 'node:assert/strict';

import { groupIconKind, groupIconSrc } from '../src/group-icon.js';

test('proxy group icon config supports builtin, image, emoji and fallback forms', () => {
  assert.equal(groupIconKind('globe'), 'builtin');
  assert.equal(groupIconKind('bolt'), 'builtin');
  assert.equal(groupIconKind('play'), 'builtin');
  assert.equal(groupIconKind('https://example.com/icon.png'), 'image');
  assert.equal(groupIconKind('//cdn.example/icon.svg'), 'image');
  assert.equal(groupIconKind('icons/airport.png'), 'image');
  assert.equal(groupIconKind('/icons/airport.svg'), 'image');
  assert.equal(groupIconKind('./icon.webp'), 'image');
  assert.equal(groupIconKind('data:image/svg+xml;base64,PHN2Zy8+'), 'image');
  assert.equal(groupIconKind('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z"/></svg>'), 'image');
  assert.equal(groupIconKind('🚀'), 'emoji');
  assert.equal(groupIconKind('rocket'), 'initial');
  assert.equal(groupIconKind(''), 'initial');
});

test('relative group icons resolve against the dashboard URL', () => {
  assert.equal(
    groupIconSrc('icons/airport.png', 'http://192.168.77.1/dashboard/'),
    'http://192.168.77.1/dashboard/icons/airport.png',
  );
  assert.equal(
    groupIconSrc('https://example.com/icon.png', 'http://192.168.77.1/dashboard/'),
    'https://example.com/icon.png',
  );
  assert.equal(
    groupIconSrc('//cdn.example/icon.png', 'http://192.168.77.1/dashboard/'),
    '//cdn.example/icon.png',
  );
  assert.equal(
    groupIconSrc('data:image/svg+xml,%3Csvg/%3E', 'http://192.168.77.1/dashboard/'),
    'data:image/svg+xml,%3Csvg/%3E',
  );
  assert.match(
    groupIconSrc('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'http://192.168.77.1/dashboard/'),
    /^data:image\/svg\+xml;charset=utf-8,/,
  );
});
