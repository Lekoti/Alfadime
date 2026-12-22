const {
    getDatabase
} = require("../../database/connection");



const ALLOWED_FILTER_FIELDS = [
    "branch",
    "brand",
    "manufacturer_code",
    "group_code",
    "category_code",
    "unit",
    "controls_lot",
    "active",
    "therapeutic_class_code"
];


const MAX_FILTER_VALUES = 500;


function getActiveProducts() {
    const database = getDatabase();



    return database
        .prepare(`
            SELECT
                product_catalog.id,
                product_catalog.branch,
                product_catalog.code,


                COALESCE(
                    NULLIF(
                        TRIM(product_catalog.sirius_code),
                        ''
                    ),
                    (
                        SELECT TRIM(CAST(curve.cod_prod_global AS TEXT))
                        FROM product_purchase_curve AS curve
                        WHERE curve.product_id = product_catalog.id
                            AND curve.cod_prod_global IS NOT NULL
                            AND TRIM(CAST(curve.cod_prod_global AS TEXT)) <> ''
                            AND CAST(curve.cod_prod_global AS TEXT) <> '1'
                        ORDER BY curve.empresa ASC
                        LIMIT 1
                    )
                ) AS sirius_code,


                product_catalog.ean,
                product_catalog.sap_code,
                product_catalog.group_code,
                product_catalog.active_ingredient,
                product_catalog.commercial_name,
                product_catalog.manufacturer_code,
                product_catalog.brand,
                product_catalog.unit,
                product_catalog.standard_box,
                product_catalog.controls_lot,
                product_catalog.ms_registration,
                product_catalog.reference_code,
                product_catalog.therapeutic_class_code,
                product_catalog.height,
                product_catalog.width,
                product_catalog.length,
                product_catalog.category_code,
                product_catalog.active
            FROM product_catalog
            WHERE product_catalog.active = 1
            ORDER BY
                product_catalog.ean ASC,
                product_catalog.branch ASC,
                product_catalog.code ASC
        `)
        .all();
}


function getCatalogVersion() {
    const database = getDatabase();

    const catalog = database
        .prepare(`
            SELECT COUNT(*) AS total, MAX(updated_at) AS last_update
            FROM product_catalog
            WHERE active = 1
        `)
        .get();

    const curve = database
        .prepare(`
            SELECT COUNT(*) AS total, MAX(updated_at) AS last_update
            FROM product_purchase_curve
        `)
        .get();

    return [
        catalog.total,
        catalog.last_update,
        curve.total,
        curve.last_update
    ].join("|");
}


function getDistinctValues(field) {
    if (!ALLOWED_FILTER_FIELDS.includes(field)) {
        throw new Error(
            `Campo de filtro nao permitido: ${field}`
        );
    }



    const database = getDatabase();



    return database
        .prepare(`
            SELECT DISTINCT "${field}" AS value
            FROM product_catalog
            WHERE active = 1
              AND "${field}" IS NOT NULL
              AND TRIM(CAST("${field}" AS TEXT)) <> ''
            ORDER BY "${field}" ASC
            LIMIT ?
        `)
        .all(MAX_FILTER_VALUES)
        .map((row) => row.value);
}


module.exports = {
    getActiveProducts,
    getCatalogVersion,
    getDistinctValues,
    ALLOWED_FILTER_FIELDS
};
