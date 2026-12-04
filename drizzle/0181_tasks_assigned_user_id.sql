-- EPIC-033 S-6b (E5): a tarefa passa a guardar também o ID do usuário responsável (além do nome, que continua sendo gravado).
-- Motivo: tarefa com responsável só por NOME fica fora da cobrança automática da Dolores quando o nome não casa com nenhum usuário
-- (produção, 04/12: 3 tarefas). Com o id, renomear o usuário não tira a tarefa dele.
-- Aditiva e idempotente: só cria a coluna (NULL nas tarefas antigas — elas continuam pelo nome) e o índice. Nenhum dado existente muda.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS assigned_user_id integer REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS tasks_assigned_user_id_idx ON tasks (assigned_user_id);
