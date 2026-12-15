# Udemy Dual Subtitles

> Keep the English captions and read Korean translations alongside them on Udemy.

Udemy の英語字幕と韓国語訳を同時に読む Chrome 拡張機能です。韓国語で内容を追いながら、元の英語表現も確認できます。

## 実装のポイント

同じ字幕の訳を再利用し、遅れて届いた訳文で表示中の字幕を上書きしないようにしています。翻訳は Chrome の内蔵モデルを使うため、別途 API キーは不要です。

## インストール

デスクトップ版 Chrome 138 以降のうち、[Translator API](https://developer.chrome.com/docs/ai/translator-api) が使える環境が必要です。初回は翻訳モデルの取得にインターネット接続が必要な場合があります。

1. **Code → Download ZIP** で取得・展開します。
2. `chrome://extensions` でデベロッパー モードを有効にします。
3. パッケージ化されていない拡張機能の読み込みから、`manifest.json` のあるフォルダーを選び、Udemy タブを再読み込みします。

字幕（CC）を英語に設定し、プレーヤーの **「이중 자막 시작」** を押すと英語字幕の下に韓国語訳を表示します。

英語 CC がない動画での字幕生成には対応していません。動画要素だけを全画面表示するモードでは通常の字幕が表示されます。他の字幕拡張とは同時に使わないでください。

## 関連ツール

- [Quiz Translator (JA)](https://github.com/songyu0608/udemy-quiz-translator-ja)：クイズを日本語で表示
- [Live Japanese Captions](https://github.com/songyu0608/udemy-live-jp-captions)：英語字幕を日本語に切り替え
