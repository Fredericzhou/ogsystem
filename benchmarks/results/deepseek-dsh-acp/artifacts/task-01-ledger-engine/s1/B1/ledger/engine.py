from .models import Transaction


class LedgerEngine:
    """In-memory multi-account ledger with overdraft guard and idempotent tx_id."""

    def __init__(self) -> None:
        self._balances: dict[str, float] = {}
        self._seen_tx_ids: set[str] = set()
        self._history: list[Transaction] = []

    def balance(self, account: str) -> float:
        return self._balances.get(account, 0.0)

    def history(self, account: str | None = None) -> list[Transaction]:
        if account is None:
            return list(self._history)
        return [tx for tx in self._history if tx.account == account]

    def deposit(self, tx_id: str, account: str, amount: float, category: str = "general") -> bool:
        """Deposit positive amount. Return False if tx_id already applied; raise ValueError if amount <= 0."""
        if tx_id in self._seen_tx_ids:
            return False
        if amount <= 0:
            raise ValueError("deposit amount must be positive")

        self._balances[account] = self.balance(account) + amount
        self._seen_tx_ids.add(tx_id)
        self._history.append(
            Transaction(
                tx_id=tx_id,
                account=account,
                kind="deposit",
                amount=amount,
                category=category,
            )
        )
        return True

    def withdraw(self, tx_id: str, account: str, amount: float, category: str = "general") -> bool:
        """Withdraw positive amount. Return False if tx_id already applied; raise ValueError if amount <= 0 or insufficient funds."""
        if tx_id in self._seen_tx_ids:
            return False
        if amount <= 0:
            raise ValueError("withdraw amount must be positive")
        if self.balance(account) < amount:
            raise ValueError("insufficient funds")

        self._balances[account] = self.balance(account) - amount
        self._seen_tx_ids.add(tx_id)
        self._history.append(
            Transaction(
                tx_id=tx_id,
                account=account,
                kind="withdraw",
                amount=amount,
                category=category,
            )
        )
        return True

    def transfer(self, tx_id: str, src: str, dst: str, amount: float, category: str = "transfer") -> bool:
        """Atomically transfer positive amount from src to dst. Return False if tx_id already applied; raise ValueError on invalid amount or overdraft."""
        if tx_id in self._seen_tx_ids:
            return False
        if amount <= 0:
            raise ValueError("transfer amount must be positive")
        if self.balance(src) < amount:
            raise ValueError("insufficient funds")

        # Compute both new balances before mutating either account so the
        # transfer is atomic even if a later step raises.
        new_src_balance = self.balance(src) - amount
        new_dst_balance = self.balance(dst) + amount

        self._balances[src] = new_src_balance
        self._balances[dst] = new_dst_balance
        self._seen_tx_ids.add(tx_id)
        self._history.append(
            Transaction(
                tx_id=tx_id,
                account=src,
                kind="withdraw",
                amount=amount,
                category=category,
            )
        )
        self._history.append(
            Transaction(
                tx_id=tx_id,
                account=dst,
                kind="deposit",
                amount=amount,
                category=category,
            )
        )
        return True
