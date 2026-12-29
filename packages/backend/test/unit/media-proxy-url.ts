/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getProxyTargetUrl } from '@misskey-dev/media-core';
import { describe, expect, test } from 'vitest';
import { mediaProxyRedirect, mediaProxyUrl } from '@/misc/media-proxy-url.js';

const source = 'https://example.org/猫 ~.png?a=%20&b=+';
const base = 'https://example.com/proxy';

describe('メディアプロキシの URL 互換性', () => {
	test.each([
		['image', 'image.webp', ''],
		['avatar', 'avatar.webp', '&avatar=1'],
		['static', 'static.webp', '&static=1'],
		['preview', 'preview.webp', '&preview=1'],
	] as const)('保存・API 用の %s', (mode, path, flags) => {
		const url = mediaProxyUrl(base, source, mode);
		expect(url).toBe(`${base}/${path}?url=https%3A%2F%2Fexample.org%2F%E7%8C%AB%20~.png%3Fa%3D%2520%26b%3D%2B${flags}`);
		expect(getProxyTargetUrl(path, Object.fromEntries(new URL(url).searchParams))).toBe(source);
	});

	test.each([
		['thumbnail', 'static.webp', '&static=1'],
		['svg', 'svg.webp', ''],
		['badge', 'emoji.png', '&badge=1'],
		['emoji', 'emoji.webp', '&emoji=1'],
		['emoji-static', 'emoji.webp', '&emoji=1&static=1'],
	] as const)('リダイレクト用の %s', (mode, path, flags) => {
		const url = mediaProxyRedirect(base, source, mode);
		expect(url).toBe(`${base}/${path}?url=https%3A%2F%2Fexample.org%2F%E7%8C%AB+%7E.png%3Fa%3D%2520%26b%3D%2B${flags}`);
		expect(getProxyTargetUrl(path, Object.fromEntries(new URL(url).searchParams))).toBe(source);
	});
});
