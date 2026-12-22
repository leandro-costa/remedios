package io.github.leandrocosta.remedios.push;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.leandrocosta.remedios.common.ApiException;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * Envio Web Push (RFC 8030) com cifra RFC 8291 e VAPID. A entrega não é
 * garantida (seção 11.3): o estado compartilhado continua no servidor e o app
 * se atualiza ao abrir.
 */
@ApplicationScoped
public class PushService {

    public enum Urgency { NORMAL, HIGH }

    public enum Result { SENT, GONE, FAILED }

    private static final Logger LOG = Logger.getLogger(PushService.class);
    /** Falhas seguidas antes de desativar uma inscrição. */
    private static final int MAX_FAILURES = 20;

    private final ObjectMapper mapper;
    private final boolean allowInsecure;
    private final List<String> allowedHosts;
    private final Vapid vapid;
    // Sem seguir redirecionamentos (padrão): o destino é sempre o host conferido.
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public PushService(ObjectMapper mapper,
            @ConfigProperty(name = "remedios.push.vapid.public-key") Optional<String> publicKey,
            @ConfigProperty(name = "remedios.push.vapid.private-key") Optional<String> privateKey,
            @ConfigProperty(name = "remedios.push.vapid.subject") String subject,
            @ConfigProperty(name = "remedios.push.allow-insecure-endpoints", defaultValue = "false") boolean allowInsecure,
            @ConfigProperty(name = "remedios.push.allowed-hosts") List<String> allowedHosts)
            throws GeneralSecurityException {
        this.mapper = mapper;
        this.allowInsecure = allowInsecure;
        this.allowedHosts = allowedHosts.stream().map(h -> h.strip().toLowerCase(Locale.ROOT))
                .filter(h -> !h.isEmpty()).toList();
        if (publicKey.filter(k -> !k.isBlank()).isPresent() && privateKey.filter(k -> !k.isBlank()).isPresent()) {
            this.vapid = new Vapid(publicKey.get().strip(), privateKey.get().strip(), subject);
        } else {
            this.vapid = null;
            LOG.warn("Push desativado: defina REMEDIOS_VAPID_PUBLIC_KEY e REMEDIOS_VAPID_PRIVATE_KEY "
                    + "(scripts/vapid-keys.sh). Os lembretes não serão enviados.");
        }
    }

    public boolean enabled() {
        return vapid != null;
    }

    public String publicKey() {
        return vapid == null ? null : vapid.publicKey();
    }

    public void requireEnabled() {
        if (vapid == null) {
            throw new ApiException(503, "PUSH_NOT_CONFIGURED", "As notificações não estão configuradas neste servidor.");
        }
    }

    /**
     * Endpoint aceitável: HTTPS na porta padrão, num serviço de push dos
     * navegadores ({@code remedios.push.allowed-hosts}). O endereço vem do
     * cliente: sem a lista, a API faria pedidos para qualquer host, inclusive
     * da rede interna (SSRF). HTTP e qualquer host só quando liberado, nos testes.
     */
    public void validateEndpoint(String endpoint) {
        if (!acceptable(endpoint)) {
            throw ApiException.unprocessable("INVALID_SUBSCRIPTION",
                    "O endereço de push precisa ser HTTPS, de um serviço de notificações dos navegadores.");
        }
    }

    boolean acceptable(String endpoint) {
        URI uri;
        try {
            uri = URI.create(endpoint);
        } catch (IllegalArgumentException | NullPointerException e) {
            return false;
        }
        if (allowInsecure) {
            return "https".equals(uri.getScheme()) || "http".equals(uri.getScheme());
        }
        String host = uri.getHost();
        if (!"https".equals(uri.getScheme()) || host == null || uri.getUserInfo() != null
                || (uri.getPort() != -1 && uri.getPort() != 443)) {
            return false;
        }
        String h = host.toLowerCase(Locale.ROOT);
        // "fcm.googleapis.com" vale só para o próprio host; ".push.apple.com", para os subdomínios.
        return allowedHosts.stream().anyMatch(a -> a.startsWith(".") ? h.endsWith(a) && h.length() > a.length()
                : h.equals(a));
    }

    /**
     * Envia fora de transação (não segura bloqueios do banco durante a rede) e
     * registra o resultado na inscrição.
     */
    public Result send(PushSubscription subscription, PushMessage message, Urgency urgency, Duration ttl) {
        if (vapid == null) {
            return Result.FAILED;
        }
        Result result;
        if (!acceptable(subscription.endpoint)) {
            // Inscrição antiga, de antes da lista de serviços: desativada sem pedido.
            LOG.debugf("Inscrição %s com endereço fora dos serviços de push: desativada", subscription.id);
            record(subscription.id, Result.GONE);
            return Result.GONE;
        }
        try {
            URI endpoint = URI.create(subscription.endpoint);
            byte[] body = WebPushCrypto.encrypt(mapper.writeValueAsBytes(message),
                    WebPushCrypto.b64(subscription.p256dh), WebPushCrypto.b64(subscription.auth));
            HttpRequest request = HttpRequest.newBuilder(endpoint)
                    .timeout(Duration.ofSeconds(10))
                    .header("Content-Encoding", "aes128gcm")
                    .header("Content-Type", "application/octet-stream")
                    .header("TTL", String.valueOf(ttl.toSeconds()))
                    .header("Urgency", urgency == Urgency.HIGH ? "high" : "normal")
                    .header("Authorization", vapid.authorization(endpoint, Instant.now()))
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body))
                    .build();
            int status = http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
            result = status >= 200 && status < 300 ? Result.SENT : status == 404 || status == 410 ? Result.GONE
                    : Result.FAILED;
            if (result == Result.FAILED) {
                LOG.debugf("Push recusado (%d) para a inscrição %s", status, subscription.id);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            result = Result.FAILED;
        } catch (Exception e) {
            LOG.debugf(e, "Falha ao enviar push para a inscrição %s", subscription.id);
            result = Result.FAILED;
        }
        record(subscription.id, result);
        return result;
    }

    private void record(UUID subscriptionId, Result result) {
        QuarkusTransaction.requiringNew().run(() -> {
            PushSubscription s = PushSubscription.findById(subscriptionId);
            if (s == null) {
                return;
            }
            switch (result) {
                case SENT -> {
                    s.lastSuccessAt = Instant.now();
                    s.failures = 0;
                }
                case GONE -> s.disabledAt = Instant.now();
                case FAILED -> {
                    s.failures++;
                    if (s.failures >= MAX_FAILURES) {
                        s.disabledAt = Instant.now();
                    }
                }
            }
        });
    }
}
