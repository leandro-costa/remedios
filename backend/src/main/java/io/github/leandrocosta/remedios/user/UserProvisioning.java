package io.github.leandrocosta.remedios.user;

import io.quarkus.hibernate.orm.panache.Panache;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.transaction.Transactional;
import java.util.UUID;

/**
 * Cria a conta local no primeiro acesso de um sujeito autenticado. Usa
 * INSERT ... ON CONFLICT para que requisições simultâneas do mesmo usuário
 * não falhem.
 */
@ApplicationScoped
public class UserProvisioning {

    /**
     * Conta do sujeito, criada se ainda não existe. O e-mail acompanha o login:
     * se mudou (ou a conta é anterior ao e-mail), é atualizado. Sem e-mail no
     * token (modo local), o guardado fica como está.
     */
    @Transactional
    public AppUser ensure(String subject, String displayName, String email, boolean emailVerified) {
        AppUser user = AppUser.findBySubject(subject).orElseGet(() -> {
            Panache.getEntityManager()
                    .createNativeQuery("""
                            INSERT INTO app_user (id, auth_subject, display_name, email, email_verified, created_at)
                            VALUES (:id, :subject, :name, :email, :verified, now())
                            ON CONFLICT (auth_subject) DO NOTHING
                            """)
                    .setParameter("id", UUID.randomUUID())
                    .setParameter("subject", subject)
                    .setParameter("name", displayName)
                    .setParameter("email", email)
                    .setParameter("verified", email != null && emailVerified)
                    .executeUpdate();
            return AppUser.findBySubject(subject).orElseThrow();
        });
        if (email != null && (!email.equals(user.email) || user.emailVerified != emailVerified)) {
            user.email = email;
            user.emailVerified = emailVerified;
        }
        return user;
    }
}
