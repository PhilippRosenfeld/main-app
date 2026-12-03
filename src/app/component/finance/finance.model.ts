export type Cents = number;
export type IsoDate = string;

export interface Account {
  id: number;
  name: string;
  owner: string;
  /** Money on the account before its first transaction; the start of its balance history. */
  openingBalance: Cents;
}

export interface Category {
  parentId: number | null;
  id: number;
  name: string;
  /**
   * 'valuation' is for price changes of securities: money in for a gain, out for a loss.
   * They change the balance and the net worth, but count neither as income nor as expense.
   */
  kind: 'income' | 'expense' | 'valuation';
}

export interface Transaction {
  id: number;
  title: string;
  amount: Cents;
  sourceAccountId: number | null;
  targetAccountId: number | null;
  tags: string[];
  date: IsoDate;
  recurring: boolean;
  categoryId: number | null;
  /** Free text that describes the transaction in more detail; null when there is none. */
  notes: string | null;
}

/** A transaction before it is saved; the backend assigns the id. */
export type TransactionDraft = Omit<Transaction, 'id'>;

/** Monthly spending limit for a category, including its subcategories. */
export interface Budget {
  categoryId: number;
  amount: Cents;
}

/** Imported transactions whose title contains `pattern` (any case) get `categoryId`. */
/**
 * Transactions whose title contains the pattern get the category, or, for a transfer rule,
 * become a transfer between the imported account and `accountId`. Exactly one is set.
 */
export interface CategoryRule {
  id: number;
  pattern: string;
  categoryId: number | null;
  accountId: number | null;
}

export type CategoryRuleDraft = Omit<CategoryRule, 'id'>;
