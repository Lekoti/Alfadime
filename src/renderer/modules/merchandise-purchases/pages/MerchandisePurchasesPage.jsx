/* Pagina atualizada: Favoritos, Exportar Excel e Colunas movidos para a barra de abas.

Substituir o bloco atual:

<nav className="mp-dashboard-tabs" aria-label="Abas de compras">
    {TABS.map(...)}
</nav>

Por:

<div className="mp-dashboard-bar">
    <nav className="mp-dashboard-tabs" aria-label="Abas de compras">
        {TABS.map(([key,title])=>(
            <button key={key} type="button" className={tab===key?"active":""} aria-current={tab===key?"page":undefined} onClick={()=>setInterfaceField("tab",key)}>{title}</button>
        ))}
    </nav>

    <div className="mp-dashboard-actions">
        <MerchandiseFavorites
            favorites={favorites}
            disabled={loading||policyLoading}
            onSave={handleSaveFavorite}
            onApply={handleApplyFavorite}
            onDelete={handleDeleteFavorite}
        />

        <button className="mp-action-button" disabled={!allRows.length||exporting||loading||policyLoading} onClick={()=>setExportOpen(true)} title="Escolha exportação completa ou conforme a visualização atual.">
            {exporting?"Exportando...":"Exportar Excel"}
        </button>

        <MerchandiseColumnSelector columns={columns} preferences={preferences} onToggle={toggleColumn} onReorder={reorderColumn}/>
    </div>
</div>

E remover Favoritos, Exportar Excel e MerchandiseColumnSelector do cabeçalho da tabela (.mp-card-header). */