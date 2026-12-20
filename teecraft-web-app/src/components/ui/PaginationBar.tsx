export function PaginationBar({
  page,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = "mục",
}: {
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}) {
  if (totalItems <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);

  const pages: Array<number | "..."> = [];
  for (let p = 1; p <= totalPages; p += 1) {
    if (p === 1 || p === totalPages || Math.abs(p - safePage) <= 1) {
      pages.push(p);
    } else if (pages[pages.length - 1] !== "...") {
      pages.push("...");
    }
  }

  const goTo = (next: number) => {
    if (next < 1 || next > totalPages || next === safePage) return;
    onPageChange(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="tc-pagination-bar">
      <span className="tc-pagination-info">
        Hiển thị {start}–{end} / {totalItems} {itemLabel}
      </span>
      <div className="tc-pagination-controls" role="navigation" aria-label="Phân trang">
        <button
          type="button"
          className="tc-page-btn"
          disabled={safePage <= 1}
          onClick={() => goTo(safePage - 1)}
          aria-label="Trang trước"
        >
          ‹
        </button>
        {pages.map((entry, idx) =>
          entry === "..." ? (
            <span key={`ellipsis-${idx}`} className="tc-page-ellipsis">
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              className={`tc-page-btn ${entry === safePage ? "active" : ""}`}
              onClick={() => goTo(entry)}
              aria-current={entry === safePage ? "page" : undefined}
            >
              {entry}
            </button>
          ),
        )}
        <button
          type="button"
          className="tc-page-btn"
          disabled={safePage >= totalPages}
          onClick={() => goTo(safePage + 1)}
          aria-label="Trang sau"
        >
          ›
        </button>
      </div>
    </div>
  );
}
