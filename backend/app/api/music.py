import re
import time
import httpx
from fastapi import APIRouter, HTTPException, Query

from app.core.config import YOUTUBE_API_KEY

router = APIRouter(prefix="/api/music", tags=["music"])

YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
YOUTUBE_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"

_CACHE: dict[str, tuple[float, list]] = {}
_CACHE_TTL = 6 * 3600
_MIN_DURATION_FOR_FULL = 90


def _parse_iso8601(dur: str) -> int | None:
    if not dur:
        return None
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", dur)
    if not m:
        return None
    h = int(m.group(1) or 0)
    mi = int(m.group(2) or 0)
    s = int(m.group(3) or 0)
    return h * 3600 + mi * 60 + s


def _cache_get(key: str):
    entry = _CACHE.get(key)
    if not entry:
        return None
    expires, results = entry
    if time.time() > expires:
        _CACHE.pop(key, None)
        return None
    return results


def _cache_set(key: str, results: list) -> None:
    _CACHE[key] = (time.time() + _CACHE_TTL, results)
    if len(_CACHE) > 500:
        for k in list(_CACHE.keys())[:50]:
            _CACHE.pop(k, None)


def _music_score(item: dict, q: str) -> int:
    title = (item.get("title") or "").lower()
    artist = (item.get("artist") or "").lower()
    ql = (q or "").lower()
    score = 0
    if any(w in title for w in ["official video", "official audio", "lyrics", "lyric video"]):
        score += 5
    if any(w in title for w in ["vevo", "records", "music video"]):
        score += 3
    if any(w in artist for w in ["vevo", "official", "music", "records", "tv"]):
        score += 3
    for word in ql.split():
        if len(word) >= 3 and word in title:
            score += 2
    dur = item.get("duration") or 0
    if 120 <= dur <= 420:
        score += 4
    elif dur >= 60:
        score += 1
    if any(w in title for w in ["podcast", "interview", "show", "episode", "talk", "news", "live", "reaction"]):
        score -= 5
    if any(w in artist for w in ["show", "news", "tv", "talk"]):
        score -= 3
    if dur and dur > 600:
        score -= 3
    if dur and dur < 45:
        score -= 3
    return score


@router.get("/youtube-search-status")
async def youtube_search_status(q: str = Query(..., min_length=1)):
    """
    Returns {available: true/false} so the frontend can decide whether to
    fall back to Deezer.
    """
    try:
        if not YOUTUBE_API_KEY:
            return {"available": False, "reason": "no_key"}
        async with httpx.AsyncClient(timeout=8) as client:
            r = await client.get(YOUTUBE_SEARCH_URL, params={
                "part": "snippet",
                "maxResults": 1,
                "type": "video",
                "q": q,
                "key": YOUTUBE_API_KEY,
            })
            data = r.json()
            if "error" in data:
                return {"available": False, "reason": data["error"].get("message", "unknown")}
            return {"available": len(data.get("items", [])) > 0}
    except Exception as e:
        return {"available": False, "reason": str(e)}

@router.get("/youtube-search")
async def youtube_search(q: str = Query(..., min_length=1)):
    """
    Bulletproof YouTube search — catches EVERY exception and returns JSON.
    The client will never see a connection-reset crash.
    """
    try:
        if not YOUTUBE_API_KEY:
            print("[music] YOUTUBE_API_KEY not configured")
            return {"results": [], "cached": False, "error": "no_key"}

        key = q.strip().lower()
        cached = _cache_get(key)
        if cached is not None:
            return {"results": cached, "cached": True}

        async with httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=5.0)) as client:
            queries = [q] if len(q) >= 40 else [q, f"{q} audio"]
            all_items = []
            seen = set()

            for query in queries:
                params = {
                    "part": "snippet",
                    "maxResults": 12,
                    "type": "video",
                    "q": query,
                    "key": YOUTUBE_API_KEY,
                }
                try:
                    r = await client.get(YOUTUBE_SEARCH_URL, params=params)
                    data = r.json()
                    if "error" in data:
                        print(f"[music] YT error: {data['error'].get('message')}")
                        continue
                except Exception as e:
                    print(f"[music] search failed '{query}': {e}")
                    continue

                for it in data.get("items", []):
                    try:
                        vid = it.get("id", {}).get("videoId")
                        if vid and vid not in seen:
                            seen.add(vid)
                            all_items.append(it)
                    except Exception:
                        continue

            if not all_items:
                _cache_set(key, [])
                return {"results": [], "cached": False}

            ids = ",".join(it["id"]["videoId"] for it in all_items[:30] if it.get("id", {}).get("videoId"))
            dur_map = {}
            try:
                r2 = await client.get(YOUTUBE_VIDEOS_URL, params={
                    "part": "contentDetails",
                    "id": ids,
                    "key": YOUTUBE_API_KEY,
                })
                details = r2.json().get("items", [])
                for v in details:
                    try:
                        dur_map[v["id"]] = _parse_iso8601(v.get("contentDetails", {}).get("duration", ""))
                    except Exception:
                        pass
            except Exception as e:
                print(f"[music] videos call failed: {e}")

            results = []
            for it in all_items[:30]:
                try:
                    vid = it["id"]["videoId"]
                    sn = it.get("snippet", {})
                    dur = dur_map.get(vid)
                    thumbs = sn.get("thumbnails", {})
                    artwork = (
                        thumbs.get("high", {}).get("url")
                        or thumbs.get("medium", {}).get("url")
                        or thumbs.get("default", {}).get("url")
                    )
                    # Skip items without a valid title
                    if not sn.get("title"):
                        continue
                    results.append({
                        "youtube_id": vid,
                        "title": sn.get("title", ""),
                        "artist": sn.get("channelTitle", ""),
                        "artwork": artwork,
                        "duration": int(dur) if dur else None,
                        "url": f"https://youtu.be/{vid}",
                    })
                except Exception as e:
                    print(f"[music] item parse error: {e}")
                    continue

            results.sort(key=lambda r: -_music_score(r, q))
            _cache_set(key, results)
            return {"results": results, "cached": False}

    except Exception as e:
        # Last-resort catch — never crash the endpoint
        print(f"[music] FATAL in youtube_search: {e}")
        import traceback
        traceback.print_exc()
        return {"results": [], "cached": False, "error": "internal_error"}


@router.get("/cache-stats")
async def cache_stats():
    return {"entries": len(_CACHE), "ttl_seconds": _CACHE_TTL}