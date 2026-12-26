# Finance Dashboard

Admin only (`admin` role, enforced on the backend for every `/api/admin/finance` call; customers, staff and maintenance get 403, anonymous gets 401).

Pages: `/admin/overview` (also `/admin/finance`), `/admin/revenue`, `/admin/expenses`, `/admin/maintenance`, `/admin/profit-loss`, `/admin/incidents`, `/admin/reports` (date filters and CSV export), `/admin/audit-log`. The older `/admin/finance/<page>` URLs redirect to these. Amounts are whole rupees. Figures come only from posted ledger entries.

## Formulas
- Net revenue = gross revenue - discounts - refunds (GST collected is excluded)
- Gross profit = net revenue - cost of goods sold
- Operating profit = gross profit - operating expenses (includes maintenance)
- Net profit = operating profit - interest - income tax
- Net margin = net profit / net revenue x 100 (blank when net revenue is zero or less)

## Categories with special treatment
| Direction | Category | Effect |
|---|---|---|
| Income | TAX_COLLECTED | GST held for government; not revenue |
| Expense | DISCOUNT, REFUND (or source REFUND) | Reduces revenue |
| Expense | COST_OF_GOODS | Cost of goods sold |
| Expense | INTEREST, INCOME_TAX | Deducted after operating profit |
| Expense | TAX_REMITTED | GST paid over; not a cost |

All other expense categories are operating expenses. Incident losses are shown separately and never deducted automatically.

## Duplicates
A repeated save (double click, retry) creates one record. The same reference + vendor + direction cannot be posted twice; void the old entry first.

## API (`/api/admin/finance`)
GET summary, transactions, export.csv, maintenance, incidents, audit-log. POST transactions, maintenance, incidents.
PATCH transactions/:id/void, maintenance/:id/complete. Date filters: `from`, `to` (YYYY-MM-DD).

## Deploy
1. Back up the database.
2. Deploy the backend. The server applies `004_finance_idempotency.sql` on start (or run `npm run migrate`). It only adds columns and indexes.
3. Deploy the frontend.

## Test
`TEST_DATABASE_URL=postgres://... npm test` in `backend/`. **The tests wipe that database. Use an empty throwaway one, never production.**
