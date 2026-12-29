/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { contentDisposition } from '@/common/content-disposition.js';
import { correctFilename } from '@/common/correct-filename.js';
import type { IImageStreamable } from '@/image/image.js';

/**
 * プロキシの正常レスポンスに付与するヘッダーを作成する
 *
 * @param filename 元ファイルのファイル名 (拡張子は変換後の形式に合わせて補正される)
 * @param image レスポンスとして返す画像
 */
export function createProxyResponseHeaders(filename: string, image: Pick<IImageStreamable, 'ext' | 'type'>): Record<string, string> {
	return {
		'Content-Type': image.type,
		'Cache-Control': 'max-age=31536000, immutable',
		'Content-Disposition': contentDisposition('inline', correctFilename(filename, image.ext)),
	};
}

/** バッファは即時、ストリームは読み取り完了または中断時に一度だけ解放する。 */
export function attachStreamCleanup(data: IImageStreamable['data'], cleanup: () => void): void {
	if (Buffer.isBuffer(data)) {
		cleanup();
		return;
	}

	const release = () => {
		data.off('end', release);
		data.off('close', release);
		cleanup();
	};
	data.once('end', release);
	data.once('close', release);
}
