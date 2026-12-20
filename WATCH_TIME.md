# 視聴時間の運用

同じ公式データに含まれる時間を秒で保存する。YouTube Analyticsの指標はestimatedMinutesWatched。日単位のチャンネル全体を読み、動画種別・形式を別集計して足し戻すことはしない。最終日付は取得した行で確認できた日。表示は媒体ごとに行う。年表示は365日で換算する。

## YouTube

Google CloudでYouTube Analytics APIを有効にし、対象チャンネルの管理アカウントでYouTube Analyticsの非収益レポートとチャンネル読取のスコープを許可する。既存Data APIキーは公開情報用。GitHub Actions SecretsのYT_ANALYTICS_CLIENT_ID、YT_ANALYTICS_CLIENT_SECRET、YT_ANALYTICS_REFRESH_TOKENに設定すると、既存同期で取得を開始する。トークン・元レポートはリポジトリや公開JSONへ置かない。設定なしの場合は既存同期だけが動く。失敗時に前回の公開値は残る。

## TikTok

Studioの動画別総再生時間をソースとする。動画IDごとに、同一の基準日に確認した累計秒数を揃える。Studioから取り出した表を video_id,total_play_seconds のCSVに整形し、対象期間と動画の網羅性を確認して、以下で公開候補の集計値を出す。同じID・同じ値は1件として数え、IDが同じで時間が異なる場合に停止する。

```sh
python3 .github/scripts/activity-watch-import.py reviewed.csv --from YYYY-MM-DD --through YYYY-MM-DD --complete-snapshot
```

出力だけを assets/site-activity.json の watchTime.tiktok に入れ、更新前後の比較を行う。CSVや個別の非公開データはコミットしない。エクスポートに総再生時間が含まれない場合はStudio画面の確認済み値を使用する。再生回数と動画尺から時間を換算しない。ストリーミングの再生数は別の指標として扱う。

初回はYouTube Studio詳細モードの全期間（2026-11-15〜2026-12-19）で31.3時間を確認。Studioの丸め表示から秒へ変換したため約を付ける。APIの取得に成功すれば自動取得値へ切り替わる。
