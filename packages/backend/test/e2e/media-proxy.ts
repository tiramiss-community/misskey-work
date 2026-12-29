/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { api, post, relativeFetch, signup, uploadFixture } from '../utils.js';

test('プロフィールに設定した画像と既存ノートの添付を従来の URL で取得できる', async () => {
	const user = await signup({ username: 'media' });
	const file = await uploadFixture(user, '192.png');
	const note = await post(user, { fileIds: [file.id] });
	const updated = await api('i/update', { avatarId: file.id, bannerId: file.id }, user);
	expect(updated.status).toBe(200);

	const avatar = `/proxy/avatar.webp?url=${encodeURIComponent(file.url)}&avatar=1`;
	const saved = new URL(avatar, file.url).href;
	const profile = await api('i', {}, user);
	expect(profile.body.avatarUrl).toBe(saved);
	expect(profile.body.bannerUrl).toBe(file.url);
	const existing = await api('notes/show', { noteId: note.id }, user);
	expect(existing.body.files?.[0]?.url).toBe(file.url);
	expect(existing.body.user.avatarUrl).toBe(saved);

	for (const url of [saved, file.url]) {
		const { pathname, search } = new URL(url);
		const res = await relativeFetch(pathname.slice(1) + search);
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toMatch(/^image\//);
		expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
	}
});
