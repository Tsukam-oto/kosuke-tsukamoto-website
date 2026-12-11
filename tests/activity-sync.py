"""Regression checks for isolating source failures and excluding nonpublic data."""

import importlib.util
import json
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("activity_sync", root / ".github/scripts/activity-sync.py")
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)
NOW = datetime.fromisoformat("2026-12-11T00:00:00+00:00")


class ActivityTest(unittest.TestCase):
    def test_a_failed_source_keeps_its_value_date_and_last_success(self):
        original = json.loads((root / sync.DATA).read_text())

        def offline(_):
            raise sync.SourceError("HTTP 403: access denied or quota exceeded")

        updated, statuses = sync.summarize(original, {
            "youtube_history": offline,
            "youtube_views": offline,
            "tiktok_views": lambda _: {
                str(7710628494539181320 + index): original["views"]["tiktok"]["views"] + 1 if index == 0 else 0
                for index in range(5)
            },
            "formspree_comments": lambda _: original["voice"]["received"] - 1,
        }, {"youtube_views": {"lastSuccess": "2026-12-08T12:15:01+00:00"}}, NOW)
        self.assertEqual(updated["youtube"], original["youtube"])
        self.assertEqual(updated["views"]["youtube"], original["views"]["youtube"])
        self.assertEqual(updated["voice"], original["voice"])
        self.assertEqual(updated["views"]["tiktok"]["asOf"], "2026-12-11")
        self.assertEqual(statuses["youtube_views"]["lastSuccess"], "2026-12-08T12:15:01+00:00")
        self.assertIn("HTTP 403", statuses["youtube_views"]["reason"])
        self.assertIn("rollback", statuses["formspree_comments"]["reason"])

    def test_filter_private_unlisted_scheduled_and_premiere(self):
        def video(identifier, privacy="public", live="none", **extra):
            return {"id": identifier, "snippet": {
                "channelId": sync.CHANNEL, "title": "公開動画 #shorts",
                "publishedAt": "2026-12-10T12:00:00Z", "liveBroadcastContent": live,
            }, "status": {"privacyStatus": privacy, "uploadStatus": "processed", **extra}}

        videos = [
            video("YqVxMTh4jkU"), video("aaaaaaaaaaa", "private"),
            video("bbbbbbbbbbb", "unlisted"), video("ccccccccccc", live="upcoming"),
            video("ddddddddddd", publishAt="2026-12-18T12:00:00Z"),
        ]
        with patch.object(sync, "youtube_channel", return_value={
            "contentDetails": {"relatedPlaylists": {"uploads": "test"}}
        }), patch.object(sync, "uploaded_ids", return_value=[row["id"] for row in videos]), \
                patch.object(sync, "youtube", return_value={"items": videos}):
            self.assertEqual(sync.youtube_history(NOW), [
                {"id": "YqVxMTh4jkU", "title": "公開動画", "publishedAt": "2026-12-10T12:00:00+00:00"},
            ])

    def test_first_drop_is_held_and_other_sources_update(self):
        original = json.loads((root / sync.DATA).read_text())
        original["views"]["youtube"]["asOf"] = "2026-12-10"
        baseline = original["views"]["youtube"]["views"]
        with patch.object(sync.time, "sleep"), patch.object(sync, "youtube_video_evidence", return_value={"complete": False}):
            updated, status = sync.summarize(original, {
                "youtube_views": lambda _: baseline - 1,
                "youtube_history": lambda _: original["youtube"],
                "formspree_comments": lambda _: original["voice"]["received"] + 1,
            }, {}, NOW)
        self.assertEqual(updated["views"]["youtube"], original["views"]["youtube"])
        self.assertEqual(updated["voice"]["received"], original["voice"]["received"] + 1)
        self.assertEqual(status["youtube_views"]["result"], "held")
        self.assertEqual(status["youtube_views"]["channelReads"], [baseline - 1] * 3)

    def test_retries_accept_only_a_verified_recovery(self):
        original = json.loads((root / sync.DATA).read_text())
        baseline = original["views"]["youtube"]["views"]
        for reads, expected in [([baseline - 1, baseline + 2, baseline + 4], baseline + 2),
                                ([baseline - 1, baseline + 2, baseline - 2], baseline)]:
            with patch.object(sync.time, "sleep"), patch.object(sync, "youtube_views", side_effect=reads) as lookup:
                updated, _ = sync.summarize(original, {"youtube_views": lookup}, {}, NOW)
            self.assertEqual(updated["views"]["youtube"]["views"], expected)
            self.assertEqual(lookup.call_count, 3)

    def test_notification_waits_for_persistence_and_classifies_corroboration(self):
        original = json.loads((root / sync.DATA).read_text())
        baseline = original["views"]["youtube"]["views"]
        lookups = {"youtube_views": lambda _: baseline - 7, "youtube_history": lambda _: original["youtube"]}
        with patch.object(sync.time, "sleep"), patch.object(sync, "youtube_video_evidence",
                return_value={"complete": True, "sum": baseline - 7}):
            _, first = sync.summarize(original, lookups, {}, NOW)
            _, short = sync.summarize(original, lookups, first, NOW + timedelta(minutes=20))
            updated, long = sync.summarize(original, lookups, short, NOW + timedelta(hours=10))
        self.assertEqual(short["youtube_views"]["result"], "held")
        self.assertEqual(long["youtube_views"]["result"], "failed")
        self.assertEqual(long["youtube_views"]["assessment"], "corroborated_public_recount")
        self.assertEqual(updated["views"]["youtube"], original["views"]["youtube"])

    def test_new_public_upload_on_second_page_is_discovered(self):
        original = json.loads((root / sync.DATA).read_text())
        existing = original["youtube"][0]
        newest = "newPublic01"

        def api(resource, **params):
            if resource == "playlistItems":
                if not params.get("pageToken"):
                    return {"nextPageToken": "second", "items": [{"contentDetails": {"videoId": existing["id"]}}]}
                return {"items": [{"contentDetails": {"videoId": newest}}]}
            return {"items": [
                {"id": row["id"], "snippet": {"channelId": sync.CHANNEL, "title": row["title"],
                 "publishedAt": row["publishedAt"], "liveBroadcastContent": "none"},
                 "status": {"privacyStatus": "public", "uploadStatus": "processed"}}
                for row in [existing, {"id": newest, "title": "新しい公開動画",
                                      "publishedAt": "2026-12-10T23:45:00+00:00"}]
            ]}

        with patch.object(sync, "youtube_channel", return_value={
            "contentDetails": {"relatedPlaylists": {"uploads": "test"}}
        }), patch.object(sync, "youtube", side_effect=api):
            updated, _ = sync.summarize(original, {"youtube_history": sync.youtube_history}, {}, NOW)
        self.assertEqual(updated["youtube"][0]["id"], newest)
        self.assertEqual(len(updated["youtube"]), len(original["youtube"]) + 1)

    def test_tiktok_rejects_partial_or_conflicting_rows(self):
        video = "7710628494539181320"
        row = {
            "video_id": video, "video_views_count": 683,
            "video_create_datetime": "2026-11-21T15:00:00",
            "video_share_url": f"https://www.tiktok.com/@{sync.TIKTOK_HANDLE}/video/{video}",
        }
        self.assertEqual(sync.tiktok_rows({"data": [row, row], "total_rows": 2}, NOW), {video: 683})
        for payload in [
            {"data": [row], "total_rows": 2},
            {"data": [row], "has_more": True},
            {"data": [row, {**row, "video_views_count": 10}]},
            {"data": [{**row, "video_share_url": row["video_share_url"].replace("@tsukam", "@other")}]},
        ]:
            with self.assertRaises(sync.SourceError):
                sync.tiktok_rows(payload, NOW)


if __name__ == "__main__":
    unittest.main()
