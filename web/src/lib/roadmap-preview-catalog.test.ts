import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureIds } from './roadmap-fixtures.ts';
import {
  expandedKeyOf, findScenario, previewRoutable, scopeAnchor, parsePreviewQuery, previewAllowed, previewHref, PREVIEW_SCENARIOS, scopeHref,
} from './roadmap-preview-catalog.ts';

const q = (s: string) => parsePreviewQuery(new URLSearchParams(s));

test('catalog covers exactly the 12 fixtures once, with valid links', () => {
  assert.deepEqual(PREVIEW_SCENARIOS.map(s => s.id).sort(), [...fixtureIds].sort());
  assert.equal(PREVIEW_SCENARIOS.flatMap(s => s.links).length, 14);
  for (const s of PREVIEW_SCENARIOS) for (const link of s.links) {
    const url = new URL(previewHref(s, link), 'http://x');
    const parsed = q(url.search);
    assert.ok(parsed.ok, s.id + ' ' + url.search);
    assert.equal(parsed.value.scenario, s.id);
    assert.equal(parsed.value.panel, link.panel ?? null);
    assert.ok(scopeHref(previewHref(s, link), s.id));
  }
});

test('query: strict whitelist', () => {
  assert.ok(q('scenario=normal').ok);
  assert.deepEqual(q('scenario=mock&tuan=46&ngay=2027-11-21'), {
    ok: true, value: { scenario: 'mock', panel: null, tuan: 46, ngay: '2027-11-21', work: null },
  });
  for (const bad of [
    '', 'scenario=nope', 'scenario=normal&token=x', 'scenario=normal&scenario=busy',
    'scenario=normal&panel=budget', 'scenario=busy&panel=exam', 'scenario=busy&panel=%3Cb%3E',
    'scenario=normal&tuan=0', 'scenario=normal&tuan=49', 'scenario=normal&tuan=99', 'scenario=normal&tuan=1e1',
    'scenario=normal&ngay=2027-02-30', 'scenario=normal&ngay=2026-01-01', 'scenario=normal&work=a%20b',
    'scenario=normal&work=' + 'a'.repeat(81), 'scenario=__proto__',
  ]) assert.equal(q(bad).ok, false, bad);
  assert.equal(parsePreviewQuery({ scenario: ['a', 'b'] }).ok, false);
  assert.ok(parsePreviewQuery({ scenario: 'busy', panel: 'budget', other: undefined }).ok);
  assert.equal(findScenario('constructor'), null);
});

test('scopeHref isolates roadmap routes and blocks the rest', () => {
  assert.equal(scopeHref('/lo-trinh/tuan/1?work=w1#x', 'normal'), '/lo-trinh/tuan/1?work=w1&scenario=normal#x');
  assert.equal(scopeHref('/', 'busy'), '/?scenario=busy');
  assert.equal(scopeHref('/lo-trinh?scenario=late', 'busy'), '/lo-trinh?scenario=busy');
  assert.equal(scopeHref('/lo-trinh/preview', 'busy'), '/lo-trinh/preview');
  for (const href of [
    '/hoc/bai-13', '/on-tap', '/cai-dat', '//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)',
    '/lo-trinh/../on-tap', '/lo-trinh?foo=1', '/lo-trinh/Bad Path', '', 'lo-trinh',
    '/lo-trinh/khong-ton-tai', '/lo-trinh/tuan/49', '/lo-trinh/tuan/0', '/lo-trinh/tuan/1/khac', '/lo-trinh?tuan=bad&tuan=3',
    '/lo-trinh?tuan=bad', '/lo-trinh?tuan=49', '/lo-trinh?panel=exam', '/?work=a%20b',
  ]) assert.equal(scopeHref(href, 'normal'), null, href);
});

test('week 48 and nested tuan routes are valid', () => {
  assert.ok(q('scenario=normal&tuan=48').ok);
  assert.equal(scopeHref('/lo-trinh/tuan/48/tong-ket?tuan=48', 'week'), '/lo-trinh/tuan/48/tong-ket?tuan=48&scenario=week');
  assert.equal(scopeHref('/lo-trinh?panel=exam', 'mock'), '/lo-trinh?panel=exam&scenario=mock');
});

test('scopeAnchor puts the isolated URL on the link itself and disables the rest', () => {
  const make = (href: string | null) => {
    const attrs = new Map<string, string>(href === null ? [] : [['href', href]]);
    return {
      attrs,
      getAttribute: (n: string) => attrs.get(n) ?? null,
      setAttribute: (n: string, v: string) => { attrs.set(n, v); },
      removeAttribute: (n: string) => { attrs.delete(n); },
    };
  };
  const ok = make('/lo-trinh');
  scopeAnchor(ok, 'normal');
  assert.equal(ok.attrs.get('href'), '/lo-trinh?scenario=normal');
  scopeAnchor(ok, 'normal'); // idempotent: no mutation loop
  assert.equal(ok.attrs.get('href'), '/lo-trinh?scenario=normal');
  for (const href of ['/hoc/bai-13', '/on-tap', 'https://evil.com', '/lo-trinh/khong-ton-tai']) {
    const a = make(href);
    scopeAnchor(a, 'normal');
    assert.equal(a.attrs.has('href'), false, href);
    assert.equal(a.attrs.get('data-preview-blocked'), href);
    assert.equal(a.attrs.get('aria-disabled'), 'true');
  }
  const none = make(null);
  scopeAnchor(none, 'normal');
  assert.equal(none.attrs.size, 0);
});

test('production guard', () => {
  assert.equal(previewAllowed('production'), false);
  assert.equal(previewAllowed('development'), true);
  const env = process.env as Record<string, string | undefined>;
  const saved = env.NODE_ENV;
  env.NODE_ENV = 'production';
  try { assert.equal(previewAllowed('development'), false); assert.equal(previewAllowed(), false); }
  finally { env.NODE_ENV = saved; }
});

test('previewRoutable matches exactly the routes scopeHref can isolate', () => {
  for (const ok of ['/', '/lo-trinh', '/lo-trinh/bat-dau', '/lo-trinh/cau-hinh', '/lo-trinh/tuan/3/tong-ket', '/lo-trinh/preview']) {
    assert.equal(previewRoutable(ok), true, ok);
  }
  for (const no of ['/ca-nhan', '/on-tap', '/hoc/1', '/lo-trinh/khac', '/lo-trinh/tuan/49', '/cai-dat']) {
    assert.equal(previewRoutable(no), false, no);
  }
});

test('expanded-phase key is per scenario and inside the preview namespace', () => {
  assert.notEqual(expandedKeyOf('normal'), expandedKeyOf('busy'));
  assert.notEqual(expandedKeyOf('normal'), 'maipace.roadmap.expanded');
  assert.ok(expandedKeyOf('normal').startsWith('maipace.roadmap-preview.v1:'));
});
