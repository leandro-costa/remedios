package io.github.leandrocosta.remedios.user;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Entity
@Table(name = "app_user")
public class AppUser extends PanacheEntityBase {

    @Id
    public UUID id;

    @Column(name = "auth_subject", nullable = false, unique = true)
    public String authSubject;

    @Column(name = "display_name", nullable = false)
    public String displayName;

    /** E-mail do login; {@code null} quando o login não informa (ex.: modo local). */
    @Column(name = "email")
    public String email;

    /** Se o provedor confirmou o e-mail (Google sim; e-mail e senha, não). */
    @Column(name = "email_verified", nullable = false)
    public boolean emailVerified;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    public static Optional<AppUser> findBySubject(String subject) {
        return find("authSubject", subject).firstResultOptional();
    }
}
