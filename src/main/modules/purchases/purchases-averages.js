/**
 * Medias recentes da Curva Compras.
 * Usa sempre os ultimos meses fechados: o mes atual (parcial) e ignorado.
 * As 12 colunas representam os ultimos 12 meses fechados.
 */

const MONTH_FIELDS = [
    "janquantity",
    "febquantity",
    "marquantity",
    "aprquantity",
    "mayquantity",
    "junquantity",
    "julquantity",
    "augquantity",
    "sepquantity",
    "octquantity",
    "novquantity",
    "decquantity"
];

function averageClosedMonths(quantities, currentMonth, months) {
    let total = 0;

    for (let offset = 1; offset <= months; offset += 1) {
        total += quantities[(currentMonth - offset + 12) % 12];
    }

    return total / months;
}

function calculateRecentAverages(product, referenceDate = new Date()) {
    const reference = referenceDate instanceof Date ? referenceDate : new Date();
    const quantities = MONTH_FIELDS.map((field) => Number(product[field]) || 0);
    const currentMonth = reference.getMonth();

    return {
        ...product,
        average_sale_12m: product.average_sale_12m || averageClosedMonths(quantities, currentMonth, 12),
        average_sale_6m: averageClosedMonths(quantities, currentMonth, 6),
        average_sale_3m: averageClosedMonths(quantities, currentMonth, 3)
    };
}

module.exports = {
    MONTH_FIELDS,
    calculateRecentAverages
};
