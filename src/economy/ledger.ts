// Double-entry ledger. Money only moves between accounts; it is never
// created or destroyed by gameplay code. The single exception is the
// boundary account for the economy outside the simulated area, which may
// run negative: it stands for everything this neighbourhood trades with.

export type AccountKind = "person" | "business" | "external";

export interface Account {
  id: string;
  ownerId: string;
  name: string;
  kind: AccountKind;
  currency: string;
  balance: number;
}

export interface Transaction {
  seq: number;
  tick: number;
  from: string;
  to: string;
  amount: number;
  currency: string;
  memo: string;
  /** Category for reports: wage, purchase, wholesale, rent, gift, contract… */
  kind: string;
}

export interface LedgerState {
  accounts: Record<string, Account>;
  log: Transaction[];
  seq: number;
}

export type TransferResult = { ok: true; tx: Transaction } | { ok: false; reason: string };

const LOG_LIMIT = 220;

export class Ledger {
  constructor(public state: LedgerState = { accounts: {}, log: [], seq: 0 }) {}

  open(id: string, ownerId: string, name: string, kind: AccountKind, currency: string): Account {
    const existing = this.state.accounts[id];
    if (existing) return existing;
    const acct: Account = { id, ownerId, name, kind, currency, balance: 0 };
    this.state.accounts[id] = acct;
    return acct;
  }

  get(id: string): Account | undefined {
    return this.state.accounts[id];
  }

  balance(id: string): number {
    return this.state.accounts[id]?.balance ?? 0;
  }

  canPay(id: string, amount: number): boolean {
    const a = this.state.accounts[id];
    if (!a) return false;
    return a.kind === "external" || a.balance >= amount;
  }

  transfer(from: string, to: string, amount: number, kind: string, memo: string, tick: number): TransferResult {
    const a = this.state.accounts[from];
    const b = this.state.accounts[to];
    if (!a || !b) return { ok: false, reason: "No such account." };
    if (from === to) return { ok: false, reason: "Cannot transfer to the same account." };
    if (!Number.isInteger(amount) || amount <= 0) return { ok: false, reason: "Invalid amount." };
    if (a.currency !== b.currency) return { ok: false, reason: `Currency mismatch (${a.currency} to ${b.currency}).` };
    if (a.kind !== "external" && a.balance < amount) return { ok: false, reason: "Insufficient funds." };
    a.balance -= amount;
    b.balance += amount;
    const tx: Transaction = { seq: ++this.state.seq, tick, from, to, amount, currency: a.currency, memo, kind };
    this.state.log.push(tx);
    if (this.state.log.length > LOG_LIMIT) this.state.log.splice(0, this.state.log.length - LOG_LIMIT);
    return { ok: true, tx };
  }

  /** Sum of every balance per currency. Constant for the life of a world. */
  totals(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const a of Object.values(this.state.accounts)) out[a.currency] = (out[a.currency] ?? 0) + a.balance;
    return out;
  }

  recentFor(accountId: string, limit = 20): Transaction[] {
    const out: Transaction[] = [];
    for (let i = this.state.log.length - 1; i >= 0 && out.length < limit; i--) {
      const t = this.state.log[i]!;
      if (t.from === accountId || t.to === accountId) out.push(t);
    }
    return out;
  }
}
