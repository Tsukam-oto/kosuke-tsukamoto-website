"""Regression checks for isolating source failures and excluding nonpublic data."""

import importlib.util
import copy
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("activity_sync", root / ".github/scripts/activity-sync.py")
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)
NOW = datetime.fromisoformat("2026-12-11T00:00:00+00:00")
FIXTURE = {
    "schema": 1,
    "youtube": [
        {"id": "fixture0001", "title": "既存動画", "publishedAt": "2026-12-09T09:00:00+00:00"},
    ],
    "voice": {"received": 13, "asOf": "2026-12-10", "basis": "verified-mail-notifications"},
    "views": {
        "youtube": {"views": 1543, "asOf": "2026-12-10"},
        "tiktok": {"views": 3406, "asOf": "2026-12-10"},
    },
}


class ActivityTest(unittest.TestCase):
    def test_reach_sources_independent_and_safe(self):
        original = copy.deepcopy(FIXTURE)
        original["reach"] = {"youtube": {"count": 65, "asOf": "2026-12-10"},
                             "tiktok": {"count": 63, "asOf": "2026-12-10"}}
        def offline(_):
            raise sync.SourceError("offline")
        updated, status = sync.summarize(original, {"youtube_subscribers": lambda _: 64,
            "tiktok_followers": offline}, {}, NOW)
        self.assertEqual(updated["reach"]["youtube"], {"count": 64, "asOf": "2026-12-11"})
        self.assertEqual(updated["reach"]["tiktok"], original["reach"]["tiktok"])
        self.assertEqual(status["tiktok_followers"]["result"], "failed")
        self.assertEqual(updated["views"], original["views"])

    def test_youtube_subscribers_rejects_hidden_count(self):
        with patch.object(sync, "youtube_channel", return_value={"statistics": {
            "subscriberCount": "65", "hiddenSubscriberCount": False}}):
            self.assertEqual(sync.youtube_subscribers(NOW), 65)
        with patch.object(sync, "youtube_channel", return_value={"statistics": {
            "subscriberCount": "65", "hiddenSubscriberCount": True}}):
            with self.assertRaises(sync.SourceError):
                sync.youtube_subscribers(NOW)

    def test_tiktok_followers_rejects_ambiguous_or_mismatched_account(self):
        with patch.object(sync, "setting", return_value="expected"), patch.object(sync, "get_json",
            return_value={"data": [{"account_id": "expected", "total_followers_count": 63}]}):
            self.assertEqual(sync.tiktok_followers(NOW), 63)
        with patch.object(sync, "setting", return_value="expected"), patch.object(sync, "get_json",
            return_value={"data": [{"account_id": "other", "total_followers_count": 63}]}):
            with self.assertRaises(sync.SourceError):
                sync.tiktok_followers(NOW)

    def test_a_failed_source_keeps_its_value_date_and_last_success(self):
        original = copy.deepcopy(FIXTURE)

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
        original = copy.deepcopy(FIXTURE)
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
        original = copy.deepcopy(FIXTURE)
        baseline = original["views"]["youtube"]["views"]
        for reads, expected in [([baseline - 1, baseline + 2, baseline + 4], baseline + 2),
                                ([baseline - 1, baseline + 2, baseline - 2], baseline)]:
            with patch.object(sync.time, "sleep"), patch.object(sync, "youtube_views", side_effect=reads) as lookup:
                updated, _ = sync.summarize(original, {"youtube_views": lookup}, {}, NOW)
            self.assertEqual(updated["views"]["youtube"]["views"], expected)
            self.assertEqual(lookup.call_count, 3)

    def test_notification_waits_for_persistence_and_classifies_corroboration(self):
        original = copy.deepcopy(FIXTURE)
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

    def test_new_public_uploads_across_pages_are_discovered(self):
        for additions in (1, 3, 51, 103):
            with self.subTest(additions=additions):
                original = copy.deepcopy(FIXTURE)
                existing = original["youtube"][0]
                new_rows = [
                    {"id": f"new{i:08d}", "title": f"公開動画{i}",
                     "publishedAt": (NOW - timedelta(minutes=i + 1)).isoformat()}
                    for i in range(additions)
                ]
                # Reverse the response and repeat an ID at a page boundary.
                response_rows = [existing, *reversed(new_rows), new_rows[0]]
                pages = [response_rows[i:i + 50] for i in range(0, len(response_rows), 50)]
                by_id = {row["id"]: row for row in response_rows}

                def api(resource, **params):
                    if resource == "playlistItems":
                        page_index = int(params.get("pageToken", "0"))
                        result = {"items": [{"contentDetails": {"videoId": row["id"]}}
                                            for row in pages[page_index]]}
                        if page_index + 1 < len(pages):
                            result["nextPageToken"] = str(page_index + 1)
                        return result
                    self.assertEqual(resource, "videos")
                    return {"items": [
                        {"id": vid, "snippet": {
                            "channelId": sync.CHANNEL, "title": by_id[vid]["title"],
                            "publishedAt": by_id[vid]["publishedAt"], "liveBroadcastContent": "none"},
                         "status": {"privacyStatus": "public", "uploadStatus": "processed"}}
                        for vid in reversed(params["id"].split(","))
                    ]}

                with patch.object(sync, "youtube_channel", return_value={
                    "contentDetails": {"relatedPlaylists": {"uploads": "fixture-uploads"}}
                }), patch.object(sync, "youtube", side_effect=api):
                    updated, status = sync.summarize(original, {"youtube_history": sync.youtube_history}, {}, NOW)
                expected = sorted([existing, *new_rows], key=lambda row: sync.timestamp(row["publishedAt"]), reverse=True)
                self.assertEqual(updated["youtube"], expected)
                self.assertEqual(len(updated["youtube"]), len(by_id))
                self.assertEqual(status["youtube_history"]["result"], "ok")
                self.assertEqual(original, FIXTURE)

    def test_repeated_history_updates_preserve_dates_and_remove_duplicates(self):
        original = copy.deepcopy(FIXTURE)
        old = original["youtube"][0]
        new = {"id": "fixture0002", "title": "新規動画", "publishedAt": "2026-12-10T23:00:00+00:00"}
        changed = {**old, "title": "変更した題名", "publishedAt": "2026-12-10T00:00:00Z"}
        first, _ = sync.summarize(original, {"youtube_history": lambda _: [new, changed, new]}, {}, NOW)
        second, _ = sync.summarize(first, {"youtube_history": lambda _: [changed, new, changed]}, {}, NOW)
        self.assertEqual(first["youtube"], second["youtube"])
        self.assertEqual([row["id"] for row in first["youtube"]], [new["id"], old["id"]])
        self.assertEqual(first["youtube"][1]["publishedAt"], old["publishedAt"])
        self.assertEqual(first["youtube"][1]["title"], changed["title"])

    def test_publication_time_filter_excludes_future_and_rejects_invalid_dates(self):
        def response(when):
            return {"items": [{
                "id": "fixture0002", "snippet": {"channelId": sync.CHANNEL, "title": "日時検証",
                    "publishedAt": when, "liveBroadcastContent": "none"},
                "status": {"privacyStatus": "public", "uploadStatus": "processed"},
            }]}
        for when, expected in [
            ((NOW - timedelta(seconds=1)).isoformat(), "ok"),
            (NOW.isoformat(), "ok"),
            ((NOW + timedelta(seconds=1)).isoformat(), "failed"),
            ("2026-02-30T00:00:00+00:00", "failed"),
            ("2026-12-10T12:00:00", "failed"),
            ("invalid", "failed"),
        ]:
            with self.subTest(when=when), patch.object(sync, "youtube_channel", return_value={
                "contentDetails": {"relatedPlaylists": {"uploads": "fixture-uploads"}}
            }), patch.object(sync, "uploaded_ids", return_value=["fixture0002"]), \
                    patch.object(sync, "youtube", return_value=response(when)):
                original = copy.deepcopy(FIXTURE)
                updated, status = sync.summarize(original, {"youtube_history": sync.youtube_history}, {}, NOW)
                self.assertEqual(status["youtube_history"]["result"], expected)
                if expected == "failed":
                    self.assertEqual(updated["youtube"], original["youtube"])
                else:
                    self.assertIn("fixture0002", [row["id"] for row in updated["youtube"]])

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
