// ============================================================
// settings.js — Configuração central do TransSync Pro
// Toda lógica de negócio parametrizável vive aqui.
// O Engine, os módulos e a UI leem deste objeto.
// ============================================================

const APP_CONFIG = {

    // ----------------------------------------------------------
    // 1. FONTES DE DADOS
    // Cada fonte define como seu arquivo é lido e normalizado.
    // O valor canônico de cada campo é o usado em todo o app.
    // Adicionar nova fonte no futuro = novo bloco aqui.
    // ----------------------------------------------------------
    fontes: {

        gps: {
            colunas: {
                data:             { coluna: "A", regex: /\d{2}\/\d{2}\/\d{4}/, descricao: "DD/MM/AAAA (data de operação)" },
                linha:              "B",
                veiculo:            "D",
                motorista:          "E",
                partidaPlanejada:   "G",
                partidaReal:        "H",
                chegadaPlanejada:   "K",
                chegadaReal:        "L",
                statusViagem:     { coluna: "U", regex: /^[1-9]$/,              descricao: "código de status da viagem (1 dígito numérico)" },
                viagemEditada:      "W",
                tabela:             "X",
                // Y = "Observação" (nova coluna, não usada)
                empresa:          { coluna: "Z", regex: /.+/,                   descricao: "nome da empresa" }
            },
            // De como vem no arquivo → valor canônico usado no app
            normalizacao: {
                empresa: {
                    "Rápido Cuiabá":        "Rapido",
                    "VPAR TRANSPORTES":     "Vpar",
                    "Caribus Transportes":  "Caribus",
                    "Integração Transporte": "Integracao"
                },
                linha: {
                    // Mapeia linhas com identificação diferente para valor canonico
                    // Pode ser usado para consolidar variantes na linha base, Ex: A06B -> A06
                },
                veiculo: {
                    // Exceções de numeração de frota entre arquivos
                    // Ex: "A1077": "1077"
                }
            }
        },

        // GPS Cittati — viagens do BI, servidas pelo flow-api
        // (docs/cittati_bi_servico.md). Alternativa ao GPS Sonda acima.
        cittati: {
            servico: "https://rafaelplan.local/flow-api/cittati",

            // Motivos que o operador lança em viagem que RODOU mas o sistema
            // não reconheceu. Padronizados entre as empresas: o texto precisa
            // bater exatamente (motivo é cadastro; grafia diferente não vale).
            // Qualquer outro motivo é justificativa de omissão de cada empresa.
            motivosRealizada: [
                "#01 - GPS INOPERANTE",
                "#02 - GPS COM FALHA",
                "#03 - FEZ 50pp TRAJETO",
                "#04 - ERRO SISTEMA"
            ],

            // Ponto final alterado: viagem cujo ponto final aparece em até
            // este % das viagens da mesma rota (empresa + linha + sentido +
            // nomeAtendimento) e não é o ponto final principal da rota.
            pontoFinal: {
                participacaoMaximaPct: 25
            },

            normalizacao: {
                empresa: {
                    "Rápido Cuiabá Transporte Urbano":        "Rapido",
                    "VPAR Transportes e Serviços SPE":        "Vpar",
                    "Caribus Transportes e Serviços":         "Caribus",
                    "Integração Transporte":                  "Integracao",
                    "União Transporte e Turismo":             "Uniao",
                    "Consórcio Metropolitano de Transportes": "Consorcio Met"
                }
            }
        },

        bilhetagem: {
            colunas: {
                horario:  { coluna: "F", regex: /\d{2}:\d{2}/,                                         descricao: "HH:MM (horário de validação)" },
                empresa:  { coluna: "G", regex: /[A-Za-záàâãéèêíïóôõúüçÁÀÂÃÉÈÊÍÏÓÔÕÚÜÇ]/,       descricao: "nome da empresa (deve conter letras)" },
                linha:      "H",
                veiculo:    "I",
                tipo:       "K",
                // L = "Tipo" (nova coluna, fica tarifa/embarque, não usada) — tarifa deslocou de L para M
                tarifa:     "M"
            },
            normalizacao: {
                empresa: {
                    "CARIBUS TRANSPORTES E SERVIÇOS":           "Caribus",
                    "CMT URBANO":                               "CMT",
                    "CONSORCIO METROPOLITANO TRANSP":           "Consorcio Met",
                    "INTEGRAÇÃO TRANSPORTES":                   "Integracao",
                    "MTU-CUIABA":                               "Term Cuiaba",
                    "MTU-VARZEA GRANDE":                        "Term VG",
                    "RAPIDO CUIABA":                            "Rapido",
                    "UNIAO (VZG) TRANSPORTES E TURISMO LTDA":   "Uniao",
                    "VPAR TRANSPORTES":                         "Vpar"
                },
                linha: {
                    // Mapeia linhas com identificação diferente para valor canonico
                    // Pode ser usado para consolidar variantes na linha base, Ex: A06B -> A06
                    "902":  "A02",
                    "906":  "A06",
                    "907":  "A07",
                    "908":  "A08",
                    "910":  "A10",
                    "914":  "A14",
                    "915":  "A15",
                    "916":  "A16",
                    "917":  "A17",
                    "922":  "A22",
                    "920":  "A20",
                    "922B":  "A22B",
                    "940":  "A40",
                    "964":  "A64",
                    "965":  "A65",
                    "968":  "A68",
                    "969":  "A69",
                    "975":  "A75",
                },
                veiculo: {
                    // Exceções de numeração entre arquivos
                }
            },

            // Linhas presentes na bilhetagem que não existem no GPS.
            // Passageiros dessas linhas são preservados no modelo de dados
            // mas ignorados pelo Engine — sem tentativa de conciliação.
            linhasIgnoradas: ["F01", "032", "033", "034"]
        }
    },

    // ----------------------------------------------------------
    // 2. EMPRESAS — Cadastro canônico de operadoras
    // A chave é o slug da empresa (imutável).
    // nome: valor canônico produzido pela normalizacao acima.
    // abbr: usado na nomenclatura dos arquivos exportados.
    // gerencial: entra na página Gerencial (cumprimento de viagens do mês,
    //   GPS Cittati). A ordem aqui é a ordem e a cor de cada empresa lá.
    // ----------------------------------------------------------
    empresas: {
        rapido:      { id: 1, nome: "Rapido",        abbr: "RC", defCorte: true , defConciliacao: true , gerencial: true ,  nomeCompleto: "Rápido Cuiabá"                   },
        vpar:        { id: 2, nome: "Vpar",          abbr: "VP", defCorte: true , defConciliacao: true , gerencial: true ,  nomeCompleto: "VPAR Transportes"                },
        caribus:     { id: 3, nome: "Caribus",       abbr: "CB", defCorte: true , defConciliacao: true , gerencial: true ,  nomeCompleto: "Caribus Transportes"             },
        cmt:         { id: 4, nome: "CMT",           abbr: "CM", defCorte: false, defConciliacao: false, gerencial: false,  nomeCompleto: "CMT Urbano"                      },
        consorcio:   { id: 5, nome: "Consorcio Met", abbr: "CO", defCorte: false, defConciliacao: false, gerencial: false,  nomeCompleto: "Consórcio Metropolitano Transp"  },
        integracao:  { id: 6, nome: "Integracao",    abbr: "IN", defCorte: true , defConciliacao: true , gerencial: true ,  nomeCompleto: "Integração Transportes"          },
        termCuiaba:  { id: 7, nome: "Term Cuiaba",   abbr: "TC", defCorte: false, defConciliacao: false, gerencial: false,  nomeCompleto: "MTU-Cuiabá"                      },
        termVG:      { id: 8, nome: "Term VG",       abbr: "TV", defCorte: false, defConciliacao: false, gerencial: false,  nomeCompleto: "MTU-Várzea Grande"               },
        uniao:       { id: 9, nome: "Uniao",         abbr: "UN", defCorte: false, defConciliacao: false, gerencial: false,  nomeCompleto: "União VZG Transportes"           }
    },

    // ----------------------------------------------------------
    // 3. ENGINE — Regras de conciliação
    // ----------------------------------------------------------
    engine: {

        // --- Virada do dia operacional ---
        // A operação de um dia passa da meia-noite. Registros da madrugada
        // (antes de horaCorte) pertencem ao dia ANTERIOR quando são continuação
        // de uma jornada do mesmo veículo iniciada antes da meia-noite, sem
        // pausa >= gapJornadaMin. Jornada que começa do zero na madrugada é do
        // dia novo (ex: carro que pega às 02h e roda o dia inteiro).
        // A partir de horaCorte vale sempre a data do calendário.
        // Mesma regra para bilhetagem (validações) e GPS (viagens).
        // Na linha do tempo do Engine, o dia D vai de 0 a ~1620 min:
        // a madrugada seguinte fica em 1440+.
        virada: {
            horaCorte:     3,    // horas
            gapJornadaMin: 120   // minutos
        },

        // Classificação dos status de viagem no GPS
        // value    : código bruto que vem no arquivo
        // concilia : participa das etapas A e B (recebe passageiros automaticamente)
        // isOmissao: entra no modelo mas sem pax automático; usa horário planejado
        // isExtra  : viagem realizada sem horário planejado (extra operacional)
        // ignorar  : excluído do modelo completamente pelo Engine
        // abbr     : rótulo exibido na interface
        //
        // viagemEditada (col. W "Sim"/"Nao"): atributo da viagem, não é status
        status: {
            produtivo: { value: "1", concilia: true,  isOmissao: false, isExtra: false, ignorar: false, abbr: "P" },
            extra:     { value: "3", concilia: true,  isOmissao: false, isExtra: true,  ignorar: false, abbr: "X" },
            omissao:   { value: "2", concilia: false, isOmissao: true,  isExtra: false, ignorar: false, abbr: "O" },
            ocioso:    { value: "6", concilia: false, isOmissao: false, isExtra: false, ignorar: true,  abbr: "-" },
        },

        // --- Etapa A: Match direto ---
        // Critério duro: veiculo + linha + passageiro dentro de [mInicio, mFim]
        // Sem tolerância. Nenhum parâmetro necessário.

        // --- Etapa B: Match por tolerância ---
        // Para passageiros fora da janela exata mas dentro das margens abaixo.
        // Modelado por sentido para refletir embarque antecipado e desembarque tardio.
        tolerancias: {
            "IDA":   { inicioMin: 20, fimMin: 20 },
            "VOLTA": { inicioMin: 20, fimMin: 20 },
            "UNICO": { inicioMin: 20, fimMin: 20 }
        },

        // --- Etapa C: Análise de remanescentes ---
        // O Engine classifica cada passageiro não atribuído e gera sugestões.
        // Nenhuma atribuição automática — o usuário confirma antes de qualquer mudança.

        // Limites de gap entre viagens do mesmo veículo:
        // gap <= gapCurtoMax           → passageiro no terminal → sugerir PRÓXIMA viagem
        // gapCurtoMax < gap <= gapLongoMax → passageiro no entrepico → sugerir viagem ANTERIOR
        // gap > gapLongoMax            → gap excessivo → sem sugestão
        gapCurtoMax:  15,  // minutos
        gapLongoMax:  30,  // minutos — acima deste valor a confiança vai a zero

        // Pesos para cálculo de confiança das sugestões (soma define score 0–N)
        // Veículo pesa mais que linha: troca de carro é rara, linha errada é operacionalmente possível
        pesos: {
            matchVeiculo:   45,   // Carro do passageiro bate com o carro da viagem candidata
            matchLinha:     20,   // Linha canônica bate (após normalização)
            matchSentido:   10,   // Sentido bate quando disponível
            dentroGapCurto: 20,   // Passageiro dentro da janela estendida por gapCurtoMax
            dentroGapLongo: 15    // Passageiro dentro da janela estendida por gapLongoMax (menor confiança)
        },

        // Confiança mínima para uma sugestão aparecer na interface
        confiancaMinima: 50
    },

    // ----------------------------------------------------------
    // 4. ANOMALIES — Parâmetros por módulo de análise
    // Cada chave corresponde a um arquivo em js/modules/
    // ----------------------------------------------------------
    anomalies: {

        omissoesComPax: {
            ativo: true,

            // Gap máximo em minutos entre o fim de uma omissão e o início da próxima
            // para que sejam consideradas sequenciais (mesmo veículo, mesma tabela).
            gapSequencialMax: 30,

            // Percentual mínimo de órfãos do veículo (para a linha) que deve cair
            // na janela das omissões agrupadas para o veículo ser tratado como suspeito.
            // Ex: carro com 20 órfãos na linha, 17 na janela = 85% → suspeito
            densidadePercentualMinimo: 60,
        },

        editadasSuspeitas: {
            ativo: true,

            // Pesos: cada critério que dispara soma ao índice de suspeita
            // semPassageiro: critério binário (editada + 0 pax após conciliação)
            // deltaInicio/Fim/Ciclo: disparam se o desvio absoluto superar a tolerância
            pesos: {
                semPassageiro:  50,
                deltaInicio:    20,
                deltaFim:       15,
                deltaCiclo:     25
            },

            // Tolerâncias: desvio abaixo do corte = variação normal, acima = suspeito
            // Medido em minutos, valor absoluto (adiantado ou atrasado, mesmo peso)
            tolerancias: {
                deltaInicioMin: 10,
                deltaFimMin:    10,
                deltaCicloMin:  15
            },

            // Índice mínimo para reportar a viagem
            indiceMinimo: 20,

            thresholds: {
                alto:  60,
                medio: 30
            }
        },

        // Só para GPS Cittati
        cittati: {
            // Indício de que uma omissão rodou: passageiros do carro previsto
            // dentro da janela da viagem. Conta os não atribuídos e os que
            // foram para outra viagem por tolerância/sugestão (não os de
            // match direto, etapa A). Mínimo para contar como indício:
            paxIndicioMin: 3,

            // Ida quebrada: mesmo carro e mesma linha, a segunda viagem
            // prevista para começar até este tempo depois do fim previsto
            // da primeira (viagens encadeadas).
            idaQuebradaGapMin: 30
        },

        // Novos módulos entram aqui:
        // intervalosLongos:  { ativo: true, ... }
        // linhasDivergentes: { ativo: true, ... }
    },

    // ----------------------------------------------------------
    // GERENCIAL — cumprimento de viagens do mês (gerencial.html)
    // Empresas: as marcadas com gerencial: true no cadastro acima.
    // ----------------------------------------------------------
    gerencial: {
        // Planejado do dia que se afasta mais que isto da mediana dos
        // dias do mesmo tipo (dia útil, sábado, domingo) na empresa
        // é marcado como fora do padrão (programação carregada errada,
        // dia incompleto no BI...).
        planejadoForaPadraoPct: 10,

        // Buscas simultâneas ao serviço (o serviço consulta o BI uma vez por vez)
        buscasSimultaneas: 3
    },

    // ----------------------------------------------------------
    // 5. UI — Comportamento de apresentação
    // ----------------------------------------------------------
    ui: {
        excecoesPorPagina: 100,

        // Sugestões da etapa C com confiança >= este valor
        // chegam pré-marcadas na interface para confirmação em lote
        confiancaAutoSelecionavel: 70
    }

};
