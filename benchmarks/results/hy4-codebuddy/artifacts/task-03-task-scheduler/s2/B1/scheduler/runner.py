from collections.abc import Callable
from typing import Any


def run_with_retries(fn: Callable[[], Any], max_retries: int = 2) -> dict[str, Any]:
    """Invoke fn() with up to max_retries retries on Exception.

    Returns {'status': 'ok', 'result': ..., 'attempts': int}
    or {'status': 'failed', 'error': str, 'attempts': int}.
    """
    total_attempts = 1 + max_retries
    for attempt in range(1, total_attempts + 1):
        try:
            val = fn()
            return {"status": "ok", "result": val, "attempts": attempt}
        except Exception as exc:
            if attempt == total_attempts:
                return {
                    "status": "failed",
                    "error": str(exc),
                    "attempts": attempt,
                }

