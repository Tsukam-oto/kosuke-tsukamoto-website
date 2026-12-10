"""Regression checks for isolating source failures and excluding nonpublic data."""

import importlib.util
import json
import unittest
from datetime import datetime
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
