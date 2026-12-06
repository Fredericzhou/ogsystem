import csv
import io
from collections import defaultdict

from .models import Transaction

_HEADER = "tx_id,account,kind,amount,category"


def summarize_account(transactions: list[Transaction]) -> dict[str, float | int]:
    """Return {'total_in': float, 'total_out': float, 'net': float, 'count': int}."""
    total_in = 0.0
    total_out = 0.0
    for tx in transactions:
        if tx.kind == "deposit":
            total_in += tx.amount
        elif tx.kind == "withdraw":
            total_out += tx.amount
    return {
        "total_in": total_in,
        "total_out": total_out,
        "net": total_in - total_out,
        "count": len(transactions),
    }


def totals_by_category(transactions: list[Transaction]) -> dict[str, float]:
    """Return net signed total per category (deposit positive, withdraw negative)."""
    totals: dict[str, float] = defaultdict(float)
    for tx in transactions:
        if tx.kind == "deposit":
            totals[tx.category] += tx.amount
        elif tx.kind == "withdraw":
            totals[tx.category] -= tx.amount
    return dict(totals)


def export_csv(transactions: list[Transaction]) -> str:
    """Return CSV string with header 'tx_id,account,kind,amount,category' and one row per transaction."""
    rows = [_HEADER]
    for tx in transactions:
        buffer = io.StringIO()
        writer = csv.writer(buffer, lineterminator="")
        writer.writerow([tx.tx_id, tx.account, tx.kind, tx.amount, tx.category])
        rows.append(buffer.getvalue())
    return "\n".join(rows)
