"""Collect verified public activity, keeping source failures independent."""

import argparse
import copy
import hashlib
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

CHANNEL = "UC3mLzMQottVyAoX3goOAouA"
TIKTOK_HANDLE = "tsukam.oto.kos"
TIKTOK_FROM = "2026-01-01"
MAX_ROWS = 5000
MAX_COUNT = 2**53 - 1
MAX_BYTES = 4_000_000
UTC = timezone.utc
JST = timezone(timedelta(hours=9))
DATA = Path("assets/site-activity.json")
FIELDS = "video_id,video_views_count,video_create_datetime,video_share_url"


class SourceError(Exception):
    """A diagnostic safe to print without a raw API response or URL."""


def need(condition, message):
    if not condition:
        raise SourceError(message)


def setting(name):
    value = os.environ.get(name)
    need(value, "missing configuration: " + name)
    return value


def get_json(endpoint, params=None, body=None, revalidate=False, bearer=None, form=None):
    url = endpoint + ("?" + urlencode(params) if params else "")
    headers = {"Accept": "application/json", "User-Agent": "kosuke-site-activity-sync/1"}
    if revalidate:
        headers["Cache-Control"] = "no-cache"
    if body is not None:
        headers["Content-Type"] = "application/json"
    data = json.dumps(body).encode() if body is not None else None
    if form is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        data = urlencode(form).encode()
    if bearer:
        headers["Authorization"] = "Bearer " + bearer
    request = Request(url, data=data, headers=headers)
    try:
        with urlopen(request, timeout=25) as response:
            raw = response.read(MAX_BYTES + 1)
    except HTTPError as error:
        descriptions = {400: "invalid request or API key", 401: "authentication failed",
                        403: "access denied or quota exceeded", 429: "rate limit"}
        raise SourceError(f"HTTP {error.code}: {descriptions.get(error.code, 'provider error')}") from None
    except (TimeoutError, URLError, OSError):
        raise SourceError("network or API response timeout") from None
    need(len(raw) <= MAX_BYTES, "response exceeded the size limit")
    try:
        payload = json.loads(raw)
    except (ValueError, UnicodeError):
        raise SourceError("provider returned a non-JSON response") from None
    need(isinstance(payload, dict), "unexpected API response shape")
    return payload


def count(value):
    if isinstance(value, str) and re.fullmatch(r"[0-9]{1,16}", value):
        value = int(value)
    if type(value) is float and value.is_integer():
        value = int(value)
    need(type(value) is int and 0 <= value <= MAX_COUNT, "invalid or unsafe integer")
    return value


def timestamp(value, default_zone=None):
    if isinstance(value, str) and "T" in value:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is not None or default_zone is not None:
            return parsed.replace(tzinfo=parsed.tzinfo or default_zone).astimezone(UTC)
    raise SourceError("missing publication time or timezone")


def youtube(resource, **params):
    result = get_json("https://www.googleapis.com/youtube/v3/" + resource, {
        **params, "key": setting("YOUTUBE_DATA_API_KEY")
    }, revalidate=True)
    need(isinstance(result.get("items"), list), "YouTube response has no items array")
    return result


def youtube_channel(part, fields):
    items = youtube("channels", part=part, fields=fields, id=CHANNEL)["items"]
    need(len(items) == 1 and items[0].get("id") == CHANNEL, "YouTube channel mismatch")
    return items[0]


def youtube_views(_now):
    channel = youtube_channel("statistics", "items(id,statistics(viewCount))")
    return count(channel["statistics"]["viewCount"])


def youtube_subscribers(_now):
    channel = youtube_channel("statistics", "items(id,statistics(subscriberCount,hiddenSubscriberCount))")
    stats = channel["statistics"]
    need(stats.get("hiddenSubscriberCount") is False, "YouTube subscriber count is hidden or unavailable")
    return count(stats["subscriberCount"])


def tiktok_followers(now):
    account = setting("WINDSOR_TIKTOK_ACCOUNT")
    day = now.astimezone(JST).date().isoformat()
    payload = get_json("https://connectors.windsor.ai/tiktok_organic", {
        "api_key": setting("WINDSOR_API_KEY"), "select_accounts": account,
        "fields": "account_id,total_followers_count", "date_from": day, "date_to": day,
        "_max_rows": 10,
    })
    need(not payload.get("error") and payload.get("status") in (None, "done", "success"),
         "Windsor follower query unavailable")
    rows = payload.get("data")
    need(isinstance(rows, list) and len(rows) == 1 and
         (payload.get("total_rows") is None or count(payload["total_rows"]) == 1) and
         not any(payload.get(k) for k in ("next_page", "next_page_token", "next_cursor", "has_more", "truncated")),
         "TikTok follower total is missing or ambiguous")
    need(str(rows[0]["account_id"]) == account, "TikTok follower account mismatch")
    return count(rows[0]["total_followers_count"])


def youtube_video_evidence(history, known_ids):
    ids = {row["id"] for row in history}
    channel = youtube_channel("statistics", "items(id,statistics(videoCount))")
    reported = count(channel["statistics"]["videoCount"])
    if not known_ids <= ids or len(ids) != reported:
        return {"publicVideos": len(ids), "channelPublicVideos": reported, "complete": False}
    totals = {}
    ordered = sorted(ids)
    for offset in range(0, len(ordered), 50):
        batch = ordered[offset:offset + 50]
        response = youtube("videos", part="snippet,status,statistics", id=",".join(batch),
                           fields="items(id,snippet(channelId),status(privacyStatus),statistics(viewCount))")
        for item in response["items"]:
            video = item["id"]
            need(video in batch and video not in totals and item["snippet"]["channelId"] == CHANNEL
                 and item["status"]["privacyStatus"] == "public", "YouTube public video inventory changed")
            totals[video] = count(item["statistics"]["viewCount"])
    if set(totals) != ids:
        return {"publicVideos": len(totals), "channelPublicVideos": reported, "complete": False}
    return {"publicVideos": len(ids), "channelPublicVideos": reported, "complete": True,
            "sum": count(sum(totals.values())), "viewsByVideo": totals}


def reconcile_youtube_views(value, lookup, history, previous, prior, now):
    published = previous["views"]["youtube"]["views"]
    reads = [value]
    evidence = {}
    for delay in (4, 8):
        time.sleep(delay)
        try:
            reads.append(count(lookup(now)))
        except (SourceError, KeyError, IndexError, TypeError, ValueError) as error:
            evidence["retryIssue"] = str(error) if isinstance(error, SourceError) else "unexpected response field or format"
    if len(reads) == 3 and all(new >= published for new in reads[1:]):
        return min(reads[1:]), {"channelReads": reads, "assessment": "recovered_after_retry"}

    # This comparison is evidence of a public tally revision only. Channel and
    # per-video totals need not share the same coverage or update timing.
    try:
        if history is not None:
            evidence.update(youtube_video_evidence(history.result(), {row["id"] for row in previous["youtube"]}))
    except (SourceError, KeyError, IndexError, TypeError, ValueError) as error:
        evidence["inventoryIssue"] = str(error) if isinstance(error, SourceError) else "unexpected response field or format"

    previous_episode = prior.get("lowerEpisode", {})
    when = now.isoformat(timespec="seconds")
    same_baseline = previous_episode.get("published") == published
    first = previous_episode.get("firstSeen") if same_baseline else None
    first = first or when
    persisted = now - timestamp(first) >= timedelta(hours=8)
    unanimous = len(reads) == 3 and len(set(reads)) == 1
    corroborated = unanimous and evidence.get("complete") and evidence.get("sum") == reads[0]
    corroborated_since = None
    if corroborated:
        steady = same_baseline and previous_episode.get("corroboratedTotal") == reads[0]
        corroborated_since = previous_episode.get("corroboratedSince") if steady else None
        corroborated_since = corroborated_since or when
    if corroborated_since and now - timestamp(corroborated_since) >= timedelta(hours=8):
        assessment = "corroborated_public_recount"
    elif persisted:
        assessment = "persistent_unexplained_lower_count"
    elif unanimous:
        assessment = "lower_count_under_review"
    else:
        assessment = "inconsistent_reads_under_review"
    episode = {"published": published, "firstSeen": first, "corroboratedSince": corroborated_since,
               "corroboratedTotal": reads[0] if corroborated else None}
    return None, {"channelReads": reads, "videoEvidence": evidence, "assessment": assessment,
                  "lowerEpisode": episode, "notify": persisted}


def uploaded_ids(playlist):
    ids, tokens = [], set()
    token = None
    while True:
        params = {"pageToken": token} if token else {}
        page = youtube("playlistItems", part="contentDetails", playlistId=playlist, maxResults=50,
                       fields="nextPageToken,items(contentDetails(videoId))", **params)
        for item in page["items"]:
            video = item["contentDetails"]["videoId"]
            need(re.fullmatch(r"[A-Za-z0-9_-]{11}", video), "invalid YouTube upload ID")
            ids.append(video)
        token = page.get("nextPageToken")
        need(len(ids) <= MAX_ROWS and len(tokens) < 100, "YouTube pagination exceeded the limit")
        if not token:
            return list(dict.fromkeys(ids))
        need(token not in tokens, "YouTube repeated a page token")
        tokens.add(token)


def youtube_history(now):
    channel = youtube_channel("contentDetails", "items(id,contentDetails(relatedPlaylists(uploads)))")
    playlist = channel["contentDetails"]["relatedPlaylists"]["uploads"]
    ids = uploaded_ids(playlist)
    found = {}
    for offset in range(0, len(ids), 50):
        batch = ids[offset:offset + 50]
        items = youtube("videos", part="snippet,status", id=",".join(batch),
                        fields="items(id,snippet(channelId,title,publishedAt,liveBroadcastContent),"
                               "status(privacyStatus,uploadStatus,publishAt))")["items"]
        for item in items:
            video = item["id"]
            snippet, status = item["snippet"], item["status"]
            need(video in batch and snippet["channelId"] == CHANNEL, "unexpected YouTube video/channel")
            if status["privacyStatus"] != "public" or status["uploadStatus"] != "processed":
                continue
            if snippet["liveBroadcastContent"] != "none":
                continue
            when = timestamp(snippet["publishedAt"])
            if when > now or status.get("publishAt") and timestamp(status["publishAt"]) > now:
                continue
            title = re.sub(r"(?<!\S)#[^\s#]+", "", snippet["title"]).strip()
            need(0 < len(title.encode("utf-16-le")) // 2 <= 220, "invalid YouTube title")
            found[video] = {"id": video, "title": title, "publishedAt": when.isoformat()}
    need(found, "YouTube returned no verified public videos")
    return list(found.values())


def tiktok_rows(payload, now):
    status = payload.get("status")
    if status in ("pending", "running", "queued"):
        raise SourceError("Windsor query is still processing")
    need(not payload.get("error") and status in (None, "done", "success"),
         "Windsor rejected the request or the connected account is unavailable")
    rows = payload.get("data")
    need(isinstance(rows, list) and 0 < len(rows) < MAX_ROWS, "TikTok returned no rows or reached the row limit")
    reported = payload.get("total_rows")
    need((reported is None or count(reported) == len(rows)) and not any(
        payload.get(key) for key in ("next_page", "next_page_token", "next_cursor", "has_more", "truncated")
    ), "incomplete TikTok dataset")
    videos = {}
    for row in rows:
        video = row["video_id"]
        link = urlsplit(row["video_share_url"])
        need(isinstance(video, str) and re.fullmatch(r"[0-9]{15,25}", video)
             and link.scheme == "https" and link.netloc == "www.tiktok.com"
             and link.path == f"/@{TIKTOK_HANDLE}/video/{video}", "TikTok account or video URL mismatch")
        posted = timestamp(row["video_create_datetime"], UTC)
        need(datetime.fromisoformat(TIKTOK_FROM).replace(tzinfo=UTC) <= posted <= now,
             "TikTok video is outside the verified publication period")
        views = count(row["video_views_count"])
        need(video not in videos or videos[video] == views, "conflicting counts for the same TikTok video")
        videos[video] = views
    return videos


def verify_public_tiktok(video):
    url = f"https://www.tiktok.com/@{TIKTOK_HANDLE}/video/{video}"
    try:
        embed = get_json("https://www.tiktok.com/oembed", {"url": url})
    except SourceError as error:
        raise SourceError(f"TikTok public availability check: {error}") from None
    need(embed.get("provider_name") == "TikTok" and embed.get("type") == "video"
         and embed.get("embed_product_id") == video, "TikTok public availability could not be verified")


def tiktok_views(now):
    payload = get_json("https://connectors.windsor.ai/tiktok_organic", {
        "api_key": setting("WINDSOR_API_KEY"),
        "select_accounts": setting("WINDSOR_TIKTOK_ACCOUNT"),
        "fields": FIELDS, "date_from": TIKTOK_FROM, "date_to": now.astimezone(JST).date().isoformat(),
        "_max_rows": MAX_ROWS,
    })
    videos = tiktok_rows(payload, now)
    need(len(videos) <= 200, "TikTok public availability verification exceeded the per-run limit")
    with ThreadPoolExecutor(max_workers=8) as pool:
        for _ in pool.map(verify_public_tiktok, videos):
            pass
    return videos

def tiktok_watch_time(now):
    payload = get_json("https://connectors.windsor.ai/tiktok_organic", {
        "api_key": setting("WINDSOR_API_KEY"),
        "select_accounts": setting("WINDSOR_TIKTOK_ACCOUNT"),
        "fields": FIELDS + ",video_total_time_watched", "date_from": TIKTOK_FROM, "date_to": now.astimezone(JST).date().isoformat(),
        "_max_rows": MAX_ROWS,
    })
    videos = tiktok_rows(payload, now)
    need(len(videos) <= 200, "TikTok public availability verification exceeded the per-run limit")
    with ThreadPoolExecutor(max_workers=8) as pool:
        for _ in pool.map(verify_public_tiktok, videos):
            pass
    seconds = {}
    for row in payload["data"]:
        video = row["video_id"]
        value = count(row["video_total_time_watched"])
        need(video not in seconds or seconds[video] == value, "conflicting TikTok watch time")
        seconds[video] = value
    return {"seconds": count(sum(seconds.values())), "from": TIKTOK_FROM,
            "through": now.astimezone(JST).date().isoformat(),
            "fetchedAt": now.isoformat(timespec="seconds"), "method": "windsor-tiktok-organic"}, seconds


def comment_count(_now):
    endpoint = setting("ACTIVITY_GMAIL_URL")
    shared_key = setting("ACTIVITY_GMAIL_KEY")
    need(re.fullmatch(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec", endpoint),
         "Gmail collector URL must be the published Apps Script /exec endpoint")
    need(re.fullmatch(r"[a-fA-F0-9]{64}", shared_key), "Gmail collector key must be 64 hex characters")
    payload = get_json(endpoint, body={"key": shared_key})
    errors = {
        "denied": "Gmail collector rejected the shared key",
        "account": "Gmail collector is deployed from the wrong account or account setting is missing",
        "gmail": "Gmail API authorization or retrieval failed",
    }
    code = payload.get("error")
    need(set(payload) == {"received"}, errors.get(code, "unexpected Gmail collector response"))
    return count(payload["received"])


def youtube_watch_time(now):
    token = get_json("https://oauth2.googleapis.com/token", form={
        "client_id": setting("YT_ANALYTICS_CLIENT_ID"),
        "client_secret": setting("YT_ANALYTICS_CLIENT_SECRET"),
        "refresh_token": setting("YT_ANALYTICS_REFRESH_TOKEN"),
        "grant_type": "refresh_token",
    }).get("access_token")
    need(isinstance(token, str) and bool(re.fullmatch(r"[A-Za-z0-9._~-]+", token)),
         "OAuth did not return an access token")
    start = "2005-01-01"
    end = (now.astimezone(UTC).date() - timedelta(days=2)).isoformat()
    seconds, last, offset = 0, "", 1
    # Channel-level daily rows include Shorts and long-form once each.
    for _ in range(50):
        result = get_json("https://youtubeanalytics.googleapis.com/v2/reports", {
            "ids": "channel==" + CHANNEL, "startDate": start, "endDate": end,
            "metrics": "estimatedMinutesWatched", "dimensions": "day",
            "sort": "day", "maxResults": 200, "startIndex": offset,
        }, bearer=token)
        header = [x.get("name") for x in result.get("columnHeaders", [])]
        need(header == ["day", "estimatedMinutesWatched"], "unexpected YouTube Analytics fields")
        rows = result.get("rows", [])
        need(isinstance(rows, list) and len(rows) <= 200, "invalid Analytics page")
        for day, minutes in rows:
            need(start <= day <= end and day > last and datetime.strptime(day, "%Y-%m-%d").date().isoformat() == day,
                 "duplicate, invalid or out-of-order Analytics day")
            seconds = count(seconds + 60 * count(minutes))
            last = day
        if len(rows) < 200:
            need(bool(last), "no confirmed YouTube watch-time rows")
            return {"seconds": seconds, "from": start, "through": last,
                    "fetchedAt": now.astimezone(UTC).isoformat(timespec="seconds"),
                    "method": "youtube-analytics"}
        offset += len(rows)
    raise SourceError("YouTube Analytics pagination limit reached")


def summarize(previous, lookups, prior_status, now):
    proposed = copy.deepcopy(previous)
    day = now.astimezone(JST).date().isoformat()
    when = now.isoformat(timespec="seconds")
    status = {}
    baselines = {
        "youtube_history": None,
        "youtube_watch_time": (previous.get("watchTime", {}).get("youtube") or {}).get("fetchedAt"),
        "youtube_views": previous["views"]["youtube"]["asOf"],
        "tiktok_views": previous["views"]["tiktok"]["asOf"],
        "formspree_comments": previous["voice"]["asOf"],
        "youtube_subscribers": (previous.get("reach", {}).get("youtube") or {}).get("asOf"),
        "tiktok_followers": (previous.get("reach", {}).get("tiktok") or {}).get("asOf"),
    }
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {name: pool.submit(lookup, now) for name, lookup in lookups.items()}
        for name, future in futures.items():
            previous_source = prior_status.get(name, {})
            last_success = previous_source.get("lastSuccess") or baselines.get(name)
            last_coverage = {"videoFingerprints": previous_source["videoFingerprints"]} if (
                name == "tiktok_views" and "videoFingerprints" in previous_source
            ) else {}
            try:
                value = future.result()
                coverage = {}
                if name == "youtube_views" and value < previous["views"]["youtube"]["views"]:
                    value, coverage = reconcile_youtube_views(value, lookups[name], futures.get("youtube_history"),
                                                               previous, previous_source, now)
                    if value is None:
                        notify = coverage["notify"]
                        status[name] = {"checkedAt": when, "lastSuccess": last_success,
                                        "result": "failed" if notify else "held",
                                        "reason": "YouTube returned a lower channel total; published value retained",
                                        **coverage}
                        continue
                if name == "tiktok_views":
                    fingerprints = {hashlib.sha256(video.encode()).hexdigest() for video in value}
                    known = set(last_coverage.get("videoFingerprints", []))
                    need(len(fingerprints) >= 5 and known <= fingerprints,
                         "TikTok coverage declined: previously verified videos are absent")
                    coverage["videoFingerprints"] = sorted(fingerprints)
                    value = count(sum(value.values()))
                if name == "youtube_history":
                    saved = {row["id"]: row for row in previous["youtube"]}
                    for row in value:
                        old = saved.get(row["id"])
                        saved[row["id"]] = {**row, "publishedAt": old["publishedAt"]} if old else row
                    proposed["youtube"] = sorted(saved.values(),
                                                  key=lambda row: timestamp(row["publishedAt"]), reverse=True)
                elif name in ("youtube_watch_time", "tiktok_watch_time"):
                    source = name.split("_")[0]
                    if source == "tiktok":
                        value, videos = value
                        need(videos.keys() == futures["tiktok_views"].result().keys(), "TikTok coverage differs")
                        fingerprints = {hashlib.sha256(video.encode()).hexdigest() for video in videos}
                        known = set(prior_status.get("tiktok_views", {}).get("videoFingerprints", []))
                        need(len(fingerprints) >= 5 and known <= fingerprints, "TikTok watch-time coverage declined")
                    watch = proposed.setdefault("watchTime", {})
                    old = watch.get(source)
                    need(old is None or (value["through"] >= old["through"]
                         and value["seconds"] >= old["seconds"]), "watch time decreased; retained last confirmed data")
                    watch[source] = value
                elif name in ("youtube_subscribers", "tiktok_followers"):
                    source = "youtube" if name == "youtube_subscribers" else "tiktok"
                    reach = proposed.setdefault("reach", {"youtube": None, "tiktok": None})
                    old = reach[source]
                    value = count(value)
                    need(old is None or day >= old["asOf"], "reach observation date decreased")
                    # Unlike cumulative views, current follower counts may legitimately decrease.
                    need(old is None or day > old["asOf"] or value >= old["count"],
                         "same-day follower decrease held until a newer observation")
                    reach[source] = {"count": value, "asOf": day}
                else:
                    metric = "received" if name == "formspree_comments" else "views"
                    source = {"youtube_views": "youtube", "tiktok_views": "tiktok"}.get(name)
                    row = proposed["views"][source] if source else proposed["voice"]
                    need(value >= row[metric] and day >= row["asOf"], "rollback: provider total or date decreased")
                    if source:
                        other_source = "tiktok" if source == "youtube" else "youtube"
                        count(value + proposed["views"][other_source]["views"])
                    row.update({metric: value, "asOf": day})
                status[name] = {"checkedAt": when, "lastSuccess": when, "result": "ok", **coverage}
            except SourceError as error:
                status[name] = {"checkedAt": when, "lastSuccess": last_success, "result": "failed",
                                "reason": str(error), **last_coverage}
            except (KeyError, IndexError, TypeError, ValueError):
                status[name] = {"checkedAt": when, "lastSuccess": last_success, "result": "failed",
                                "reason": "unexpected response field or format", **last_coverage}
    return proposed, status


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--status", type=Path, required=True)
    parser.add_argument("--previous-status", type=Path, required=True)
    args = parser.parse_args()
    old = json.loads(DATA.read_text(encoding="utf-8"))
    prior_status = json.loads(args.previous_status.read_text()) if args.previous_status.is_file() else {}
    lookups = {"youtube_history": youtube_history, "youtube_views": youtube_views,
                                  "tiktok_views": tiktok_views, "tiktok_watch_time": tiktok_watch_time, "formspree_comments": comment_count,
                                  "youtube_subscribers": youtube_subscribers, "tiktok_followers": tiktok_followers}
    if os.getenv("YT_ANALYTICS_REFRESH_TOKEN"):
        lookups["youtube_watch_time"] = youtube_watch_time
    new, status = summarize(old, lookups, prior_status, datetime.now(UTC))
    args.status.parent.mkdir(parents=True, exist_ok=True)
    args.status.write_text(json.dumps(status, indent=2) + "\n", encoding="utf-8")
    for name, result in status.items():
        fields = {key: value for key, value in result.items() if key != "videoFingerprints"}
        print(name, json.dumps(fields))
    if old != new:
        DATA.write_text(json.dumps(new, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
