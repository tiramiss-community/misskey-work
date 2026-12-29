/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type MediaProxyMode = 'image' | 'avatar' | 'static' | 'preview';
type MediaRedirectMode = 'thumbnail' | 'svg' | 'emoji' | 'emoji-static' | 'badge';

/** API や DB の既存 URL と同じパス・クエリ順・エンコードを維持する。 */
export function mediaProxyUrl(base: string, source: string, mode: MediaProxyMode = 'image'): string {
	const flag = mode === 'image' ? '' : `&${mode}=1`;
	return `${base}/${mode}.webp?url=${encodeURIComponent(source)}${flag}`;
}

/** リダイレクト先は従来どおり URLSearchParams でエンコードする。 */
export function mediaProxyRedirect(base: string, source: string, mode: MediaRedirectMode): string {
	const params = new URLSearchParams({ url: source });
	switch (mode) {
		case 'thumbnail':
			params.set('static', '1');
			return `${base}/static.webp?${params}`;
		case 'svg':
			return `${base}/svg.webp?${params}`;
		case 'badge':
			params.set('badge', '1');
			return `${base}/emoji.png?${params}`;
		case 'emoji':
		case 'emoji-static':
			params.set('emoji', '1');
			if (mode === 'emoji-static') params.set('static', '1');
			return `${base}/emoji.webp?${params}`;
	}
}
