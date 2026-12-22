package io.github.leandrocosta.remedios.user;

import io.github.leandrocosta.remedios.common.Texts;
import jakarta.enterprise.context.RequestScoped;
import java.util.UUID;
import org.eclipse.microprofile.jwt.JsonWebToken;

/** Conta local do usuário autenticado na requisição atual. */
@RequestScoped
public class CurrentUser {

    private final JsonWebToken jwt;
    private final UserProvisioning provisioning;
    private AppUser user;

    public CurrentUser(JsonWebToken jwt, UserProvisioning provisioning) {
        this.jwt = jwt;
        this.provisioning = provisioning;
    }

    public AppUser get() {
        if (user == null) {
            String subject = jwt.getSubject();
            if (subject == null || subject.isBlank()) {
                throw new IllegalStateException("Token sem claim 'sub'.");
            }
            user = provisioning.ensure(subject, initialDisplayName(), Texts.clean(claim("email")),
                    "true".equals(claim("email_verified")));
        }
        return user;
    }

    public UUID id() {
        return get().id;
    }

    /** Claim como texto (booleanos do token chegam como Boolean ou JsonValue). */
    private String claim(String name) {
        Object value = jwt.getClaim(name);
        if (value == null) {
            return null;
        }
        String text = value.toString();
        // JsonString.toString() vem entre aspas.
        return text.length() >= 2 && text.startsWith("\"") && text.endsWith("\"") ? text.substring(1, text.length() - 1) : text;
    }

    private String initialDisplayName() {
        for (String claim : new String[] { "name", "email" }) {
            String value = Texts.clean(claim(claim));
            if (value != null) {
                return value;
            }
        }
        return "Responsável";
    }
}
