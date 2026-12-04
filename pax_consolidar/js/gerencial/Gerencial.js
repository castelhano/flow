// ============================================================
// Gerencial.js — Página Gerencial: cumprimento de viagens do mês
//
// Mostra, para as empresas com gerencial: true (settings → empresas):
//   - o mês consolidado (indicadores e uma linha por empresa);
//   - a evolução diária do cumprimento (gráfico, uma linha por empresa);
//   - o dia a dia de uma empresa ou do consolidado (tabela).
// O mês é o que se busca; o período (início–fim, dentro do mês) é um
// recorte dos resumos já carregados: mudar o período só recalcula, sem
// consultar o serviço. Serve para ver parciais e deixar de fora os dias
// que os operadores ainda não revisaram.
// Os números vêm de GerencialDados; aqui só tela.
// ============================================================

const Gerencial = {

    // Paleta categórica (tema escuro, validada para daltonismo na ordem):
    // a cor segue a empresa pela posição no cadastro, nunca pelo ranking.
    CORES: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
    SEMANA: ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"],
    TIPOS:  { util: "dia útil", sab: "sábado", dom: "domingo" },
    // Seções da visão "Dia tipo", pelo dia da semana do calendário
    // (feriado em dia útil fica em dias úteis, com a observação "programação de domingo")
    SECOES: [["util", "Dias úteis"], ["sab", "Sábados"], ["dom", "Domingos"]],

    empresas: [],        // [{ nome, abbr, nomeCompleto, cor }]
    dados:    null,      // resultado de GerencialDados.carregarMes
    linhas:   null,      // { [nome|"*"]: [{ data, c (derivado) | null, alertas }] }
    selecao:  "*",       // empresa da tabela dia a dia ("*" = consolidado)
    recorte:  null,      // { ini, fim } em AAAA-MM-DD, dentro do mês carregado
    visao:    localStorage.getItem("gerencial.visao") === "tipo" ? "tipo" : "corrido",
                         // tabela dia a dia: "corrido" (dia após dia) | "tipo" (úteis, sábados, domingos)
    carregando: false,


    // ==========================================================
    // INÍCIO
    // ==========================================================

    iniciar() {
        this.empresas = GerencialDados.empresas().slice(0, this.CORES.length)
            .map((e, i) => ({ ...e, cor: this.CORES[i] }));

        const campo = document.getElementById("gr-mes");
        const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
        campo.max = GerencialDados._iso(ontem).slice(0, 7);
        campo.value = this._mesDaUrl() || this._mesPadrao();
        campo.addEventListener("change", () => { this._recorteUrl = null; this.carregar(); });
        this._recorteUrl = this._recorteDaUrl();
        for (const id of ["gr-ini", "gr-fim"]) {
            document.getElementById(id).addEventListener("change", e => this._mudarRecorte(id, e.target.value));
        }
        document.getElementById("gr-mes-inteiro").addEventListener("click", () => {
            const d = this.dados.dias;
            this._aplicarRecorte(d[0].data, d[d.length - 1].data);
        });
        document.getElementById("gr-atualizar").addEventListener("click", () => this.carregar());
        document.getElementById("gr-csv").addEventListener("click", () => this.exportarCsv());
        document.querySelectorAll("#gr-visao button").forEach(b => b.addEventListener("click", () => {
            this.visao = b.dataset.visao;
            localStorage.setItem("gerencial.visao", this.visao);
            this._renderDias();
        }));

        let t;
        window.addEventListener("resize", () => {
            clearTimeout(t);
            t = setTimeout(() => this.linhas && this._renderGrafico(), 150);
        });

        if (!this.empresas.length) {
            return this._status(`Nenhuma empresa marcada com <b>gerencial: true</b> em settings.js → empresas.`, "erro");
        }
        this.carregar();
    },

    // ?mes=AAAA-MM vindo do botão da página principal
    _mesDaUrl() {
        const m = new URLSearchParams(location.search).get("mes");
        return /^\d{4}-\d{2}$/.test(m || "") ? m : null;
    },

    // ?ini=AAAA-MM-DD&fim=AAAA-MM-DD (só vale se cair no mês carregado)
    _recorteDaUrl() {
        const q = new URLSearchParams(location.search);
        const ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
        return ok(q.get("ini")) && ok(q.get("fim")) ? { ini: q.get("ini"), fim: q.get("fim") } : null;
    },

    // Mês de ontem; nos primeiros 5 dias do mês, o mês anterior (fechado)
    _mesPadrao() {
        const d = new Date();
        d.setDate(d.getDate() <= 5 ? 0 : d.getDate() - 1);
        return GerencialDados._iso(d).slice(0, 7);
    },


    // ==========================================================
    // CARREGAR
    // ==========================================================

    async carregar() {
        const mes = document.getElementById("gr-mes").value;
        if (!mes || this.carregando) return;
        this.carregando = true;
        document.getElementById("gr-atualizar").disabled = true;
        document.getElementById("gr-conteudo").classList.add("gr-esmaecido");

        try {
            this._status(`Consultando o serviço...`);
            this.dados = await GerencialDados.carregarMes(mes, p => {
                const pct = p.total ? Math.round(p.feitos / p.total * 100) : 100;
                this._status(
                    `Carregando ${this._nomeMes(mes)}: ${p.feitos} de ${p.total} dias` +
                    (p.dia ? ` <span class="gr-fraco">(${Cittati.isoParaBR(p.dia)})</span>` : "") +
                    `<div class="gr-progresso"><div style="width:${pct}%"></div></div>` +
                    `<div class="gr-fraco">O primeiro acesso do dia consulta o BI dia a dia (~3 s por dia). Depois fica guardado neste computador.</div>`);
            });
            this._montarLinhas();
            const dias = this.dados.dias;
            const u = this._recorteUrl;
            this._recorteUrl = null;
            if (!dias.length) throw new Error(`${this._nomeMes(mes)} ainda não tem dias para mostrar.`);
            const dentro = v => v >= dias[0].data && v <= dias[dias.length - 1].data;
            if (u && dentro(u.ini) && dentro(u.fim) && u.ini <= u.fim) this._aplicarRecorte(u.ini, u.fim);
            else this._aplicarRecorte(dias[0].data, dias[dias.length - 1].data);
        } catch (err) {
            this._status(this._esc(err.message).replace(/\n/g, "<br>"), "erro");
        } finally {
            this.carregando = false;
            document.getElementById("gr-atualizar").disabled = false;
            document.getElementById("gr-conteudo").classList.remove("gr-esmaecido");
        }
    },

    // Série diária por empresa e consolidada, com os alertas de cada dia
    _montarLinhas() {
        const pct  = APP_CONFIG.gerencial.planejadoForaPadraoPct;
        const dias = this.dados.dias;
        const linhas = {};

        for (const e of this.empresas) {
            const serie = dias.map(d => {
                const r = d.situacao === "ok" ? d.resumo[e.nome] : null;
                return { data: d.data, situacao: d.situacao,
                         c: r && r.planejadas > 0 ? GerencialDados.derivar(r) : null, alertas: [] };
            });

            // Mediana do planejado por tipo de dia; um dia fora de todas = fora do padrão
            const porTipo = {};
            for (const s of serie) if (s.c) (porTipo[this._tipo(s.data)] ||= []).push(s.c.planejadas);
            const medianas = Object.fromEntries(Object.entries(porTipo).map(([t, v]) => [t, this._mediana(v)]));

            for (const s of serie) {
                if (!s.c) continue;
                const perto = Object.keys(medianas)
                    .filter(t => Math.abs(s.c.planejadas - medianas[t]) / medianas[t] * 100 <= pct);
                const tipo = this._tipo(s.data);
                if (!perto.length) {
                    const ref = medianas[tipo] ?? Object.values(medianas)[0];
                    s.alertas.push({ nivel: "aviso", abbr: e.abbr,
                        texto: `planejado fora do padrão`,
                        dica: `${this._n(s.c.planejadas)} planejadas; a mediana de ${this.TIPOS[tipo]} é ${this._n(ref)}. Programação carregada errada ou dia incompleto no BI?` });
                } else if (!perto.includes(tipo)) {
                    s.alertas.push({ nivel: "info", abbr: e.abbr,
                        texto: `programação de ${this.TIPOS[perto[0]]}`,
                        dica: `${this._n(s.c.planejadas)} planejadas, perto da mediana de ${this.TIPOS[perto[0]]} (${this._n(medianas[perto[0]])}). Feriado?` });
                }
            }
            linhas[e.nome] = serie;
        }

        // Consolidado: soma das empresas com dados no dia
        linhas["*"] = dias.map((d, i) => {
            const partes = this.empresas.map(e => linhas[e.nome][i]);
            const com    = partes.filter(s => s.c);
            const faltam = this.empresas.filter((e, k) => d.situacao === "ok" && !partes[k].c).map(e => e.abbr);
            const alertas = partes.flatMap(s => s.alertas);
            if (faltam.length) alertas.unshift({ nivel: "aviso", abbr: faltam.join(", "), texto: "sem dados", dica: `Sem viagens no BI: ${faltam.join(", ")}` });
            return { data: d.data, situacao: d.situacao, alertas,
                     c: com.length ? GerencialDados.somar(com.map(s => s.c)) : null };
        });

        this.linhas = linhas;
    },


    // ==========================================================
    // PERÍODO (recorte dentro do mês, sem nova consulta)
    // ==========================================================

    _mudarRecorte(id, valor) {
        if (!this.dados || !valor) return;
        let { ini, fim } = this.recorte;
        if (id === "gr-ini") { ini = valor; if (ini > fim) fim = ini; }
        else                 { fim = valor; if (fim < ini) ini = fim; }
        this._aplicarRecorte(ini, fim);
    },

    _aplicarRecorte(ini, fim) {
        const dias = this.dados.dias;
        const min = dias[0].data, max = dias[dias.length - 1].data;
        ini = ini < min ? min : ini > max ? max : ini;
        fim = fim < min ? min : fim > max ? max : fim;
        this.recorte = { ini, fim };

        for (const [id, v] of [["gr-ini", ini], ["gr-fim", fim]]) {
            const el = document.getElementById(id);
            el.min = min; el.max = max; el.value = v; el.disabled = false;
        }
        const inteiro = ini === min && fim === max;
        document.getElementById("gr-mes-inteiro").classList.toggle("hidden", inteiro);
        try {
            history.replaceState(null, "", `?mes=${this.dados.mes}` + (inteiro ? "" : `&ini=${ini}&fim=${fim}`));
        } catch { /* file:// em alguns navegadores */ }
        this._render();
    },

    // Série de uma empresa (ou "*") só com os dias do período
    _serie(nome) {
        const { ini, fim } = this.recorte;
        return this.linhas[nome].filter(s => s.data >= ini && s.data <= fim);
    },


    // ==========================================================
    // RENDER
    // ==========================================================

    _render() {
        const { biAtualizadoEm, mes } = this.dados;
        const { ini, fim } = this.recorte;
        const dias = this.dados.dias.filter(d => d.data >= ini && d.data <= fim);
        const todos = this.dados.dias;
        const parcial = ini !== todos[0].data || fim !== todos[todos.length - 1].data;
        const ok     = dias.filter(d => d.situacao === "ok").length;
        const semDados = dias.filter(d => d.situacao === "sem_dados").map(d => d.data.slice(8));
        const erros  = dias.filter(d => d.situacao === "erro");

        let st = `<b>${this._nomeMes(mes)}</b>` +
                 (parcial ? ` · período de <b>${Cittati.isoParaBR(ini).slice(0, 5)}</b> a <b>${Cittati.isoParaBR(fim).slice(0, 5)}</b>`
                          : todos.length < this._diasNoMes(mes) ? ` (mês em andamento)` : "") +
                 ` · ${ok} de ${dias.length} dias com dados` +
                 ` · BI atualizado em ${this._fmtData(biAtualizadoEm)}`;
        if (semDados.length) st += `<br><span class="gr-fraco">Sem dados no BI: dia${semDados.length > 1 ? "s" : ""} ${semDados.join(", ")}.</span>`;
        if (erros.length)    st += `<br><span style="color:var(--danger)">Erro ao buscar ${erros.length} dia(s): ` +
                                   erros.map(d => `${d.data.slice(8)} (${this._esc(d.erro)})`).join("; ") + `. Clique em Atualizar para tentar de novo.</span>`;
        this._status(st, erros.length ? "aviso" : "");

        document.getElementById("gr-conteudo").classList.remove("hidden");
        this._renderKpis();
        this._renderMes();
        this._renderGrafico();
        this._renderChips();
        this._renderDias();
        if (window.lucide) lucide.createIcons();
    },

    _totalMes(nome) {
        return GerencialDados.somar(this._serie(nome).map(s => s.c));
    },

    _renderKpis() {
        const t = this._totalMes("*");
        const tile = (rotulo, valor, sub = "", hero = false) => `
            <div class="gr-kpi${hero ? " gr-kpi-hero" : ""}">
                <span class="gr-kpi-rotulo">${rotulo}</span>
                <span class="gr-kpi-valor">${valor}</span>
                <span class="gr-kpi-sub">${sub}</span>
            </div>`;
        document.getElementById("gr-kpis").innerHTML =
            tile("Cumprimento", this._pct(t.cumprimento), `${this.empresas.length} empresas · realizadas ÷ planejadas`, true) +
            tile("Planejadas", this._n(t.planejadas), t.extras ? `+ ${this._n(t.extras)} extras (fora da conta)` : "viagens previstas") +
            tile("Realizadas", this._n(t.cumpridas), `${this._n(t.realizadas)} GPS + ${this._n(t.editadas)} editadas`) +
            tile("Omissões", this._n(t.omissoes),
                 `<span class="${t.omissoesSemMotivo ? "gr-alerta" : ""}">${this._n(t.omissoesSemMotivo)} sem motivo</span> · ${this._n(t.omissoesComMotivo)} com motivo`) +
            tile("Editadas", this._pct(t.pctEditadas), `${this._n(t.editadas)} das realizadas · ${this._n(t.editadasSemGps)} sem registro GPS`);
    },

    _renderMes() {
        const totais = this.empresas.map(e => ({ e, t: this._totalMes(e.nome),
            dias: this._serie(e.nome).filter(s => s.c).length }));
        const geral  = this._totalMes("*");
        const nDias  = this._serie("*").length;

        const linha = (rotulo, t, dias, total = false) => `
            <tr class="${total ? "gr-total" : ""}">
                <td>${rotulo}</td>
                <td class="num${dias < nDias && !total ? " gr-alerta" : ""}">${total ? "" : `${dias}/${nDias}`}</td>
                <td class="num">${this._n(t.planejadas)}</td>
                <td class="num">${this._n(t.cumpridas)}</td>
                <td class="num gr-destaque">${this._pct(t.cumprimento)}</td>
                <td class="num">${this._pct(t.cumprimentoGps)}</td>
                <td class="num">${this._n(t.omissoes)}</td>
                <td class="num">${geral.omissoes ? this._pct(t.omissoes / geral.omissoes * 100, 1) : "–"}</td>
                <td class="num">${this._n(t.omissoesComMotivo)}</td>
                <td class="num${t.omissoesSemMotivo ? " gr-alerta" : ""}">${this._n(t.omissoesSemMotivo)}</td>
                <td class="num">${this._n(t.editadas)}</td>
                <td class="num">${this._pct(t.pctEditadas)}</td>
                <td class="num">${this._n(t.editadasSemGps)}</td>
            </tr>`;

        document.getElementById("gr-mes-tabela").innerHTML = `
            <table class="gr-tabela">
                <thead>
                    <tr class="gr-grupo">
                        <th></th><th></th><th colspan="4">Viagens</th><th colspan="4">Omissões</th><th colspan="3">Editadas (#)</th>
                    </tr>
                    <tr>
                        <th>Empresa</th><th class="num" title="Dias do período em que a empresa tem viagens no BI ÷ dias do período. Abaixo do total: faltam dias no BI (planejadas e realizadas desses dias não entram).">Dias c/ dados</th>
                        <th class="num">Planejadas</th><th class="num" title="Registradas pelo GPS + editadas">Realizadas</th><th class="num">Cumprimento</th><th class="num" title="Só as registradas pelo GPS ÷ planejadas, sem as editadas #01–#04: o cumprimento como está no sistema">Cumpr. GPS</th>
                        <th class="num">Total</th><th class="num" title="Parte das omissões de todas as empresas">Partic.</th>
                        <th class="num" title="Não realizada com motivo da empresa">Com motivo</th><th class="num" title="Não realizada sem motivo lançado: ainda não tratada">Sem motivo</th>
                        <th class="num">Qtde</th><th class="num" title="Editadas ÷ realizadas">% realiz.</th><th class="num" title="Motivo # sem nenhum horário real no GPS">Sem GPS</th>
                    </tr>
                </thead>
                <tbody>
                    ${totais.map(({ e, t, dias }) => linha(`<span class="gr-ponto" style="background:${e.cor}"></span>${this._esc(e.nomeCompleto)}`, t, dias)).join("")}
                    ${linha("Total", geral, 0, true)}
                </tbody>
            </table>`;
    },

    _renderChips() {
        const chip = (id, rotulo, cor) => `
            <button class="gr-chip${this.selecao === id ? " ativo" : ""}" data-id="${this._esc(id)}">
                ${cor ? `<span class="gr-ponto" style="background:${cor}"></span>` : ""}${this._esc(rotulo)}
            </button>`;
        const el = document.getElementById("gr-chips");
        el.innerHTML = chip("*", "Consolidado") + this.empresas.map(e => chip(e.nome, e.nomeCompleto, e.cor)).join("");
        el.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
            this.selecao = b.dataset.id;
            this._renderChips();
            this._renderDias();
        }));
    },

    _renderDias() {
        const serie = this._serie(this.selecao);
        const total = GerencialDados.somar(serie.map(s => s.c));
        const consolidado = this.selecao === "*";

        const linhaDia = s => {
            const dia = `${s.data.slice(8)} ${this.SEMANA[this._date(s.data).getDay()]}`;
            const alertas = s.alertas.map(a =>
                `<span class="gr-tag gr-tag-${a.nivel}" title="${this._esc(a.dica)}">${consolidado ? `${this._esc(a.abbr)}: ` : ""}${this._esc(a.texto)}</span>`).join("");
            if (!s.c) {
                const motivo = s.situacao === "erro" ? "erro ao buscar" : "sem dados no BI";
                return `<tr class="gr-vazio"><td>${dia}</td><td colspan="10">${motivo}</td><td class="gr-obs">${alertas}</td></tr>`;
            }
            const c = s.c;
            return `<tr>
                <td>${dia}</td>
                <td class="num">${this._n(c.planejadas)}</td>
                <td class="num">${this._n(c.cumpridas)}</td>
                <td class="num gr-destaque">${this._pct(c.cumprimento)}</td>
                <td class="num">${this._pct(c.cumprimentoGps)}</td>
                <td class="num">${this._n(c.omissoes)}</td>
                <td class="num">${this._n(c.omissoesComMotivo)}</td>
                <td class="num${c.omissoesSemMotivo ? " gr-alerta" : ""}">${this._n(c.omissoesSemMotivo)}</td>
                <td class="num">${this._n(c.editadas)}</td>
                <td class="num">${this._pct(c.pctEditadas)}</td>
                <td class="num">${this._n(c.editadasSemGps)}</td>
                <td class="gr-obs">${alertas}</td>
            </tr>`;
        };

        const linhaTotal = (rotulo, t, classe) => `
            <tr class="${classe}">
                <td>${rotulo}</td>
                <td class="num">${this._n(t.planejadas)}</td>
                <td class="num">${this._n(t.cumpridas)}</td>
                <td class="num gr-destaque">${this._pct(t.cumprimento)}</td>
                <td class="num">${this._pct(t.cumprimentoGps)}</td>
                <td class="num">${this._n(t.omissoes)}</td>
                <td class="num">${this._n(t.omissoesComMotivo)}</td>
                <td class="num">${this._n(t.omissoesSemMotivo)}</td>
                <td class="num">${this._n(t.editadas)}</td>
                <td class="num">${this._pct(t.pctEditadas)}</td>
                <td class="num">${this._n(t.editadasSemGps)}</td>
                <td></td>
            </tr>`;

        let corpo;
        if (this.visao === "tipo") {
            corpo = this.SECOES.map(([tipo, titulo]) => {
                const dias = serie.filter(s => this._tipo(s.data) === tipo);
                if (!dias.length) return "";
                const comDados = dias.filter(s => s.c).length;
                return `<tr class="gr-secao-tit"><td colspan="12">${titulo}
                            <span>${comDados} dia${comDados === 1 ? "" : "s"} com dados${comDados < dias.length ? ` de ${dias.length}` : ""}</span></td></tr>` +
                       dias.map(linhaDia).join("") +
                       linhaTotal(`Subtotal`, GerencialDados.somar(dias.map(s => s.c)), "gr-subtotal");
            }).join("");
        } else {
            corpo = serie.map(linhaDia).join("");
        }
        corpo += linhaTotal("Total", total, "gr-total");

        document.querySelectorAll("#gr-visao button").forEach(b => b.classList.toggle("ativo", b.dataset.visao === this.visao));

        document.getElementById("gr-dias-tabela").innerHTML = `
            <table class="gr-tabela">
                <thead>
                    <tr class="gr-grupo">
                        <th></th><th colspan="4">Viagens</th><th colspan="3">Omissões</th><th colspan="3">Editadas (#)</th><th></th>
                    </tr>
                    <tr>
                        <th>Dia</th>
                        <th class="num">Planejadas</th><th class="num">Realizadas</th><th class="num">Cumprimento</th><th class="num" title="Só as registradas pelo GPS ÷ planejadas, sem as editadas #01–#04: o cumprimento como está no sistema">Cumpr. GPS</th>
                        <th class="num">Total</th><th class="num">Com motivo</th><th class="num">Sem motivo</th>
                        <th class="num">Qtde</th><th class="num">% realiz.</th><th class="num">Sem GPS</th>
                        <th>Observação</th>
                    </tr>
                </thead>
                <tbody>${corpo}
                </tbody>
            </table>`;
    },


    // ==========================================================
    // GRÁFICO — cumprimento diário, uma linha por empresa
    // ==========================================================

    _renderGrafico() {
        const box = document.getElementById("gr-grafico");
        const mes = this.dados.mes;
        const d0 = +this.recorte.ini.slice(8), d1 = +this.recorte.fim.slice(8);

        document.getElementById("gr-legenda").innerHTML = this.empresas.map(e =>
            `<span><span class="gr-traco" style="background:${e.cor}"></span>${this._esc(e.nomeCompleto)}</span>`).join("");

        const series = this.empresas.map(e => ({
            e,
            pontos: this._serie(e.nome).map(s => ({ dia: +s.data.slice(8), v: s.c ? s.c.cumprimento : null, s }))
        }));
        const valores = series.flatMap(x => x.pontos.map(p => p.v)).filter(v => v !== null);
        if (!valores.length) { box.innerHTML = `<div class="gr-fraco" style="padding:40px;text-align:center;">Sem dados no mês.</div>`; return; }

        // Eixo Y: de um piso redondo abaixo do menor valor até 100
        const minV = Math.min(...valores);
        const passo = 100 - minV <= 8 ? 1 : 100 - minV <= 20 ? 5 : 10;
        const lo = Math.max(0, Math.floor((minV - passo * .3) / passo) * passo);
        const hi = 100;

        const W = Math.max(480, box.clientWidth), H = 300;
        const m = { l: 46, r: 70, t: 14, b: 30 };
        const x = d => m.l + (d - d0) / Math.max(1, d1 - d0) * (W - m.l - m.r);
        const y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);

        let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumprimento diário por empresa">`;

        // Grade e eixos
        for (let v = lo; v <= hi + 1e-9; v += passo) {
            svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="gr-grade"/>` +
                   `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" class="gr-eixo">${v}%</text>`;
        }
        for (let d = d0; d <= d1; d++) {
            const fds = [0, 6].includes(this._date(`${mes}-${String(d).padStart(2, "0")}`).getDay());
            svg += `<text x="${x(d)}" y="${H - m.b + 18}" text-anchor="middle" class="gr-eixo${fds ? " gr-fds" : ""}">${String(d).padStart(2, "0")}</text>`;
        }

        // Linhas (quebradas nos dias sem dado); ponto isolado vira marcador
        const fimDe = [];
        for (const { e, pontos } of series) {
            let caminho = "", aberto = false;
            pontos.forEach((p, i) => {
                if (p.v === null) { aberto = false; return; }
                caminho += `${aberto ? "L" : "M"}${x(p.dia).toFixed(1)},${y(p.v).toFixed(1)}`;
                const isolado = !aberto && (pontos[i + 1]?.v ?? null) === null;
                if (isolado) svg += `<circle cx="${x(p.dia)}" cy="${y(p.v)}" r="3" fill="${e.cor}"/>`;
                aberto = true;
            });
            svg += `<path d="${caminho}" fill="none" stroke="${e.cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
            const ultimo = [...pontos].reverse().find(p => p.v !== null);
            if (ultimo) fimDe.push({ e, x: x(ultimo.dia), y: y(ultimo.v) });
        }

        // Rótulos diretos no fim de cada linha, afastados para não se sobrepor
        fimDe.sort((a, b) => a.y - b.y);
        for (let i = 1; i < fimDe.length; i++) fimDe[i].ly = Math.max(fimDe[i].y, (fimDe[i - 1].ly ?? fimDe[i - 1].y) + 13);
        fimDe[0] && (fimDe[0].ly = fimDe[0].y);
        for (const f of fimDe) {
            svg += `<text x="${W - m.r + 8}" y="${f.ly + 4}" class="gr-rotulo">${this._esc(f.e.abbr)}</text>`;
        }

        // Camada de hover
        svg += `<g id="gr-hover" style="display:none"><line class="gr-cruz" y1="${m.t}" y2="${H - m.b}"/></g>`;
        svg += `<rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent" id="gr-alvo"/>`;
        svg += `</svg><div id="gr-tip" class="gr-tip hidden"></div>`;
        box.innerHTML = svg;

        const alvo = document.getElementById("gr-alvo");
        const g    = document.getElementById("gr-hover");
        const tip  = document.getElementById("gr-tip");
        const mostrar = ev => {
            const r   = alvo.getBoundingClientRect();
            const dia = Math.min(d1, Math.max(d0, d0 + Math.round((ev.clientX - r.left) / r.width * (d1 - d0))));
            const cx  = x(dia);
            g.style.display = "";
            g.querySelector("line").setAttribute("x1", cx);
            g.querySelector("line").setAttribute("x2", cx);
            g.querySelectorAll("circle").forEach(c => c.remove());

            const iso = `${mes}-${String(dia).padStart(2, "0")}`;
            let linhasTip = "";
            for (const { e, pontos } of series) {
                const p = pontos.find(q => q.dia === dia);
                if (p && p.v !== null) {
                    g.insertAdjacentHTML("beforeend",
                        `<circle cx="${cx}" cy="${y(p.v)}" r="4" fill="${e.cor}" stroke="var(--bg-2)" stroke-width="2"/>`);
                }
                linhasTip += `<div class="gr-tip-linha"><span class="gr-ponto" style="background:${e.cor}"></span>
                    <span>${this._esc(e.abbr)}</span><b>${p && p.v !== null ? this._pct(p.v) : "–"}</b>
                    <span class="gr-fraco">${p?.s.c ? `${this._n(p.s.c.omissoes)} omis.` : "sem dados"}</span></div>`;
            }
            tip.innerHTML = `<div class="gr-tip-titulo">${Cittati.isoParaBR(iso)} · ${this.SEMANA[this._date(iso).getDay()]}</div>${linhasTip}`;
            tip.classList.remove("hidden");
            const esquerda = cx > W / 2;
            tip.style.left = esquerda ? "" : `${cx + 14}px`;
            tip.style.right = esquerda ? `${W - cx + 14}px` : "";
            tip.style.top = `${m.t}px`;
        };
        alvo.addEventListener("mousemove", mostrar);
        alvo.addEventListener("mouseleave", () => { g.style.display = "none"; tip.classList.add("hidden"); });
    },


    // ==========================================================
    // EXPORTAR
    // ==========================================================

    exportarCsv() {
        if (!this.linhas) return;
        const num = v => v === null || v === undefined ? "" : String(Math.round(v * 100) / 100).replace(".", ",");
        const cab = ["Data", "Empresa", "Planejadas", "Realizadas GPS", "Editadas", "Editadas sem GPS",
                     "Realizadas (GPS + editadas)", "Cumprimento %", "Cumprimento GPS %", "Omissões com motivo", "Omissões sem motivo",
                     "Omissões", "Editadas % das realizadas", "Observação"];
        const linhas = [cab];
        const alvos = [...this.empresas.map(e => [e.nome, e.nomeCompleto]), ["*", "Consolidado"]];
        for (const [nome, rotulo] of alvos) {
            for (const s of this._serie(nome)) {
                const c = s.c;
                linhas.push([Cittati.isoParaBR(s.data), rotulo,
                    c?.planejadas, c?.realizadas, c?.editadas, c?.editadasSemGps, c?.cumpridas, num(c?.cumprimento), num(c?.cumprimentoGps),
                    c?.omissoesComMotivo, c?.omissoesSemMotivo, c?.omissoes, num(c?.pctEditadas),
                    c ? s.alertas.map(a => `${a.abbr}: ${a.texto}`).join(" | ") : "sem dados"]);
            }
        }
        const csv = "﻿" + linhas.map(l => l.map(v => {
            const t = v === null || v === undefined ? "" : String(v);
            return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
        }).join(";")).join("\r\n");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const { ini, fim } = this.recorte;
        a.download = `gerencial_cumprimento_${ini.replace(/-/g, "")}_${fim.replace(/-/g, "")}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },


    // ==========================================================
    // AUXILIARES
    // ==========================================================

    _status(html, tipo = "") {
        const el = document.getElementById("gr-status");
        el.className = `gr-status${tipo ? " gr-status-" + tipo : ""}`;
        el.innerHTML = html;
    },

    _tipo(iso) {
        const d = this._date(iso).getDay();
        return d === 0 ? "dom" : d === 6 ? "sab" : "util";
    },

    _mediana(v) {
        const s = [...v].sort((a, b) => a - b), k = Math.floor(s.length / 2);
        return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
    },

    _date(iso) { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d); },
    _diasNoMes(mes) { const [a, m] = mes.split("-").map(Number); return new Date(a, m, 0).getDate(); },
    _nomeMes(mes) {
        const s = this._date(`${mes}-01`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
        return s.charAt(0).toUpperCase() + s.slice(1);
    },
    _fmtData(iso) {
        if (!iso) return "–";
        const d = new Date(iso);
        return isNaN(d) ? iso : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    },
    _n(v)  { return v === null || v === undefined ? "–" : Math.round(v).toLocaleString("pt-BR"); },
    _pct(v, casas = 2) {
        return v === null || v === undefined || isNaN(v) ? "–"
            : v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }) + "%";
    },
    _esc(s) {
        return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }
};
