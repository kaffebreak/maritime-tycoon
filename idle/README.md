# ちいさな海運王（試作）

スマホ向けの海運クリッカー／放置ゲーム。メインの Maritime Tycoon とは別のゲームです。

- 公開先: https://kaffebreak.github.io/maritime-tycoon/idle/
- 開発: `npm install` → `npm run dev`
- バランス確認: `npm run sim`（自動で買い進めるボットの3時間分の推移）

ゲームの計算は `src/game.ts`（React に依存しない）、船や強化のデータは `src/data.ts`。
広告はまだダミー表示です。アプリ化するときに AdMob などの報酬型広告に差し替えます。
