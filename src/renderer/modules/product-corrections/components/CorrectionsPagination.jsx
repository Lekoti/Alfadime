import "../styles/corrections-pagination.css";


function buildPageNumbers(page, totalPages) {
    const pages = [];
    const windowSize = 5;

    let start = Math.max(page - 2, 1);
    let end = Math.min(start + windowSize - 1, totalPages);

    start = Math.max(end - windowSize + 1, 1);

    for (let index = start; index <= end; index += 1) {
        pages.push(index);
    }

    return pages;
}


function CorrectionsPagination({
    page = 1,
    totalPages = 1,
    total = 0,
    pageSize = 0,
    loading = false,
    onPageChange
}) {
    if (total === 0) {
        return null;
    }

    const safeTotalPages = Math.max(totalPages, 1);
    const firstItem = (page - 1) * pageSize + 1;
    const lastItem = Math.min(page * pageSize, total);
    const pages = buildPageNumbers(page, safeTotalPages);

    function goTo(nextPage) {
        if (
            loading ||
            nextPage < 1 ||
            nextPage > safeTotalPages ||
            nextPage === page
        ) {
            return;
        }

        onPageChange(nextPage);
    }

    return (
        <div className="corrections-pagination">
            <span className="corrections-pagination-info">
                {`Exibindo ${firstItem}-${lastItem} de ${total}`}
            </span>


            <div className="corrections-pagination-controls">
                <button
                    type="button"
                    className="corrections-pagination-button"
                    onClick={() => goTo(page - 1)}
                    disabled={loading || page <= 1}
                >
                    Anterior
                </button>


                {pages.map((pageNumber) => (
                    <button
                        key={pageNumber}
                        type="button"
                        className={
                            pageNumber === page
                                ? "corrections-pagination-button active"
                                : "corrections-pagination-button"
                        }
                        onClick={() => goTo(pageNumber)}
                        disabled={loading}
                    >
                        {pageNumber}
                    </button>
                ))}


                <button
                    type="button"
                    className="corrections-pagination-button"
                    onClick={() => goTo(page + 1)}
                    disabled={loading || page >= safeTotalPages}
                >
                    Próxima
                </button>
            </div>
        </div>
    );
}


export default CorrectionsPagination;
