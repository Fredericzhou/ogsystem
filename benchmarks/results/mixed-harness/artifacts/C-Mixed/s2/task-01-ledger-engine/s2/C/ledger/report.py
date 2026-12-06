import csv
from io import StringIO

from .models import Transaction


def summarize_account(transactions: list[Transaction]) -> dict[str, float | int]:
    """Return {'total_in': float, 'total_out': float, 'net': float, 'count': int}."""
    total_in = 0.0
    total_out = 0.0
    count = 0

    for tx in transactions:
        if tx.kind == "deposit":
            total_in += tx.amount
        elif tx.kind == "withdraw":
            total_out += tx.amount
        else:
            raise ValueError(f"unsupported transaction kind: {tx.kind}")
        count += 1

    return {
        "total_in": total_in,
        "total_out": total_out,
        "net": total_in - total_out,
        "count": count,
    }


def totals_by_category(transactions: list[Transaction]) -> dict[str, float]:
    """Return net signed total per category (deposit positive, withdraw negative)."""
    totals: dict[str, float] = {}
    for tx in transactions:
        if tx.kind == "deposit":
            amount = tx.amount
        elif tx.kind == "withdraw":
            amount = -tx.amount
        else:
            raise ValueError(f"unsupported transaction kind: {tx.kind}")
        totals[tx.category] = totals.get(tx.category, 0.0) + amount
    return totals


def export_csv(transactions: list[Transaction]) -> str:
    """Return CSV string with header 'tx_id,account,kind,amount,category' and one row per transaction."""
    output = StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(("tx_id", "account", "kind", "amount", "category"))
    for tx in transactions:
        writer.writerow((tx.tx_id, tx.account, tx.kind, tx.amount, tx.category))
    return output.getvalue()
