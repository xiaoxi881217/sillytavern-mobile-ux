import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const source = readFileSync(resolve(root, 'index.js'), 'utf8');
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
const dictionary = JSON.parse(readFileSync(resolve(root, 'i18n/zh-cn.json'), 'utf8'));
const template = readFileSync(resolve(root, 'settings.html'), 'utf8');
const core = resolve(root, '../SillyTavern/public/index.html');

test('extension lifecycle and files', () => {
    for (const name of ['activate', 'disable', 'delete', 'clean']) {
        assert.match(source, new RegExp(`export function ${manifest.hooks[name]}\\(`));
    }
    for (const name of [manifest.js, manifest.css, ...Object.values(manifest.i18n)]) {
        assert.ok(readFileSync(resolve(root, name)).length > 0);
    }
});

test('navigation targets exist in checked core version', () => {
    const html = readFileSync(core, 'utf8');
    for (const selector of source.matchAll(/\['[^']+', '[^']+', '#([\w-]+)'/g)) {
        assert.match(html, new RegExp(`id="${selector[1]}"`));
    }
});

test('interface strings have namespaced Chinese translations', () => {
    for (const [, key, label] of template.matchAll(/data-i18n="(qingjian:[^"]+)"[^>]*>([^<]+)</g)) {
        assert.equal(dictionary[key], label, key);
        assert.match(label, /[\u4e00-\u9fff]/, key);
    }
    const labels = [
        ...source.matchAll(/\{ group: '([^']+)'/g),
        ...source.matchAll(/\['[^']+', '([^']+)', '#/g),
        ...source.matchAll(/\b(?:text|button)\('([^']+)'/g),
    ].map(match => match[1]);
    for (const label of labels) {
        assert.match(label, /[\u4e00-\u9fff]/, label);
        assert.equal(dictionary[`qingjian:${label}`], label);
    }
    assert.match(template, /id="qingjian-settings"[^>]*lang="zh-CN"/);
    assert.match(source, /root\.lang = 'zh-CN'/);
    assert.match(source, /item\.lang = heading\.closest\('\[lang\]:not\(html\)'\)\?\.lang \|\| 'und'/);
    assert.ok(Object.keys(dictionary).every(key => key.startsWith('qingjian:')));
});

test('no duplicated chat UI or polling', () => {
    assert.doesNotMatch(source, /setInterval|innerHTML|#chat\s*>|observer\.observe\(document\.body/);
    assert.match(source, /if \(open\) document\.addEventListener\('pointerdown', onOutsidePointerDown\)/);
    assert.match(source, /document\.removeEventListener\('pointerdown', onOutsidePointerDown\)/);
    assert.match(source, /focusFrame = requestAnimationFrame\(\(\) => \{\s*focusFrame = requestAnimationFrame/);
    assert.match(source, /if \(root && !sheet\.hidden\) sheet\.querySelector\('button'\)\?\.focus/);
    assert.match(source, /cancelAnimationFrame\(focusFrame\)/);
});
