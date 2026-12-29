# @misskey-dev/media-core

Misskey のメディア処理関連をまとめたライブラリです。Misskey 本体のバックエンドと、スタンドアロン版メディアプロキシ ([misskey-dev/media-proxy](https://github.com/misskey-dev/media-proxy)) の両方から利用できます。

このパッケージは Misskey 本体と同じバージョン番号でリリースされます。

メディアプロキシの仕様は [SPECIFICATION.md](./SPECIFICATION.md) を参照してください。

**ほかのプロダクトで使用されることは想定していません。サポートや要望への対応は、Misskey 本体およびスタンドアロン版メディアプロキシに関わるものに限られます。**

## Peer dependencies

`sharp`、`@misskey-dev/sharp-read-bmp` はピア依存関係です。利用側でインストールしてください。
`@misskey-dev/media-core/standalone` を使用する場合は `fastify` も、`@misskey-dev/media-core/video` を使用する場合は `fluent-ffmpeg` (と ffmpeg / ffprobe) も必要です。

```bash
npm install @misskey-dev/media-core sharp @misskey-dev/sharp-read-bmp
# スタンドアロン版メディアプロキシとして使う場合
npm install fastify
# 動画の処理を使う場合
npm install fluent-ffmpeg
```

## 提供するもの

### `@misskey-dev/media-core`

本体バックエンドとスタンドアロン版メディアプロキシの両方で使用するものです。

- ファイル: `detectType` (MIME タイプの判定)、`calcHash`、`detectImageSize`、`getFileSize` など
- 画像: `convertToWebp` / `convertToAvif` / `convertToPng` などの変換、`getBlurhash`
- ダウンロード: `downloadUrl` (サイズ制限・タイムアウト付き)
- メディアプロキシ: `getProxyTargetUrl` / `validateProxyUserAgent` / `convertProxyImage` / `createProxyResponseHeaders`
- 共通: `StatusError`、`FILE_TYPE_BROWSERSAFE`、`isMimeImage`、`correctFilename`、`contentDisposition` など

### `@misskey-dev/media-core/video`

動画の処理です。fluent-ffmpeg を必要としない利用側で読み込まれないよう、サブパスに分けています。

- `generateVideoThumbnail`: 動画のサムネイルを WebP で生成する
- `hasVideoTrack`: 映像トラックがあるかどうかを判定する (`detectType` の `hasVideoTrack` に渡す)

### `@misskey-dev/media-core/standalone`

スタンドアロン版メディアプロキシでのみ使用するものです。読み込むモジュール (と依存パッケージ) を限定するため、サブパスに分けています。

- `mediaProxyPlugin`: スタンドアロンのメディアプロキシとして動作する Fastify プラグイン
- `createHttpAgents`: ダウンロードに使用するエージェントを作成する

```js
import Fastify from 'fastify';
import { mediaProxyPlugin } from '@misskey-dev/media-core/standalone';

const fastify = Fastify();
fastify.register(mediaProxyPlugin, {
	userAgent: 'MisskeyMediaProxy',
	allowedPrivateNetworks: [],
	maxSize: 262144000,
	// proxy: 'http://127.0.0.1:3128',
});
```

## スタンドアロン版への導入と更新

[media-proxy 0.0.24](https://github.com/misskey-dev/media-proxy/blob/master/package.json) から移行する場合、Fastify 4、sharp 0.32、sharp-read-bmp 1 の組み合わせはこのパッケージのサポート範囲外です。初回は Fastify 5、sharp 0.35、sharp-read-bmp 2 に更新し、起動に使う CLI も Fastify のバージョンに合わせてください。

1. 従来のロックファイルと設定を保存します。検証時は本体のワークスペースで `pnpm --filter @misskey-dev/media-core build` を実行し、`packages/media-core` で `npm pack --ignore-scripts` を実行します。生成した tarball を別のプロジェクトにインストールします。
2. 既存の `server.js` がプラグインを default import している場合、プラグインのエントリーポイントを次のように置き換えられます。画像の形式判定、ダウンロード、変換、応答ヘッダー、フォールバックはパッケージが担当します。

   ```js
   export { mediaProxyPlugin as default } from '@misskey-dev/media-core/standalone';
   ```

3. `userAgent`、`maxSize`、`allowedPrivateNetworks`、CORS・CSP の設定を引き継ぎます。従来 `HTTP_PROXY` / `http_proxy` を参照していた場合は、起動側で値を確認し、明示的に `proxy` に渡してください。独自の `httpAgent` と `httpsAgent` は `getAgents: () => ({ http: httpAgent, https: httpsAgent })` にまとめます。接続先の検証については次節を参照してください。
4. 同じ画像を両方に渡し、ステータス、Content-Type、Cache-Control、画像の寸法とフレーム数を確認します。CORS は各配信先の設定と照合します。本体でのファイル解決、Range 応答、外部への転送は本体側で確認します。
5. 以降、変換仕様は `convertProxyImage` と共通テストで変更します。本体はワークスペースの実装を使用します。スタンドアロン版ではパッケージ公開後に依存バージョンとロックファイルを更新し、配信テストを実行してからデプロイします。

## 保存済み URL と切り戻し

- 既存ノートの添付はドライブのファイルから URL を取得します。アバターとバナーはファイル ID に加えて保存済みの URL を使用します。URL の形式を維持しているため、今回の更新で DB の書き換えは不要です。
- 配信先を切り替える前に、従来のアバター、バナー、添付画像、絵文字の URL を控えます。切り替え後もそれらを直接取得し、静止画表示とアバターの切り抜きも確認してください。
- 切り戻す場合は直前のパッケージと設定を復元します。外部宛ての 301 がキャッシュされていたり、外部ドメインの絶対 URL が保存されていたりすると、本体の設定を戻してもそのドメインへのアクセスが続きます。旧配信先は保存済み URL の参照がなくなり、キャッシュの有効期間が過ぎ、サポート対象のクライアントが旧 URL を使わなくなるまで維持してください。

## 接続先の検証について

`mediaProxyPlugin` に `getAgents` または `proxy` を指定した場合、接続先 IP アドレスの検証はエージェント (プロキシ) 側の責務となります。
どちらも省略した場合は既定のエージェントを使用し、レスポンス受信時に接続先が `allowedPrivateNetworks` に含まれないプライベートアドレスであればダウンロードを中断します (リクエスト送信後の判定であることに注意してください)。

## ディレクトリ構成

`src/` 内のモジュールは相対パスではなく `@/` (`src/` を指すエイリアス) で参照します。ビルド時は `tsc-alias` で相対パスに書き換えます。

ディレクトリ間の依存の向きは ESLint (`no-restricted-imports`) で固定しています。

| ディレクトリ | 内容 | 依存してよいもの |
| --- | --- | --- |
| `common/` | エラー型、MIME タイプ、ファイル名、一時ファイルなどの共通処理 | なし |
| `file/` | ファイルの形式判定、ハッシュ、画像サイズ | `common/` |
| `image/` | 画像の変換、blurhash | `common/` |
| `download/` | ファイルのダウンロード | `common/` |
| `proxy/` | メディアプロキシの仕様に基づく処理 | `common/` / `file/` / `image/` / `download/` |
| `video/` | 動画の処理 (`./video` から公開) | `common/` / `image/` |
| `standalone/` | スタンドアロン版メディアプロキシ (`./standalone` から公開) | `video/` 以外すべて |

## License

AGPL-3.0-only
