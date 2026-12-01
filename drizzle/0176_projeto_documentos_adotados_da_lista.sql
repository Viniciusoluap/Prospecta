-- EPIC-031 S-3: a rotina que renomeia no Drive os arquivos antigos de Projetos passa a ADOTAR o arquivo que a tela mostra
-- (operational_projects.files ou project_revision_requests.deliveries) e que não tem linha em project_documents.
-- Aditiva: nada é apagado nem alterado. Só depois de aplicada a rotina adota; sem ela, a rotina segue como antes.
-- adopted_from_list_at: a linha foi CRIADA pela rotina a partir da lista da tela (marca para o "Como desfazer" apagar só
-- o que a rotina criou). Nulo = linha criada pelo envio de arquivo (como sempre).
ALTER TABLE project_documents ADD COLUMN IF NOT EXISTS adopted_from_list_at timestamp;
-- Tentativas de adoção que falharam ANTES de existir a linha (arquivo na lixeira, sem permissão, 404, sem tamanho…):
-- só códigos, por arquivo do Drive, para a rotina não insistir para sempre (mesmo limite de falhas da renomeação).
-- consecutive_temporary_failures: tempo esgotado/5xx SEGUIDOS; ao chegar a 10, a rotina desiste do arquivo.
CREATE TABLE IF NOT EXISTS project_document_adoption_attempts (
  drive_file_id varchar(200) PRIMARY KEY,
  project_id integer NOT NULL REFERENCES operational_projects(id) ON DELETE CASCADE,
  failures integer NOT NULL DEFAULT 0,
  consecutive_temporary_failures integer NOT NULL DEFAULT 0,
  last_error varchar(120),
  updated_at timestamp NOT NULL DEFAULT now()
);
ALTER TABLE project_document_adoption_attempts ADD COLUMN IF NOT EXISTS consecutive_temporary_failures integer NOT NULL DEFAULT 0;
