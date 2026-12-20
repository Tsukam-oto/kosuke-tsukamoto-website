"""Import a reviewed complete TikTok Studio snapshot in video_id,total_play_seconds CSV form."""
import argparse
import csv
import json
import re
from datetime import date, datetime, timezone
from pathlib import Path


def iso_date(value):
    result = date.fromisoformat(value).isoformat()
    if value != result:
        raise ValueError("Use YYYY-MM-DD")
    return result


def import_snapshot(path, start, through):
    start, through = iso_date(start), iso_date(through)
    if not start <= through <= datetime.now(timezone.utc).date().isoformat():
        raise ValueError("Invalid snapshot period")
    videos = {}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream)
        if rows.fieldnames != ["video_id", "total_play_seconds"]:
            raise ValueError("Required columns: video_id,total_play_seconds")
        for row in rows:
            video, seconds = row["video_id"], row["total_play_seconds"]
            if not re.fullmatch(r"[0-9]{10,25}", video) or not re.fullmatch(r"[0-9]{1,16}", seconds):
                raise ValueError("Expected an official video ID and whole seconds")
            value = int(seconds)
            if video in videos and videos[video] != value:
                raise ValueError("Conflicting rows for one video ID")
            videos[video] = value
    total = sum(videos.values())
    if not videos or total > 2**53 - 1:
        raise ValueError("Empty or invalid snapshot")
    return {"seconds": total, "from": start, "through": through,
            "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "method": "tiktok-studio-export"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--from", dest="start", required=True)
    parser.add_argument("--through", required=True)
    parser.add_argument("--complete-snapshot", action="store_true", required=True)
    args = parser.parse_args()
    print(json.dumps(import_snapshot(args.snapshot, args.start, args.through), indent=2))


if __name__ == "__main__":
    main()
