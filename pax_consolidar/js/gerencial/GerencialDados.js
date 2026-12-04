// ============================================================
// GerencialDados.js — Cumprimento de viagens do mês (GPS Cittati)
//
// Busca no serviço flow-api as viagens de cada dia do mês e reduz cada
// dia a contagens por empresa (só as com gerencial: true no cadastro).
// O resumo de cada dia fica guardado neste computador (localStorage)
// junto com o biAtualizadoEm da resposta: enquanto o BI não atualizar,
// abrir o mês de novo não baixa nada. Depois da atualização (de
// madrugada) tudo é buscado de novo, porque o operador pode ter
// corrigido viagens de qualquer dia na Cittati.
//
// Regras (as mesmas do pax_consolidar, settings → fontes.cittati):
//   planejada  = viagem que não é extra
//   realizada  = viagemRealizada "Sim"
//   editada    = não realizada com um dos motivos # (motivosRealizada):
//                o operador diz que rodou → conta como cumprida
//   omissão    = não realizada sem motivo #; separada em com motivo
//                (justificada pela empresa) e sem motivo (não tratada)
//   cumprimento = (realizadas + editadas) / planejadas
//   cumprimentoGps = realizadas / planejadas (só o GPS, sem as editadas)
//
// Não conhece a tela.
// ============================================================

const GerencialDados = {

    // Mude quando mudar a regra de contagem: invalida os resumos guardados
    VERSAO: 1,
    PREFIXO: "gerencial.dia.",

    // Empresas da página, na ordem do cadastro: [{ nome, abbr, nomeCompleto }]
    empresas() {
        return Object.values(APP_CONFIG.empresas)
            .filter(e => e.gerencial)
            .map(e => ({ nome: e.nome, abbr: e.abbr, nomeCompleto: e.nomeCompleto }));
    },

    // Dias do mês ("AAAA-MM") até ontem, em AAAA-MM-DD
    diasDoMes(mes) {
        const [a, m] = mes.split("-").map(Number);
        const ultimo = new Date(a, m, 0).getDate();
        const ontem  = new Date(); ontem.setDate(ontem.getDate() - 1);
        const limite = this._iso(ontem);
        const dias = [];
        for (let d = 1; d <= ultimo; d++) {
            const iso = `${mes}-${String(d).padStart(2, "0")}`;
            if (iso <= limite) dias.push(iso);
        }
        return dias;
    },

    // Carrega o mês. aoProgredir({ feitos, total, dia }) a cada dia.
    // Retorna { mes, biAtualizadoEm, dias: [{ data, situacao, resumo, erro }] }
    //   situacao: "ok" | "sem_dados" (BI não tem o dia) | "erro"
    //   resumo:   { [nomeEmpresa]: contagens } — só quando "ok"
    async carregarMes(mes, aoProgredir = () => {}) {
        const saude = await Cittati.saude();
        if (!saude.ok) throw new Error("O serviço está no ar, mas o BI da Cittati não respondeu. Tente de novo em alguns minutos.");
        const bi = saude.biAtualizadoEm || null;

        const { dias: noBI } = await Cittati.dias();
        const existe = new Set(noBI);

        const dias = this.diasDoMes(mes).map(data => ({ data, situacao: "sem_dados", resumo: null, erro: null }));
        const buscar = [];
        for (const d of dias) {
            if (!existe.has(d.data)) continue;
            const guardado = this._lerGuardado(d.data, bi);
            if (guardado) { d.situacao = "ok"; d.resumo = guardado; }
            else buscar.push(d);
        }

        let feitos = dias.length - buscar.length;
        aoProgredir({ feitos, total: dias.length, dia: null });

        const fila = [...buscar];
        const trabalhador = async () => {
            while (fila.length) {
                const d = fila.shift();
                try {
                    const resp = await Cittati.viagensDoDia(d.data);
                    d.resumo   = this.resumirDia(resp);
                    d.situacao = "ok";
                    this._guardar(d.data, resp.biAtualizadoEm || bi, d.resumo);
                } catch (err) {
                    if (err.codigo === "dia_sem_dados") d.situacao = "sem_dados";
                    else { d.situacao = "erro"; d.erro = err.message; }
                }
                aoProgredir({ feitos: ++feitos, total: dias.length, dia: d.data });
            }
        };
        const n = Math.max(1, APP_CONFIG.gerencial.buscasSimultaneas || 1);
        await Promise.all(Array.from({ length: n }, trabalhador));

        return { mes, biAtualizadoEm: bi, dias };
    },

    // Resposta de /viagens → { [nomeEmpresa]: contagens }
    resumirDia(resposta) {
        Cittati.validar(resposta);
        const cfg      = APP_CONFIG.fontes.cittati;
        const motivosR = new Set(cfg.motivosRealizada);
        const nomes    = new Set(this.empresas().map(e => e.nome));
        const texto    = v => (v === null || v === undefined ? "" : String(v).trim());

        const out = {};
        for (const nome of nomes) out[nome] = this.vazio();

        for (const b of resposta.viagens) {
            const empBI = texto(b.nomeEmpresa);
            const nome  = cfg.normalizacao.empresa[empBI] || empBI;
            if (!nomes.has(nome)) continue;
            const c = out[nome];

            if (texto(b.viagemExtra).toLowerCase() === "sim") { c.extras++; continue; }
            c.planejadas++;

            if (texto(b.viagemRealizada).toLowerCase() === "sim") { c.realizadas++; continue; }

            const motivo = texto(b.motivo);
            if (motivosR.has(motivo)) {
                c.editadas++;
                // # sem nenhum horário real: nada no GPS diz que rodou
                if (!texto(b.Real_Inicio_sem_segundos) && !texto(b.Real_Fim_sem_segundos)) c.editadasSemGps++;
            } else if (motivo) c.omissoesComMotivo++;
            else               c.omissoesSemMotivo++;
        }
        return out;
    },

    vazio() {
        return { planejadas: 0, realizadas: 0, editadas: 0, editadasSemGps: 0,
                 omissoesComMotivo: 0, omissoesSemMotivo: 0, extras: 0 };
    },

    // Soma contagens; acrescenta os derivados (cumpridas, omissões, índices)
    somar(lista) {
        const t = this.vazio();
        for (const c of lista) if (c) for (const k in t) t[k] += c[k] || 0;
        return this.derivar(t);
    },

    derivar(c) {
        const cumpridas = c.realizadas + c.editadas;
        return {
            ...c,
            cumpridas,
            omissoes:     c.omissoesComMotivo + c.omissoesSemMotivo,
            cumprimento:  c.planejadas ? cumpridas / c.planejadas * 100 : null,
            cumprimentoGps: c.planejadas ? c.realizadas / c.planejadas * 100 : null,
            pctEditadas:  cumpridas    ? c.editadas / cumpridas * 100   : null
        };
    },


    // ----------------------------------------------------------
    // Resumos guardados neste computador
    // ----------------------------------------------------------

    _lerGuardado(data, bi) {
        if (!bi) return null;
        try {
            const g = JSON.parse(localStorage.getItem(this.PREFIXO + data) || "null");
            return g && g.versao === this.VERSAO && g.bi === bi ? g.resumo : null;
        } catch { return null; }
    },

    _guardar(data, bi, resumo) {
        if (!bi) return;
        try {
            localStorage.setItem(this.PREFIXO + data, JSON.stringify({ versao: this.VERSAO, bi, resumo }));
        } catch { /* sem espaço: só não guarda */ }
    },

    _iso(d) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
};
