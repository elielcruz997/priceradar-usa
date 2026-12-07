"""Fail-closed contract for FUTURE retailer integrations; no network or activation."""
from datetime import date

PENDING=("kroger","bestbuy","target","walmart")

def readiness(record, today=None):
    """Assess trusted, operator-maintained permission metadata, never request inputs.
    A successful decision is necessary but not sufficient to deploy an adapter.
    """
    today=today or date.today()
    if not isinstance(record,dict):
        return {"live":False,"history":False,"alerts":False}
    valid_until=record.get("valid_until")
    live=(record.get("retailer") in PENDING
          and record.get("market")=="US"
          and record.get("official_api") is True
          and record.get("no_cost") is True
          and record.get("display_allowed") is True
          and record.get("comparison_allowed") is True
          and isinstance(record.get("permission_reference"),str)
          and bool(record["permission_reference"].strip())
          and type(valid_until) is date and valid_until>=today
          and type(record.get("daily_limit")) is int and record["daily_limit"]>0)
    history=live and record.get("retention_allowed") is True
    alerts=history and record.get("alerts_allowed") is True
    return {"live":bool(live),"history":bool(history),"alerts":bool(alerts)}
