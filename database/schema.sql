-- =====================================================================
-- MEDCONTROL — Schema (PostgreSQL). JÁ aplicado no banco "medcontrol" do Neon.
-- Só rode de novo num banco novo/vazio: psql "SUA_CONNECTION_STRING" -f database/schema.sql
--
-- Decisões:
--  * Biometria NUNCA guarda foto: só o descritor (128 números), em tabelas
--    separadas, para apagar a biometria sem apagar o cadastro (LGPD).
--  * Médico "removido" é só inativado: o histórico de ponto continua.
--  * Horários vêm do relógio do SERVIDOR (NOW()), nunca do navegador.
-- =====================================================================

CREATE TYPE perfil_usuario AS ENUM ('admin', 'recepcao', 'medico');
-- Para onde o paciente vai quando o médico encerra o atendimento
CREATE TYPE destino_atendimento AS ENUM ('alta', 'farmacia', 'repouso', 'retorno');

CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    login VARCHAR(60) NOT NULL UNIQUE,
    senha_hash VARCHAR(255) NOT NULL,
    perfil perfil_usuario NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE medicos (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
    crm VARCHAR(30) NOT NULL UNIQUE,
    especialidade VARCHAR(60) NOT NULL DEFAULT 'Clínico Geral',
    consentimento_biometrico BOOLEAN NOT NULL DEFAULT FALSE,
    consentimento_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE biometria_medicos (
    id SERIAL PRIMARY KEY,
    medico_id INTEGER NOT NULL REFERENCES medicos(id) ON DELETE CASCADE,
    descritor DOUBLE PRECISION[] NOT NULL CHECK (array_length(descritor, 1) = 128),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_biometria_medicos_medico ON biometria_medicos(medico_id);

CREATE TABLE pacientes (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    nascimento DATE NOT NULL,
    documento VARCHAR(20),
    consentimento_biometrico BOOLEAN NOT NULL DEFAULT FALSE,
    consentimento_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_pacientes_documento ON pacientes(documento) WHERE documento IS NOT NULL;
CREATE INDEX idx_pacientes_nome_nascimento ON pacientes (lower(nome), nascimento);

CREATE TABLE biometria_pacientes (
    id SERIAL PRIMARY KEY,
    paciente_id INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
    descritor DOUBLE PRECISION[] NOT NULL CHECK (array_length(descritor, 1) = 128),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_biometria_pacientes_paciente ON biometria_pacientes(paciente_id);

CREATE TABLE permanencias (
    id SERIAL PRIMARY KEY,
    paciente_id INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
    motivo VARCHAR(80) NOT NULL,
    especialidade VARCHAR(60) NOT NULL,
    entrada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    saida TIMESTAMPTZ,
    CHECK (saida IS NULL OR saida >= entrada)
);
CREATE UNIQUE INDEX uq_permanencia_aberta ON permanencias(paciente_id) WHERE saida IS NULL;
CREATE INDEX idx_permanencias_entrada ON permanencias(entrada DESC);

CREATE TABLE atendimentos (
    id SERIAL PRIMARY KEY,
    permanencia_id INTEGER NOT NULL REFERENCES permanencias(id) ON DELETE CASCADE,
    paciente_id INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
    medico_id INTEGER REFERENCES medicos(id) ON DELETE SET NULL,
    especialidade VARCHAR(60) NOT NULL,
    inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    chamado_em TIMESTAMPTZ,
    fim TIMESTAMPTZ,
    encerramento_manual BOOLEAN NOT NULL DEFAULT FALSE,
    destino destino_atendimento,                 -- preenchido quando o médico encerra
    descricao_medica TEXT,
    tempo_repouso VARCHAR(80),
    retorno BOOLEAN NOT NULL DEFAULT FALSE       -- TRUE = atendimento de retorno (nova avaliação)
);
CREATE UNIQUE INDEX uq_atendimento_aberto ON atendimentos(permanencia_id) WHERE fim IS NULL;
CREATE INDEX idx_atendimentos_medico ON atendimentos(medico_id);
CREATE INDEX idx_atendimentos_fila ON atendimentos(especialidade) WHERE fim IS NULL;

-- Acompanhamento interno da medicação e do repouso, iniciado pelo médico.
CREATE TABLE fluxo_paciente (
    id SERIAL PRIMARY KEY,
    atendimento_id INTEGER NOT NULL UNIQUE REFERENCES atendimentos(id) ON DELETE CASCADE,
    paciente_id INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
    permanencia_id INTEGER NOT NULL REFERENCES permanencias(id) ON DELETE CASCADE,
    descricao_medica TEXT NOT NULL,
    tempo_repouso VARCHAR(80) NOT NULL,
    etapa VARCHAR(30) NOT NULL DEFAULT 'farmacia' CHECK (etapa IN ('farmacia','repouso','recepcao','concluido')),
    medicacao_confirmada_em TIMESTAMPTZ,
    repouso_inicio TIMESTAMPTZ,
    repouso_fim TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_fluxo_etapa ON fluxo_paciente(etapa, criado_em);

CREATE TABLE pontos (
    id SERIAL PRIMARY KEY,
    medico_id INTEGER NOT NULL REFERENCES medicos(id) ON DELETE RESTRICT,
    entrada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    saida TIMESTAMPTZ,
    distancia_entrada REAL,
    distancia_saida REAL,
    CHECK (saida IS NULL OR saida >= entrada)
);
CREATE UNIQUE INDEX uq_ponto_aberto ON pontos(medico_id) WHERE saida IS NULL;
CREATE INDEX idx_pontos_entrada ON pontos(entrada DESC);

CREATE TABLE auditoria (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    acao VARCHAR(60) NOT NULL,
    detalhes JSONB,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_auditoria_criado_em ON auditoria(criado_em DESC);
