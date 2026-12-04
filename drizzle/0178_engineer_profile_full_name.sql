-- EPIC-030 S-6 (04/12/2026): nome completo do engenheiro no perfil profissional, para RTP/RTE da PCI.
-- O nome de login (users.name) costuma ter só nome e sobrenome. Aditiva: não copia nem altera dados existentes;
-- vazio = a PCI continua usando users.name e o gerador avisa que falta o nome completo.
ALTER TABLE engineer_profiles ADD COLUMN IF NOT EXISTS full_name varchar(255);
