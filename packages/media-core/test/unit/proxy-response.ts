/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import { attachStreamCleanup, createProxyResponseHeaders } from '@/proxy/proxy-response.js';

describe(createProxyResponseHeaders, () => {
	test('正常レスポンスのヘッダーを返す', () => {
		const headers = createProxyResponseHeaders('dummy.png', { ext: 'webp', type: 'image/webp' });

		expect(headers['Content-Type']).toBe('image/webp');
		expect(headers['Cache-Control']).toBe('max-age=31536000, immutable');
		expect(headers['Content-Disposition']).toMatch(/^inline;/);
		expect(headers['Content-Disposition']).toContain('dummy.png.webp');
	});

	test('拡張子が一致していればファイル名を変えない', () => {
		const headers = createProxyResponseHeaders('dummy.jpeg', { ext: 'jpg', type: 'image/jpeg' });

		expect(headers['Content-Disposition']).toBe('inline; filename=dummy.jpeg');
	});

	test('拡張子のないファイル名で形式が不明なら .unknown を付ける', () => {
		const headers = createProxyResponseHeaders('dummy', { ext: null, type: 'application/octet-stream' });

		expect(headers['Content-Disposition']).toContain('dummy.unknown');
	});
});

describe(attachStreamCleanup, () => {
	test.each(['end', 'destroy'])('%s で一度だけ解放する', async action => {
		const stream = new PassThrough();
		const cleanup = vi.fn();
		attachStreamCleanup(stream, cleanup);
		const closed = once(stream, 'close');
		stream.resume();
		stream.write('frame');
		expect(cleanup).not.toHaveBeenCalled();
		if (action === 'end') stream.end();
		else stream.destroy();
		await closed;
		expect(cleanup).toHaveBeenCalledTimes(1);
	});

	test('バッファは即時に解放する', () => {
		const cleanup = vi.fn();
		attachStreamCleanup(Buffer.alloc(1), cleanup);
		expect(cleanup).toHaveBeenCalledTimes(1);
	});
});
