import React from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
  footerSummary?: (rows: T[]) => React.ReactNode;
}

interface DataTableProps<T> {
  rows: T[];
  columns: DataTableColumn<T>[];
  keyExtractor: (row: T) => string;
  emptyText?: string;
  totalLabel?: string;
}

/**
 * Reusable Admin DataTable featuring a built-in bottom Totals / Subtotals footer row,
 * enforcing the requirement that all grids display totals at the bottom of the table.
 */
export function DataTable<T>({
  rows,
  columns,
  keyExtractor,
  emptyText = 'No records found.',
  totalLabel = 'Total Records',
}: DataTableProps<T>) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`px-4 py-3 ${
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={keyExtractor(row)} className="hover:bg-slate-50/80 transition-colors">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 text-slate-700 ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        <tfoot className="border-t-2 border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
          <tr>
            {columns.map((col, idx) => (
              <td
                key={col.key}
                className={`px-4 py-2.5 text-xs ${
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                }`}
              >
                {col.footerSummary
                  ? col.footerSummary(rows)
                  : idx === 0
                    ? `${totalLabel}: ${rows.length}`
                    : null}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
