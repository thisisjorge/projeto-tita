-- Quem recebe a zoeira da IA sobre o treino. Nasce desligada e só é ligada direto no banco.
ALTER TABLE contas ADD COLUMN zoeira INTEGER NOT NULL DEFAULT 0;
