export type Cents = number;
export type IsoDate = string;

export interface Account {
  id: number;
  name: string;
  owner: string;
}

export interface Category {
  parentId: number | null;
  id: number;
  name: string;
  kind: 'income' | 'expense';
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
