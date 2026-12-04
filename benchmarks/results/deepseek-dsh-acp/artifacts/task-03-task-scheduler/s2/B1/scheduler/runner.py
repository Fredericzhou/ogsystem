from collections.abc import Callable
from typing import Any


def run_with_retries(fn: Callable[[], Any], max_retries: int = 2) -> dict[str, Any]:
    """Invoke fn() with up to max_retries retries on Exception.

    Returns {'status': 'ok', 'result': ..., 'attempts': int}
    or {'status': 'failed', 'error': str, 'attempts': int}.
    """
    attempts = 0
    last_error: Exception | None = None

    while attempts <= max_retries:
        attempts += 1
        try:
            return {"status": "ok", "result": fn(), "attempts": attempts}
        except Exception as exc:  # noqa: BLE001 - retries are part of the contract
            last_error = exc

    error = str(last_error) if last_error is not None else "no attempts available"
    return {"status": "failed", "error": error, "attempts": attempts}
