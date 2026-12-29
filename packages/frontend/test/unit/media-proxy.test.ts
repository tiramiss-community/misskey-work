/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { MediaProxy } from '../../../frontend-shared/js/media-proxy.js';
import type { entities } from 'misskey-js';

const instance = 'https://example.test';
const local = instance + '/proxy';
const external = 'https://cdn.example.test/media';
const source = 'https://images.example.test/猫.png?size=128&frame=1+2';
const saved = '/proxy/avatar.webp?url=' + encodeURIComponent(source) + '&avatar=1';

describe.each([local, external])('mediaProxy = %s', mediaProxy => {
	const proxy = new MediaProxy({ mediaProxy } as entities.MetaDetailed, instance);

	test.each([saved, instance + saved])('保存済みの URL を二重にプロキシしない %s', url => {
		const result = new URL(proxy.getStaticImageUrl(url));
		expect(result.origin + result.pathname).toBe(local + '/avatar.webp');
		expect(result.searchParams.get('url')).toBe(source);
		expect(result.searchParams.get('static')).toBe('1');
		expect(result.searchParams.get('avatar')).toBe('1');
		expect(proxy.getStaticImageUrl(result.href)).toBe(result.href);
	});

	test('保存済みの相対 URL から元画像を取り出す', () => {
		const result = new URL(proxy.getProxiedImageUrl(saved, 'preview'));
		expect(result.href.startsWith(mediaProxy + '/preview.webp?')).toBe(true);
		expect(result.searchParams.get('url')).toBe(source);
		expect(result.searchParams.get('preview')).toBe('1');
	});

	test('アバターの切り抜きは本体のプロキシを使う', () => {
		const result = new URL(proxy.getProxiedImageUrl(mediaProxy + saved.slice('/proxy'.length), undefined, true));
		expect(result.origin + result.pathname).toBe(local + '/image.webp');
		expect(result.searchParams.get('url')).toBe(source);
		expect(result.searchParams.get('origin')).toBe('1');
	});

	test('ローカル絵文字は既存のクエリを保って静止画にする', () => {
		expect(proxy.getStaticImageUrl('/emoji/test.webp?fallback=1')).toBe(instance + '/emoji/test.webp?fallback=1&static=1');
	});
});
