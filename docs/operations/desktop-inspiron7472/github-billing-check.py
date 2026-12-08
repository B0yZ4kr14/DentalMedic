#!/usr/bin/env python3
"""Measures the billing state of the GitHub account — the part that blocks the CI.

Run it before and after cancelling the Copilot subscription, to show what
changed on the account and not only what the interface shows:

    python3 github-billing-check.py --label before-cancel
    # ... the owner cancels the plan and removes the payment method ...
    python3 github-billing-check.py --label after-cancel --output /tmp/billing-after.json

What it reads, and why each reading matters:

  - the **usage** of every product, month by month, with the gross and the net
    amount. The net is what was actually billed: on this account everything
    is $0.00 net except two charges of $40.00 for "Copilot AI Credits";
  - the **last line of Copilot there was**. The recurring charge had already
    stopped in September 2026 — this is what proves it, and what proves that
    it started again;
  - the **permissions of the Actions** of the repository, to confirm that the
    switch is still off and that a push is not being refused.

The token comes from the environment (`GITHUB_CLASSIC_TOKEN` or `GH_TOKEN`)
and is never printed: it travels in the header of the request, in the
process, and never on a command line that `ps` would show.

Note: the usage endpoint reports **consumption**, never subscriptions. It
cannot tell whether a Copilot Pro, Pro+ or Max plan is active — that is only
visible on https://github.com/settings/copilot. What it can tell, exactly, is
whether the account is still being charged.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta

API = "https://api.github.com"
DEFAULT_REPO = "B0yZ4kr14/DentalMedic"
MONTH_NAMES = (
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
)


def token_from_env():
    for name in ("GITHUB_CLASSIC_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"):
        value = os.environ.get(name, "").strip()
        if value:
            return value
    return ""


def api(path, token, params=None):
    """Calls the API with the token in the header. Returns (status, payload)."""
    url = f"{API}{path}"
    if params:
        url = f"{url}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "dentalmedic-ops",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", "replace")
        try:
            return error.code, json.loads(body)
        except json.JSONDecodeError:
            return error.code, {"message": body[:200]}
    except urllib.error.URLError as error:
        return 0, {"message": str(error)}


def month_windows(count):
    """The last `count` months, oldest first, as (year, month) pairs."""
    today = date.today()
    year, month = today.year, today.month
    windows = []
    for _ in range(count):
        windows.append((year, month))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    return list(reversed(windows))


def measure(token, months, repo):
    status, who = api("/user", token)
    if status != 200:
        raise SystemExit(f"the API refused the token ({status}): {who.get('message', '')}")
    login = who.get("login", "")

    rows = []
    for year, month in month_windows(months):
        status, payload = api(
            f"/users/{login}/settings/billing/usage", token, {"year": year, "month": month}
        )
        items = payload.get("usageItems", []) if status == 200 else []
        copilot = [i for i in items if i.get("product") == "copilot"]
        dates = sorted(i.get("date", "")[:10] for i in copilot if i.get("date"))
        rows.append(
            {
                "year": year,
                "month": month,
                "label": f"{MONTH_NAMES[month - 1]} {year}",
                "gross": round(sum(i.get("grossAmount", 0) for i in items), 2),
                "net": round(sum(i.get("netAmount", 0) for i in items), 2),
                "copilot_gross": round(sum(i.get("grossAmount", 0) for i in copilot), 2),
                "copilot_net": round(sum(i.get("netAmount", 0) for i in copilot), 2),
                "copilot_lines": len(copilot),
                "copilot_skus": sorted({i.get("sku", "") for i in copilot}),
                "last_copilot_date": dates[-1] if dates else None,
            }
        )

    copilot_lines = [r for r in rows if r["copilot_lines"] > 0]
    last_copilot = max((r["last_copilot_date"] for r in copilot_lines if r["last_copilot_date"]), default=None)
    unpaid = [r for r in rows if r["net"] > 0.004]

    actions_status, actions = api(f"/repos/{repo}/actions/permissions", token)
    actions_state = actions if actions_status == 200 else {"status": actions_status}

    current = rows[-1] if rows else {}
    return {
        "account": login,
        "repository": repo,
        "months": rows,
        "verdict": {
            "copilot_lines_in_the_window": sum(r["copilot_lines"] for r in rows),
            "last_copilot_line": last_copilot,
            "copilot_charged_in_the_current_month": current.get("copilot_net", 0) > 0.004,
            "months_with_a_billable_amount": [
                {"label": r["label"], "net": r["net"], "copilot_net": r["copilot_net"]}
                for r in unpaid
            ],
            "total_billable_amount": round(sum(r["net"] for r in unpaid), 2),
            "actions_enabled": actions.get("enabled") if isinstance(actions, dict) else None,
        },
        "actions_permissions": actions_state,
    }


def print_report(measurement):
    verdict = measurement["verdict"]
    print(f"account:  {measurement['account']}   repository: {measurement['repository']}")
    print()
    print(f"{'month':<18} {'gross':>9} {'net':>9} | {'copilot gross':>13} {'copilot net':>11}  lines")
    for row in measurement["months"]:
        print(
            f"{row['label']:<18} {row['gross']:>9.2f} {row['net']:>9.2f} | "
            f"{row['copilot_gross']:>13.2f} {row['copilot_net']:>11.2f}  {row['copilot_lines']}"
        )
    print()
    last = verdict["last_copilot_line"]
    print(f"last line of Copilot:  {last or 'none in the window'}")
    print(
        "Copilot billed this month:  "
        + ("YES" if verdict["copilot_charged_in_the_current_month"] else "no")
    )
    print(f"billable amount in the window:  ${verdict['total_billable_amount']:.2f}")
    for month in verdict["months_with_a_billable_amount"]:
        print(f"   {month['label']}: ${month['net']:.2f} (copilot ${month['copilot_net']:.2f})")
    enabled = verdict["actions_enabled"]
    print(f"Actions of the repository:  {'on' if enabled else 'off' if enabled is False else 'unknown'}")


def main():
    parser = argparse.ArgumentParser(description="Billing state of the GitHub account.")
    parser.add_argument("--output", default="", help="where the JSON is written")
    parser.add_argument("--label", default="", help="a word to tell this moment from another")
    parser.add_argument("--months", type=int, default=13, help="how many months back to read")
    parser.add_argument("--repo", default=DEFAULT_REPO, help="the repository to read the Actions from")
    args = parser.parse_args()

    token = token_from_env()
    if not token:
        raise SystemExit(
            "no token in the environment: set GITHUB_CLASSIC_TOKEN (or GH_TOKEN) before running"
        )

    measurement = measure(token, args.months, args.repo)
    measurement["label"] = args.label
    measurement["measured_at"] = date.today().isoformat()

    print_report(measurement)

    if args.output:
        with open(args.output, "w", encoding="utf-8") as handle:
            json.dump(measurement, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
        print(f"\nwritten to {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
