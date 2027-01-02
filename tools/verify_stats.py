"""Independent calculation for the public workbench. Only numeric input is accepted."""
import json
import math
import statistics
import sys


def verify(data):
    values = data["y"]
    if not 0 < len(values) <= 12000:
        raise ValueError("Bad input length")
    if not all(v is None or (type(v) in (float, int) and math.isfinite(v) and abs(v) <= 1e12) for v in values):
        raise ValueError("Invalid numeric input")
    blocked = set(data["skip"])
    kept = [v for i, v in enumerate(values) if v is not None and i not in blocked]
    out = {"count": len(kept), "missing": values.count(None), "mean": None, "flags": []}
    if kept:
        out.update(mean=statistics.fmean(kept), median=statistics.median(kept),
                   stdev=statistics.pstdev(kept), peak=max(kept))
    if len(kept) >= 4:
        low, _, high = statistics.quantiles(kept, n=4, method="inclusive")
        delta = (high - low) * data["k"]
        out["flags"] = [i for i, v in enumerate(values)
                        if v is not None and i not in blocked and (v < low - delta or v > high + delta)]
    return out


if __name__ == "__main__":
    print(json.dumps(verify(json.load(sys.stdin)), allow_nan=False))
