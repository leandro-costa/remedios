package io.github.leandrocosta.remedios;

import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;

import io.quarkus.test.junit.QuarkusTest;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Uso eventual: uma receita por pessoa (id = id da pessoa), só com itens "se necessário". */
@QuarkusTest
class EventualUseTest {

    Dosing d;

    @BeforeEach
    void setUp() {
        d = new Dosing();
    }

    private io.restassured.response.ValidatableResponse item(String kind) {
        Map<String, Object> body = new HashMap<>();
        body.put("prescriptionId", d.person);
        body.put("personId", d.person);
        body.put("name", "Dipirona");
        body.put("kind", kind);
        body.put("prescribedDose", "20 gotas");
        body.put("startAt", d.now.toString());
        if (!kind.equals("AS_NEEDED")) {
            body.put("schedule", Dosing.dailyAt(d.now));
        }
        return d.ana.req().body(body).post("/api/families/{f}/treatments", d.family).then();
    }

    @Test
    void createdOnFirstUseWithThePersonIdAndOnlyAsNeededItems() {
        item("AS_NEEDED").statusCode(201).body("prescriptionId", equalTo(d.person));
        // Outro aparelho (offline) também cadastra no uso eventual: a mesma receita.
        item("AS_NEEDED").statusCode(201).body("prescriptionId", equalTo(d.person));
        d.ana.req().get("/api/families/{f}/prescriptions/{p}", d.family, d.person).then().statusCode(200)
                .body("kind", equalTo("EVENTUAL")).body("title", equalTo("Uso eventual")).body("items", hasSize(2));
        item("CONTINUOUS").statusCode(422).body("code", equalTo("EVENTUAL_ONLY_AS_NEEDED"));
    }

    @Test
    void regularPrescriptionCannotTakeThePersonId() {
        d.ana.req().body(Map.of("id", d.person, "personId", d.person))
                .post("/api/families/{f}/prescriptions", d.family).then().statusCode(422)
                .body("code", equalTo("RESERVED_ID"));
    }

    /** O id de uma pessoa de outra família também é reservado (o uso eventual dela). */
    @Test
    void prescriptionCannotTakeThePersonIdOfAnotherFamily() {
        Dosing other = new Dosing();
        other.ana.req().body(Map.of("id", d.person, "personId", other.person))
                .post("/api/families/{f}/prescriptions", other.family).then().statusCode(422)
                .body("code", equalTo("RESERVED_ID"));

        item("AS_NEEDED").statusCode(201).body("prescriptionId", equalTo(d.person));
        other.ana.req().get("/api/families/{f}/prescriptions/{p}", other.family, d.person).then().statusCode(404);
        d.ana.req().get("/api/families/{f}/prescriptions/{p}", d.family, d.person).then().statusCode(200)
                .body("items", hasSize(1));
    }

    /** Id já ocupado por outra receita (dado antigo): o item nunca é preso a ela. */
    @Test
    void itemIsNeverAttachedToAPrescriptionThatIsNotTheEventualOne() {
        Dosing other = new Dosing();
        java.util.UUID owner = other.ana.id();
        io.quarkus.narayana.jta.QuarkusTransaction.requiringNew().run(() -> io.quarkus.hibernate.orm.panache.Panache
                .getEntityManager().createNativeQuery("""
                        INSERT INTO prescription (id, family_id, person_id, kind, created_by, created_at, updated_at)
                        VALUES (:id, :family, :person, 'REGULAR', :user, now(), now())
                        """)
                .setParameter("id", java.util.UUID.fromString(d.person)).setParameter("family", other.family)
                .setParameter("person", java.util.UUID.fromString(other.person)).setParameter("user", owner)
                .executeUpdate());

        item("AS_NEEDED").statusCode(409).body("code", equalTo("ID_IN_USE"));
        other.ana.req().get("/api/families/{f}/prescriptions/{p}", other.family, d.person).then().statusCode(200)
                .body("items", hasSize(0));
    }
}
