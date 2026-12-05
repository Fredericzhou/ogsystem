from collections.abc import Callable
from typing import Any


def run_with_retries(fn: Callable[[], Any], max_retries: int = 2) -> dict[str, Any]:
    """Invoke fn() with up to max_retries retries on Exception.

    Returns {'status': 'ok', 'result': ..., 'attempts': int}
    or {'status': 'failed', 'error': str, 'attempts': int}.
    """
    attempts = 0
    total_attempts = max(0, max_retries) + 1

    while attempts < total_attempts:
        attempts += 1
        try:
            result = fn()
        except Exception as exc:
            if attempts >= total_attempts:
                return {'status': 'failed', 'error': str(exc), 'attempts': attempts}
        else:
            return {'status': 'ok', 'result': result, 'attempts': attempts}

    # Unreachable: the loop always returns on success or final failure.
    return {'status': 'failed', 'error': 'unknown error', 'attempts': attempts}
