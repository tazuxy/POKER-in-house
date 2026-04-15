# 🃏 Poker Night - スコア管理アプリ

友達同士でテキサスホールデムをプレイする際のスコア管理アプリ。
リアルタイム同期により、各自のスマホから操作可能。

## 機能
- ルーム制（コードで参加）
- チップ量のリアルタイム同期
- BUST時のスコア自動計算 & チップリセット
- 累積スコアによるランキング
- ゲーム履歴の保存・閲覧
- 2〜9人対応
- SB/BB/Ante/初期チップの設定変更

---

## セットアップ手順

### 1. Firebase プロジェクトの作成（無料）

1. [Firebase Console](https://console.firebase.google.com/) にアクセス
2. 「プロジェクトを追加」をクリック
3. プロジェクト名を入力（例: `poker-night`）
4. Google Analytics は OFF でOK → 「プロジェクトを作成」

### 2. Realtime Database の有効化

1. Firebase Console の左メニュー → 「構築」→「Realtime Database」
2. 「データベースを作成」をクリック
3. リージョンは **Singapore (asia-southeast1)** を選択
4. セキュリティルールは「テストモードで開始」を選択
5. 作成されたら、データベースのURLをメモ（`https://xxxxx-default-rtdb.asia-southeast1.firebasedatabase.app`）

### 3. ウェブアプリの登録

1. Firebase Console → プロジェクト概要 → 歯車アイコン → 「プロジェクトの設定」
2. 「マイアプリ」→ ウェブアイコン `</>` をクリック
3. アプリ名を入力（例: `poker-night-web`）
4. 「アプリを登録」
5. 表示される `firebaseConfig` の値をメモ

### 4. セキュリティルールの設定

Realtime Database → ルール タブで以下を設定：

```json
{
  "rules": {
    "rooms": {
      "$roomId": {
        ".read": true,
        ".write": true
      }
    },
    "history": {
      "$roomId": {
        ".read": true,
        ".write": true
      }
    }
  }
}
```

※ 友達間での使用を想定したシンプルなルールです。

### 5. ローカルでの動作確認

```bash
# リポジトリをクローンまたは展開
cd poker-app

# .env.local を作成
cp .env.local.example .env.local

# .env.local を編集して Firebase の値を入力
# エディタで開いて各値を埋めてください

# 依存関係のインストール
npm install

# 開発サーバー起動
npm run dev
```

ブラウザで http://localhost:3000 を開いて動作確認。

### 6. Vercel にデプロイ

#### 方法A: GitHub 経由（推奨）

1. このプロジェクトを GitHub にプッシュ
2. [Vercel](https://vercel.com) にログイン
3. 「New Project」→ GitHub リポジトリを選択
4. 「Environment Variables」で `.env.local` の内容を全て追加
5. 「Deploy」

#### 方法B: Vercel CLI

```bash
npm i -g vercel
vercel login
vercel
# プロンプトに従って設定
# 環境変数は vercel env add で追加
```

### 7. 環境変数の設定（Vercel）

Vercel のプロジェクト設定 → Environment Variables で以下を追加：

| Key | Value |
|-----|-------|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | FirebaseのAPIキー |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `your-project.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_DATABASE_URL` | `https://your-project-default-rtdb.xxx.firebasedatabase.app` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | プロジェクトID |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | `your-project.appspot.com` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | 送信者ID |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | アプリID |

---

## 使い方

1. ホスト役が「ルームを作成」
2. 表示された6桁のコードを友達にシェア
3. 友達は名前を入力してコードで参加
4. ホストが設定を確認して「DEAL」で開始
5. チップ数をタップして編集、±BBで微調整
6. 誰かが飛んだら「BUST」→ スコア記録 & 全員リセット
7. 「END GAME」で結果保存

---

## 技術スタック
- Next.js 14
- Firebase Realtime Database
- Vercel (ホスティング)
