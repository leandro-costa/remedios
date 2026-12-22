package io.github.leandrocosta.remedios.schedule;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.leandrocosta.remedios.family.FamilySettings;
import io.github.leandrocosta.remedios.occurrence.DoseOccurrence;
import io.github.leandrocosta.remedios.treatment.Treatment;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * Materializa a regra de agenda em versões com vigência e gera as ocorrências
 * até o horizonte configurado (decisão em aberto 3). A geração é idempotente:
 * repetir a chamada não duplica doses (UNIQUE(schedule_id, slot_key)).
 */
@ApplicationScoped
public class ScheduleService {

    private static final Logger LOG = Logger.getLogger(ScheduleService.class);
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
    };

    private final ObjectMapper mapper;
    private final EntityManager em;
    private final Duration horizon;

    public ScheduleService(ObjectMapper mapper, EntityManager em,
            @ConfigProperty(name = "remedios.schedule.horizon") Duration horizon) {
        this.mapper = mapper.copy().setDefaultPropertyInclusion(JsonInclude.Include.NON_NULL);
        this.em = em;
        this.horizon = horizon;
    }

    public Duration horizon() {
        return horizon;
    }

    // --- Conversão da regra -------------------------------------------------

    public Map<String, Object> toStored(ScheduleRule rule) {
        return rule == null ? null : mapper.convertValue(rule, MAP);
    }

    public ScheduleRule fromStored(Map<String, Object> stored) {
        return stored == null ? null : mapper.convertValue(stored, ScheduleRule.class);
    }

    // --- Vigência -------------------------------------------------------------

    /** Cria uma nova versão vigente a partir de {@code effectiveFrom} e gera as doses. */
    @Transactional(Transactional.TxType.MANDATORY)
    public TreatmentSchedule start(Treatment treatment, Instant effectiveFrom) {
        TreatmentSchedule s = newVersion(treatment, effectiveFrom, null);
        generate(s, treatment, Instant.now().plus(horizon));
        return s;
    }

    /**
     * Doses de um período passado que ficou de fora (o início do tratamento
     * foi antecipado): uma versão já encerrada, de {@code from} a {@code to},
     * com a regra atual.
     */
    @Transactional(Transactional.TxType.MANDATORY)
    public TreatmentSchedule backfill(Treatment treatment, Instant from, Instant to) {
        TreatmentSchedule s = newVersion(treatment, from, to);
        // As doses do período antecipado vêm primeiro: entram mesmo que o total já
        // esteja completo (o excesso sai do fim, em trimToDoseCount), até o total.
        generate(s, treatment, to, treatment.doseCount == null ? Long.MAX_VALUE : treatment.doseCount);
        return s;
    }

    /**
     * Término por número de doses: se o total passou (o início foi antecipado),
     * cancela as últimas doses sem registro a partir de {@code from}. Registros
     * feitos nunca mudam; se não houver doses sem registro, o total fica acima.
     */
    @Transactional(Transactional.TxType.MANDATORY)
    public int trimToDoseCount(Treatment t, Instant from, UUID actor, String reason) {
        if (t.doseCount == null) {
            return 0;
        }
        long excess = countPlanned(t) - t.doseCount;
        if (excess <= 0) {
            return 0;
        }
        List<DoseOccurrence> open = em.createQuery("""
                from DoseOccurrence o where o.treatmentId = :t and o.scheduledAt >= :from and o.status in :open
                 order by o.scheduledAt desc
                """, DoseOccurrence.class)
                .setParameter("t", t.id)
                .setParameter("from", from)
                .setParameter("open", List.of(DoseOccurrence.Status.SCHEDULED, DoseOccurrence.Status.PENDING))
                .setMaxResults((int) excess)
                .getResultList();
        Instant now = Instant.now();
        for (DoseOccurrence o : open) {
            o.status = DoseOccurrence.Status.CANCELLED;
            o.statusReason = reason;
            o.statusChangedBy = actor;
            o.statusChangedAt = now;
            o.claimedBy = null;
            o.claimedUntil = null;
            o.updatedAt = now;
            o.version++;
        }
        return open.size();
    }

    private TreatmentSchedule newVersion(Treatment treatment, Instant validFrom, Instant validUntil) {
        ScheduleRule rule = fromStored(treatment.scheduleRule);
        FamilySettings defaults = FamilySettings.findById(treatment.familyId);
        ScheduleRule.Reminders r = rule.reminders() == null
                ? new ScheduleRule.Reminders(null, null, null, null)
                : rule.reminders();

        TreatmentSchedule s = new TreatmentSchedule();
        s.id = UUID.randomUUID();
        s.treatmentId = treatment.id;
        s.rule = treatment.scheduleRule;
        s.timezone = rule.timezone();
        s.reminderBeforeMinutes = or(r.reminderBeforeMinutes(), defaults.reminderBeforeMinutes);
        s.repeatIntervalMinutes = or(r.repeatIntervalMinutes(), defaults.repeatIntervalMinutes);
        s.repeatLimit = or(r.repeatLimit(), defaults.repeatLimit);
        s.lateToleranceMinutes = or(r.lateToleranceMinutes(), defaults.lateToleranceMinutes);
        s.version = TreatmentSchedule.lastVersion(treatment.id) + 1;
        s.validFrom = validFrom;
        s.validUntil = validUntil;
        s.createdAt = Instant.now();
        s.persist();
        em.flush();
        return s;
    }

    /**
     * Encerra a agenda em {@code effectiveFrom} e cancela as doses em aberto
     * do tratamento a partir dali. Doses anteriores e doses já registradas não
     * mudam.
     *
     * <p>Vale para todas as versões, não só a vigente: uma alteração anterior
     * pode ter deixado uma versão programada para começar depois de
     * {@code effectiveFrom}, e a versão de antes continuaria com doses em
     * aberto nesse intervalo (que a nova versão geraria de novo, em
     * duplicidade). Versões que ainda não começaram ficam substituídas.
     *
     * @return quantidade de doses canceladas
     */
    @Transactional(Transactional.TxType.MANDATORY)
    public int stop(Treatment treatment, Instant effectiveFrom, UUID actor, String reason) {
        List<TreatmentSchedule> versions = TreatmentSchedule.<TreatmentSchedule>find(
                "treatmentId = ?1 and (validUntil is null or validUntil > ?2)", treatment.id, effectiveFrom)
                .withLock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
                .list();
        if (versions.isEmpty()) {
            return 0;
        }
        for (TreatmentSchedule s : versions) {
            s.validUntil = max(effectiveFrom, s.validFrom);
        }
        // A versão que começaria depois termina no próprio início (vigência vazia)
        // antes de a nova versão vigente ser criada (índice único da vigente).
        em.flush();
        Instant now = Instant.now();
        return em.createQuery("""
                update DoseOccurrence o
                   set o.status = :cancelled, o.statusReason = :reason, o.statusChangedBy = :actor,
                       o.statusChangedAt = :now, o.updatedAt = :now, o.version = o.version + 1
                 where o.treatmentId = :treatment and o.status = :open and o.scheduledAt >= :from
                """)
                .setParameter("cancelled", DoseOccurrence.Status.CANCELLED)
                .setParameter("open", DoseOccurrence.Status.SCHEDULED)
                .setParameter("reason", reason)
                .setParameter("actor", actor)
                .setParameter("now", now)
                .setParameter("treatment", treatment.id)
                .setParameter("from", effectiveFrom)
                .executeUpdate();
    }

    /** Cancela as doses em aberto anteriores a {@code before} (ex.: o início foi adiado). */
    @Transactional(Transactional.TxType.MANDATORY)
    public int cancelOpenBefore(Treatment treatment, Instant before, UUID actor, String reason) {
        Instant now = Instant.now();
        return em.createQuery("""
                update DoseOccurrence o
                   set o.status = :cancelled, o.statusReason = :reason, o.statusChangedBy = :actor,
                       o.statusChangedAt = :now, o.updatedAt = :now, o.version = o.version + 1
                 where o.treatmentId = :treatment and o.status = :open and o.scheduledAt < :before
                """)
                .setParameter("cancelled", DoseOccurrence.Status.CANCELLED)
                .setParameter("open", DoseOccurrence.Status.SCHEDULED)
                .setParameter("reason", reason)
                .setParameter("actor", actor)
                .setParameter("now", now)
                .setParameter("treatment", treatment.id)
                .setParameter("before", before)
                .executeUpdate();
    }

    // --- Geração --------------------------------------------------------------

    /** Gera as doses de {@code s} ainda não geradas, até {@code until}. */
    @Transactional(Transactional.TxType.MANDATORY)
    public int generate(TreatmentSchedule s, Treatment t, Instant until) {
        return generate(s, t, until, t.doseCount == null ? Long.MAX_VALUE : t.doseCount - countPlanned(t));
    }

    /** Gera até {@code remaining} doses de {@code s} ainda não geradas, até {@code until}. */
    private int generate(TreatmentSchedule s, Treatment t, Instant until, long remaining) {
        Instant from = max(max(s.validFrom, t.startAt), s.generatedUntil);
        Instant to = min(min(until, s.validUntil), t.endAt);
        if (!from.isBefore(to)) {
            return 0;
        }
        List<OccurrenceSlots.Slot> slots = OccurrenceSlots.between(fromStored(s.rule), t.startAt, from, to);
        // Uma nova versão da agenda não repete um horário que já tem dose válida
        // do tratamento (ex.: dada antes da hora e depois a agenda foi alterada,
        // ou o tratamento foi suspenso e reativado): seria a mesma dose duas vezes.
        // Término por número de doses: só até completar o total. Canceladas não
        // contam; dadas, não dadas e em aberto contam (dose perdida não é reposta).
        Instant now = Instant.now();
        int created = 0;
        for (OccurrenceSlots.Slot slot : slots) {
            if (created >= remaining) {
                break;
            }
            created += em.createNativeQuery("""
                    INSERT INTO dose_occurrence (id, family_id, treatment_id, schedule_id, slot_key, scheduled_at,
                                                 schedule_version, status, version, created_at, updated_at)
                    SELECT :id, :family, :treatment, :schedule, :key, :at, :scheduleVersion, 'SCHEDULED', 1,
                           :now, :now
                     WHERE NOT EXISTS (SELECT 1 FROM dose_occurrence o
                                        WHERE o.treatment_id = :treatment AND o.scheduled_at = :at
                                          AND o.status <> 'CANCELLED')
                    ON CONFLICT (schedule_id, slot_key) DO NOTHING
                    """)
                    .setParameter("id", UUID.randomUUID())
                    .setParameter("family", t.familyId)
                    .setParameter("treatment", t.id)
                    .setParameter("schedule", s.id)
                    .setParameter("key", slot.key())
                    .setParameter("at", slot.at())
                    .setParameter("scheduleVersion", s.version)
                    .setParameter("now", now)
                    .executeUpdate();
        }
        s.generatedUntil = to;
        return created;
    }

    /**
     * Uma dose de um tratamento por número de doses deixou de contar (excluída):
     * a agenda volta a gerar a partir da última dose que conta, para completar o
     * total da receita logo em seguida (e não só depois do horizonte).
     */
    @Transactional(Transactional.TxType.MANDATORY)
    public int refill(Treatment t) {
        if (t.doseCount == null || t.status != Treatment.Status.ACTIVE) {
            return 0;
        }
        // Com bloqueio da linha, como no job do horizonte (extend): os dois não
        // calculam o restante do total ao mesmo tempo.
        TreatmentSchedule s = TreatmentSchedule.<TreatmentSchedule>find("treatmentId = ?1 and validUntil is null", t.id)
                .withLock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
                .firstResult();
        if (s == null) {
            return 0;
        }
        Instant last = em.createQuery("""
                select max(o.scheduledAt) from DoseOccurrence o where o.treatmentId = :t and o.status <> :cancelled
                """, Instant.class)
                .setParameter("t", t.id)
                .setParameter("cancelled", DoseOccurrence.Status.CANCELLED)
                .getSingleResult();
        if (last != null && s.generatedUntil != null && last.isBefore(s.generatedUntil)) {
            // Slots entre a última dose e o fim já gerado ficaram de fora porque o total estava completo.
            s.generatedUntil = max(last.plusMillis(1), s.validFrom);
        }
        return generate(s, t, Instant.now().plus(horizon));
    }

    /** Doses do tratamento que contam no total (todas, menos as canceladas). */
    public long countPlanned(Treatment t) {
        return em.createQuery("""
                select count(o) from DoseOccurrence o where o.treatmentId = :t and o.status <> :cancelled
                """, Long.class)
                .setParameter("t", t.id)
                .setParameter("cancelled", DoseOccurrence.Status.CANCELLED)
                .getSingleResult();
    }

    /**
     * Estende o horizonte de todas as agendas vigentes de tratamentos ativos.
     * Cada agenda é processada na própria transação, com bloqueio da linha;
     * instâncias concorrentes da API não duplicam doses.
     */
    public int extendAll() {
        Instant target = Instant.now().plus(horizon);
        List<UUID> ids = QuarkusTransaction.requiringNew().call(() -> em.createQuery("""
                select s.id from TreatmentSchedule s, Treatment t
                 where t.id = s.treatmentId and s.validUntil is null and t.status = :active
                   and (s.generatedUntil is null or s.generatedUntil < :target)
                   and (t.endAt is null or s.generatedUntil is null or s.generatedUntil < t.endAt)
                """, UUID.class)
                .setParameter("active", Treatment.Status.ACTIVE)
                .setParameter("target", target)
                .getResultList());
        int created = 0;
        for (UUID id : ids) {
            try {
                created += QuarkusTransaction.requiringNew().call(() -> extend(id, target));
            } catch (RuntimeException e) {
                LOG.errorf(e, "Falha ao gerar doses da agenda %s", id);
            }
        }
        return created;
    }

    private int extend(UUID scheduleId, Instant target) {
        TreatmentSchedule s = TreatmentSchedule.findById(scheduleId, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (s == null || s.validUntil != null) {
            return 0;
        }
        Treatment t = Treatment.findById(s.treatmentId);
        return t.status == Treatment.Status.ACTIVE ? generate(s, t, target) : 0;
    }

    private static int or(Integer value, int fallback) {
        return value == null ? fallback : value;
    }

    private static Instant max(Instant a, Instant b) {
        return b == null || a.isAfter(b) ? a : b;
    }

    private static Instant min(Instant a, Instant b) {
        return b == null || a.isBefore(b) ? a : b;
    }
}
