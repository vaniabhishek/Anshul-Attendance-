import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
  footerSummary?: (rows: T[]) => React.ReactNode;
  sortable?: boolean;
  sortValue?: (row: T) => string | number | boolean | null | undefined;
  searchValue?: (row: T) => string;
}

interface DataTableProps<T> {
  rows: T[];
  columns: DataTableColumn<T>[];
  keyExtractor: (row: T) => string;
  emptyText?: string;
  totalLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  defaultPageSize?: number;
  toolbarLeft?: React.ReactNode;
}

function extractNodeText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join(' ');
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode } | undefined;
    return extractNodeText(props?.children);
  }
  return '';
}

function getColumnText<T>(row: T, col: DataTableColumn<T>): string {
  if (col.searchValue) return col.searchValue(row);
  if (col.sortValue) {
    const v = col.sortValue(row);
    return v == null ? '' : String(v);
  }
  const rendered = col.render(row);
  const text = extractNodeText(rendered).trim();
  if (text) return text;
  const raw = (row as Record<string, unknown>)[col.key];
  return raw == null ? '' : String(raw);
}

/**
 * Reusable Admin DataTable featuring built-in search, column sorting,
 * pagination (default 100 rows/page), and bottom Totals / Subtotals footer row.
 */
export function DataTable<T>({
  rows,
  columns,
  keyExtractor,
  emptyText = 'No records found.',
  totalLabel = 'Total Records',
  searchable = true,
  searchPlaceholder = 'Search in table...',
  defaultPageSize = 100,
  toolbarLeft,
}: DataTableProps<T>) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      columns.some((col) => {
        if (col.key === 'actions' || col.key === 'action') return false;
        return getColumnText(row, col).toLowerCase().includes(q);
      }),
    );
  }, [rows, columns, search]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return filteredRows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      const av = col.sortValue ? col.sortValue(a) : getColumnText(a, col);
      const bv = col.sortValue ? col.sortValue(b) : getColumnText(b, col);
      const as = av == null ? '' : String(av);
      const bs = bv == null ? '' : String(bv);
      const an = Number(as);
      const bn = Number(bs);
      let cmp = 0;
      if (as !== '' && bs !== '' && !Number.isNaN(an) && !Number.isNaN(bn)) {
        cmp = an - bn;
      } else {
        cmp = as.localeCompare(bs, undefined, { numeric: true, sensitivity: 'base' });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredRows, columns, sortKey, sortDir]);

  const effectivePageSize = pageSize <= 0 ? Math.max(1, sortedRows.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / effectivePageSize));
  const safePage = Math.min(page, totalPages);

  const pagedRows = useMemo(() => {
    if (pageSize <= 0) return sortedRows;
    const start = (safePage - 1) * effectivePageSize;
    return sortedRows.slice(start, start + effectivePageSize);
  }, [sortedRows, pageSize, safePage, effectivePageSize]);

  const handleSort = (col: DataTableColumn<T>) => {
    if (col.sortable === false || col.key === 'actions' || col.key === 'action') return;
    setPage(1);
    if (sortKey !== col.key) {
      setSortKey(col.key);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortKey(null);
    }
  };

  const startIndex = sortedRows.length === 0 ? 0 : (safePage - 1) * effectivePageSize + 1;
  const endIndex = Math.min(safePage * effectivePageSize, sortedRows.length);

  return (
    <div className="space-y-2">
      {(searchable || toolbarLeft) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">{toolbarLeft}</div>
          {searchable && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              <th className="w-10 px-3 py-2 text-left select-none">#</th>
              {columns.map((col) => {
                const isSortable =
                  col.sortable !== false && col.key !== 'actions' && col.key !== 'action';
                const isActive = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    onClick={() => handleSort(col)}
                    className={`px-3 py-2 select-none whitespace-nowrap ${
                      isSortable ? 'cursor-pointer hover:bg-slate-100' : ''
                    } ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.header}
                      {isSortable &&
                        (isActive ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-blue-600" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-blue-600" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-slate-400" />
                        ))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="px-4 py-8 text-center text-slate-500">
                  {emptyText}
                </td>
              </tr>
            ) : (
              pagedRows.map((row, rowIdx) => (
                <tr key={keyExtractor(row)} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-3 py-2 text-xs font-medium text-slate-500">
                    {(pageSize <= 0 ? 0 : (safePage - 1) * effectivePageSize) + rowIdx + 1}
                  </td>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 py-2 text-slate-700 ${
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
              <td className="px-3 py-2 text-xs text-slate-500">#</td>
              {columns.map((col, idx) => (
                <td
                  key={col.key}
                  className={`px-3 py-2 text-xs ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                  }`}
                >
                  {col.footerSummary
                    ? col.footerSummary(sortedRows)
                    : idx === 0
                      ? `${totalLabel}: ${sortedRows.length}`
                      : null}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>
              Showing {startIndex}–{endIndex} of {sortedRows.length}
            </span>
            <span className="text-slate-300">|</span>
            <label className="inline-flex items-center gap-1.5">
              <span>Rows:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={250}>250</option>
                <option value={0}>All</option>
              </select>
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="px-2 font-medium text-slate-700">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 disabled:opacity-40 hover:bg-slate-50"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
