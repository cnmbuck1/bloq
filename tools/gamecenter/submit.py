"""Add BLOQ's Game Center leaderboards and achievements to the app's open draft review submission.

App Store Connect reviews new Game Center items together with an app version, but its version page doesn't
always offer a way to add them. This finds the draft submission (made with "Add for Review" on the version
page) and adds every leaderboard and achievement that isn't live or in review yet.

Dry run by default: it lists what it would add (and how App Store Connect describes each item). --apply adds them.
Run for BLOQ 1.0 on 2026-12-04 once the draft existed.
Usage: python submit.py <AuthKey.p8> <key id> <issuer id> [--apply]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from setup import BUNDLE_ID, Asc, rel  # noqa: E402


def first_ok(asc, paths):
    """GET the first of `paths` that App Store Connect answers; (path, data) or (None, errors)."""
    errors = []
    for p in paths:
        try:
            return p, asc.all(p)
        except RuntimeError as e:
            errors.append(f"{p}: {str(e)[:200]}")
    return None, errors


def main() -> int:
    key_path, key_id, issuer = sys.argv[1:4]
    apply = "--apply" in sys.argv
    asc = Asc(key_path, key_id, issuer)
    print("APPLYING" if apply else "Dry run (add --apply to add the items)")
    app_id = asc.call("GET", f"/apps?filter[bundleId]={BUNDLE_ID}")["data"][0]["id"]

    subs = asc.all(f"/reviewSubmissions?filter[app]={app_id}&filter[state]=READY_FOR_REVIEW&include=items")
    if not subs:
        print("::error::No draft submission. On the 1.0 version page click 'Add for Review' (don't submit), then run this again.")
        return 1
    sub = subs[0]
    print(f"Draft submission {sub['id']}")
    for it in asc.all(f"/reviewSubmissions/{sub['id']}/items"):
        rels = [k for k, v in (it.get("relationships") or {}).items() if (v.get("data") if isinstance(v, dict) else None)]
        print(f"  already in it: {it['id']} {it['attributes'].get('state')} {rels}")

    detail = asc.call("GET", f"/apps/{app_id}/gameCenterDetail")["data"]
    kinds = [("Leaderboard", f"/gameCenterDetails/{detail['id']}/gameCenterLeaderboards?limit=200"),
             ("Achievement", f"/gameCenterDetails/{detail['id']}/gameCenterAchievements?limit=200")]
    added = failed = 0
    for kind, path in kinds:
        items = asc.all(path)
        print(f"{kind}s: {len(items)}")
        for x in items:
            vid = x["attributes"].get("vendorIdentifier")
            # Each Game Center item is reviewed as a "version"; find its newest one
            where, versions = first_ok(asc, [f"/gameCenter{kind}s/{x['id']}/versions", f"https://api.appstoreconnect.apple.com/v2/gameCenter{kind}s/{x['id']}/versions"])
            if where is None:
                print(f"  ! {vid}: no versions found: {versions}")
                failed += 1
                continue
            if not versions:
                print(f"  ! {vid}: has no version to submit")
                failed += 1
                continue
            v = versions[-1]
            state = v["attributes"].get("state") or v["attributes"].get("status")
            print(f"  {'+' if state not in ('LIVE', 'WAITING_FOR_REVIEW', 'IN_REVIEW', 'ACCEPTED') else '='} {vid}  version {v['id']} ({v['type']}, {state})")
            if not apply or state in ("LIVE", "WAITING_FOR_REVIEW", "IN_REVIEW", "ACCEPTED"):
                continue
            try:
                asc.call("POST", "/reviewSubmissionItems", {"data": {
                    "type": "reviewSubmissionItems",
                    "relationships": {"reviewSubmission": rel("reviewSubmissions", sub["id"]),
                                      f"gameCenter{kind}Version": rel(v["type"], v["id"])}}})
                added += 1
            except RuntimeError as e:
                failed += 1
                print(f"::warning::{vid}: {str(e)[:600]}")
    print(f"Added {added} item(s); {failed} problem(s).")
    if failed:
        print("::error::Some items could not be added (see above).")
        return 1
    print("Done. Refresh the draft submission in App Store Connect: the items should be listed under the app version." if apply
          else "Dry run done. Nothing was changed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
