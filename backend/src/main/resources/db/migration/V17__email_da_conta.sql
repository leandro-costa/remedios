-- E-mail da conta, vindo do login (claims "email" e "email_verified" do Firebase).
-- Mostrado aos responsáveis da mesma família, para saberem quem é cada um.
-- Contas antigas ficam sem e-mail até o próximo acesso, quando ele é preenchido.
ALTER TABLE app_user
    ADD COLUMN email          text    CHECK (email IS NULL OR length(btrim(email)) > 0),
    ADD COLUMN email_verified boolean NOT NULL DEFAULT false;
