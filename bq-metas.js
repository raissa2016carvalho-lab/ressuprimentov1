/* bq-metas.js — metas das abas de indicadores gravadas no banco (tabela indicadores_metas), valendo para todos.
 * Uso: const M = BQMetas('compras', 'compras_ind_meta', () => render());
 *   M.get()        → { chave: valor, ... } (cópia)
 *   M.set(k, v)    → grava a meta (v '' = sem meta)
 *   M.pode()       → true se o usuário tem acesso "editar" no painel
 * Grava com o login do painel (bq-acesso.js expõe o cliente em BQ_ACESSO.cli). Quem só tem "ver" consulta, mas não altera.
 * A última leitura do banco fica guardada no navegador (mesma chave antiga) só para a tela abrir já com as metas.
 * Na primeira vez, as metas que estavam salvas só neste computador e ainda não existem no banco são levadas para o banco.
 */
(function () {
  window.BQMetas = function (painel, chaveLocal, aoMudar) {
    var vals = {}, carregou = false, mudou = aoMudar || function () {};
    try { vals = JSON.parse(localStorage.getItem(chaveLocal) || '{}') || {}; } catch (e) { vals = {}; }
    var locais = Object.assign({}, vals);
    function guarda() { try { localStorage.setItem(chaveLocal, JSON.stringify(vals)); } catch (e) { /* segue */ } }
    function cli() { return window.BQ_ACESSO && window.BQ_ACESSO.cli; }
    function pode() { return !!(window.BQ_ACESSO && window.BQ_ACESSO.nivel === 'editar'); }

    async function carregar() {
      var c = cli(); if (!c) return;
      var r = await c.from('indicadores_metas').select('chave,valor').eq('painel', painel);
      if (r.error) { console.warn('metas: ' + r.error.message); return; }
      var banco = {};
      (r.data || []).forEach(function (x) { banco[x.chave] = x.valor == null ? null : Number(x.valor); });
      // metas antigas, salvas só neste computador, que o banco ainda não tem
      var levar = Object.keys(locais).filter(function (k) { return !(k in banco) && locais[k] != null && !isNaN(locais[k]); });
      if (levar.length && pode()) {
        var w = await c.from('indicadores_metas').upsert(levar.map(function (k) { return { painel: painel, chave: k, valor: locais[k] }; }));
        if (!w.error) levar.forEach(function (k) { banco[k] = Number(locais[k]); });
      }
      vals = banco; carregou = true; guarda(); mudou();
    }

    async function set(k, v) {
      var n = v === '' || v == null ? null : Number(String(v).replace(',', '.'));
      if (n != null && isNaN(n)) { alert('Meta inválida.'); mudou(); return; }
      var c = cli();
      if (!c || !carregou) { alert('Ainda carregando as metas do banco. Tente de novo em instantes.'); mudou(); return; }
      if (!pode()) { alert('Você tem acesso somente para visualização neste painel. A meta não foi alterada.'); mudou(); return; }
      var antes = vals[k];
      vals[k] = n; guarda(); mudou();
      var r = await c.from('indicadores_metas').upsert({ painel: painel, chave: k, valor: n });
      if (r.error) {
        vals[k] = antes; guarda(); mudou();
        alert('Não consegui gravar a meta no banco: ' + r.error.message);
      }
    }

    if (window.BQ_ACESSO && window.BQ_ACESSO.cli) carregar();
    document.addEventListener('bq-acesso-ok', function () { carregar(); });
    return { get: function () { return Object.assign({}, vals); }, set: set, pode: pode, carregou: function () { return carregou; } };
  };
})();
