-- Execute uma única vez no banco MedControl já existente.
ALTER TABLE atendimentos ADD COLUMN IF NOT EXISTS descricao_medica TEXT;
ALTER TABLE atendimentos ADD COLUMN IF NOT EXISTS tempo_repouso VARCHAR(80);
CREATE TABLE IF NOT EXISTS fluxo_paciente (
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
CREATE INDEX IF NOT EXISTS idx_fluxo_etapa ON fluxo_paciente(etapa, criado_em);
