-- Receita sempre da mesma família do item e da pessoa.
--
-- O uso eventual de uma pessoa tem o id dela (V15). Uma receita comum podia
-- ser criada com o id de uma pessoa de outra família; quando essa família
-- cadastrava um item no uso eventual da pessoa, o item ficava preso à receita
-- alheia e aparecia para a outra família. O código foi corrigido
-- (PrescriptionService.create, TreatmentService.eventualFor); aqui, os casos
-- antigos são corrigidos e o banco passa a impedir o vínculo entre famílias.

-- 1. Receitas comuns que ocupam o id de uma pessoa ganham um id novo.
CREATE TEMPORARY TABLE tmp_receita_id_de_pessoa AS
SELECT p.id AS old_id, gen_random_uuid() AS new_id
  FROM prescription p
  JOIN person pe ON pe.id = p.id
 WHERE p.kind = 'REGULAR';

INSERT INTO prescription (id, family_id, person_id, kind, title, prescriber, prescribed_on, notes, created_by,
                          created_at, updated_at, deleted_at, deleted_by, delete_reason)
SELECT r.new_id, p.family_id, p.person_id, p.kind, p.title, p.prescriber, p.prescribed_on, p.notes, p.created_by,
       p.created_at, p.updated_at, p.deleted_at, p.deleted_by, p.delete_reason
  FROM prescription p
  JOIN tmp_receita_id_de_pessoa r ON r.old_id = p.id;

-- Os itens da própria receita vão junto para o id novo. Ficam só os da pessoa
-- dona do id, cadastrados no uso eventual dela (o id da pessoa é o old_id).
UPDATE treatment t
   SET prescription_id = r.new_id
  FROM tmp_receita_id_de_pessoa r
 WHERE t.prescription_id = r.old_id
   AND t.person_id <> r.old_id;

-- 2. O id volta a ser o uso eventual da pessoa, com os itens da família dela
--    que tinham ficado presos à receita alheia.
UPDATE prescription p
   SET family_id = pe.family_id,
       person_id = pe.id,
       kind = 'EVENTUAL',
       title = 'Uso eventual',
       prescriber = NULL,
       prescribed_on = NULL,
       notes = NULL,
       deleted_at = NULL,
       deleted_by = NULL,
       delete_reason = NULL,
       updated_at = now()
  FROM tmp_receita_id_de_pessoa r
  JOIN person pe ON pe.id = r.old_id
 WHERE p.id = r.old_id;

DROP TABLE tmp_receita_id_de_pessoa;

-- 3. Integridade no banco: receita, pessoa e item na mesma família.
ALTER TABLE prescription
    ADD CONSTRAINT uq_prescription_family_id UNIQUE (family_id, id),
    ADD CONSTRAINT fk_prescription_person_family FOREIGN KEY (family_id, person_id) REFERENCES person (family_id, id);

ALTER TABLE treatment
    ADD CONSTRAINT fk_treatment_prescription_family
        FOREIGN KEY (family_id, prescription_id) REFERENCES prescription (family_id, id);
