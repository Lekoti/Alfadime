-- Migration 042: normaliza cod_prod nulo e remove duplicatas antes do indice unico

UPDATE product_purchase_curve
SET cod_prod = ''
WHERE cod_prod IS NULL OR TRIM(cod_prod) = '';

DELETE FROM product_purchase_curve
WHERE rowid NOT IN (
    SELECT MIN(rowid)
    FROM product_purchase_curve
    GROUP BY product_id, empresa, cod_prod
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_product_purchase_curve_product_empresa_cod
    ON product_purchase_curve(product_id, empresa, cod_prod);
