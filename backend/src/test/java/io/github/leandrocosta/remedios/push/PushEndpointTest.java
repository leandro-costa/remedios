package io.github.leandrocosta.remedios.push;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** O endereço de push vem do aparelho: só serviços de push dos navegadores (contra SSRF). */
class PushEndpointTest {

    private final PushService push = service(false);

    private static PushService service(boolean allowInsecure) {
        try {
            return new PushService(new ObjectMapper(), Optional.empty(), Optional.empty(), "mailto:teste@example.com",
                    allowInsecure, List.of("fcm.googleapis.com", "updates.push.services.mozilla.com",
                            ".push.apple.com", ".notify.windows.com"));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void acceptsBrowserPushServices() {
        assertTrue(push.acceptable("https://fcm.googleapis.com/fcm/send/abc"));
        assertTrue(push.acceptable("https://FCM.googleapis.com/fcm/send/abc"));
        assertTrue(push.acceptable("https://updates.push.services.mozilla.com/wpush/v2/abc"));
        assertTrue(push.acceptable("https://web.push.apple.com/abc"));
        assertTrue(push.acceptable("https://wns2-bl2p.notify.windows.com/w/?token=abc"));
        assertTrue(push.acceptable("https://fcm.googleapis.com:443/fcm/send/abc"));
    }

    @Test
    void refusesInternalOrUnknownHosts() {
        for (String endpoint : List.of(
                "https://10.0.0.5:8443/x",
                "https://127.0.0.1/x",
                "https://localhost/x",
                "https://169.254.169.254/latest/meta-data",
                "https://[::1]/x",
                "https://push.example.com/x",
                "https://fcm.googleapis.com.evil.example/x",
                "https://evilfcm.googleapis.com/x",
                "https://push.apple.com/x",
                "https://fcm.googleapis.com:8443/x",
                "https://user@fcm.googleapis.com/x",
                "http://fcm.googleapis.com/x",
                "ftp://fcm.googleapis.com/x",
                "não é endereço",
                "")) {
            assertFalse(push.acceptable(endpoint), endpoint);
        }
        assertFalse(push.acceptable(null));
    }

    @Test
    void testServersOnlyWhenInsecureIsAllowed() {
        assertTrue(service(true).acceptable("http://127.0.0.1:1234/push"));
        assertFalse(push.acceptable("http://127.0.0.1:1234/push"));
    }
}
