# 公式サイト横断点検 2026-11-30
対象: sitemap.xml、トップ、作品一覧、器楽・合唱作品集、青色の詩、校歌、教育と創作、詩集、プロフィール、配信一覧・EP、VOICE BOX、SPECIAL THANKS、および関連2曲。ソース確認。全URLの実機・再生検査ではない。
## P0 情報設計
- トップに創作プロジェクト紹介が消失、作品一覧に独立した入口なし、専用ページタイトルが一般的、EPに原曲の実践へのリンクなし。今回の修正対象。
- 青色の詩は通常の室内楽作品。作品一覧と器楽集からリンク、sitemap掲載。現行トップの特別枠なし。検索順位の原因はSearch Console未確認につき断定しない。
## P1 表示の統一
- 作品一覧: 右向き矢印・外部矢印が本文に30個、器楽集12、合唱集10、EP18。実際の用途を判別して段階削減する。
- 旧CSSの上限（実効値は別途確認）: 作品一覧86px、器楽集88px、合唱集70px、校歌86px、VOICE BOX86px、青色の詩73px、EP66px。共通サイズへページ単位で移行。
- 配信一覧・EPは typography-refinement.css 未読込。既存の縦読み・シェア・音源検査を保持しつつ移行。
- site-navigation.js が内部VOICE BOXへのリンクに外部向き記号を付ける。共通部品の矢印契約と不一致。
## P1 内容・検索
- ホームのSNS用OG/TwitterメタはEP発表専用のまま。恒常的な公式サイト紹介と期間限定キャンペーンを切り分ける。既存SNS告知の仕様があるため今回は維持。
- 創作合唱の作詞クレジットは教育ページの「卒業生一同」とEPページの「年度3学年一同・束元康介」で異なる。原曲と配信版の区別を確認するまで変更しない。
- 配信開始日は現行ページに「後日発表」の記載。確定日と照合して更新する。年未確認作品の年は推測で補完しない。
## P2 仕上げ
- 全sitemapページ・VOICES等の追加URLのリンク/メタ/音源/サイズ/アクセシビリティ実測とスクリーンショット比較は未完了。
- 検索順位、表示回数、クリック率、インデックスの実態はSearch Consoleで別途確認。検索エンジンによるサイトリンク選択は指定できない。

- 2026-11-30追記：narasu審査完了通知と本人提供LinkMAPに基づき、配信予定日12/18と共通リンクを反映。実際のストア公開確認は別途必要。

## 2026-12-01 表示統一 v1.4
主要10ページ・個別作品13ページ・追加12ページの明朝見出し、文字サイズ、装飾矢印を統一。静的HTMLの矢印付きリンク/ボタンは 169 → 0。href・音源・画像・iframeタグを変更前後で比較し保持を確認。トップ、EP特設、創作プロジェクトの固有設計は維持。前回のテスト失敗原因である旧表記「全6曲予定」の期待値を現行「全6曲」へ修正。代表ページのブラウザ検査を追加。実ブラウザ検査の完了・公開反映・フォームや音源の動作は未確認。
追加分:
- works/ongaku-no-fuukei/natsu-wo-suikonde/index.html: 4 → 0
- works/ongaku-no-fuukei/haru-ni-afurete/index.html: 4 → 0
- works/ongaku-no-fuukei/korekara/index.html: 2 → 0
- works/ongaku-no-fuukei/tadanaka/index.html: 4 → 0
- works/ongaku-no-fuukei/harewataru-sora/index.html: 4 → 0
- works/ongaku-no-fuukei/anata-to/index.html: 2 → 0
- works/ongaku-no-fuukei/asa-ni-nattara/index.html: 4 → 0
- works/ongaku-no-fuukei/deai/index.html: 5 → 0
- works/ongaku-no-fuukei/negai/index.html: 4 → 0
- contact/index.html: 1 → 0
- special-thanks/ucnuc/index.html: 0 → 0
- special-thanks/eastgate/index.html: 2 → 0
未取得・要確認：voices/index.html changed link/media
2026-12-02：VOICESの4装飾矢印を除去し、共通書体を適用。既存リンク・メディアの一致を確認。旧PR #114はmainの変更と競合し未マージだったため、最新mainへ再適用。