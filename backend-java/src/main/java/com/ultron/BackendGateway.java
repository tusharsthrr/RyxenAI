package com.ultron;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/** Local API boundary. Authentication is persistent and account chat is session-protected. */
public final class BackendGateway {
    private static final HttpClient CLIENT = HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(5)).build();
    private static final String AI_URL = System.getenv().getOrDefault("AI_ENGINE_URL", "http://127.0.0.1:8000");
    private static final Path USER_FILE = Paths.get(".runtime", "auth", "users.db");
    private static final Map<String, User> USERS = new ConcurrentHashMap<>();
    private static final Map<String, User> SESSIONS = new ConcurrentHashMap<>();
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern FIELD = Pattern.compile("\\\"([a-zA-Z]+)\\\"\\s*:\\s*\\\"((?:\\\\.|[^\\\"])*)\\\"");
    private record User(String username, String displayName, String email, byte[] salt, byte[] hash) {}

    public static void main(String[] args) throws IOException {
        System.setProperty("sun.net.httpserver.maxReqTime", "15");
        loadUsers();
        int port = Integer.parseInt(System.getenv().getOrDefault("JAVA_PORT", "8080"));
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/api/health", BackendGateway::health);
        server.createContext("/api/auth/register", BackendGateway::register);
        server.createContext("/api/auth/login", BackendGateway::login);
        server.createContext("/api/auth/session", BackendGateway::session);
        server.createContext("/api/auth/logout", BackendGateway::logout);
        server.createContext("/api/chat", BackendGateway::chat);
        server.createContext("/api/guest/chat", BackendGateway::guest);
        server.setExecutor(java.util.concurrent.Executors.newFixedThreadPool(12)); server.start();
        System.out.println("RyxenAI Java gateway listening on http://127.0.0.1:" + port);
    }

    private static void health(HttpExchange exchange) throws IOException {
        try {
            HttpRequest request = HttpRequest.newBuilder().uri(URI.create(AI_URL + "/health")).timeout(java.time.Duration.ofSeconds(3)).GET().build();
            HttpResponse<String> ai = CLIENT.send(request, HttpResponse.BodyHandlers.ofString());
            if (ai.statusCode() != 200) throw new IOException("Engine health failed");
            respond(exchange, 200, "{\"status\":\"ok\",\"service\":\"java-gateway\",\"ai\":" + ai.body() + "}");
        } catch (Exception error) { respond(exchange, 200, "{\"status\":\"ok\",\"service\":\"java-gateway\",\"ai\":{\"status\":\"unavailable\"}}"); }
    }

    private static synchronized void register(HttpExchange exchange) throws IOException {
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) { respond(exchange, 405, "{\"detail\":\"POST is required\"}"); return; }
        Map<String, String> fields = fields(readAll(exchange.getRequestBody()));
        String name = fields.getOrDefault("name", "").trim(), username = fields.getOrDefault("username", "").trim().toLowerCase(), email = fields.getOrDefault("email", "").trim().toLowerCase(), password = fields.getOrDefault("password", "");
        if (name.length() < 2 || username.length() < 3 || !email.contains("@") || password.length() < 10) { respond(exchange, 400, "{\"detail\":\"Name, username, valid email, and a password of at least 10 characters are required.\"}"); return; }
        if (!username.matches("[a-z0-9_.-]+")) { respond(exchange, 400, "{\"detail\":\"Username may contain lowercase letters, numbers, dots, dashes, and underscores.\"}"); return; }
        if (USERS.values().stream().anyMatch(user -> user.username().equals(username) || user.email().equals(email))) { respond(exchange, 409, "{\"detail\":\"That username or email is already registered.\"}"); return; }
        byte[] salt = new byte[16]; RANDOM.nextBytes(salt); User user = new User(username, name, email, salt, hash(password.toCharArray(), salt)); USERS.put(username, user); saveUsers();
        setCookie(exchange, createSession(user)); respond(exchange, 201, userJson(user));
    }

    private static void login(HttpExchange exchange) throws IOException {
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) { respond(exchange, 405, "{\"detail\":\"POST is required\"}"); return; }
        Map<String, String> fields = fields(readAll(exchange.getRequestBody())); String identifier = fields.getOrDefault("identifier", "").trim().toLowerCase();
        User user = USERS.values().stream().filter(item -> item.username().equals(identifier) || item.email().equals(identifier)).findFirst().orElse(null);
        if (user == null || !MessageDigest.isEqual(user.hash(), hash(fields.getOrDefault("password", "").toCharArray(), user.salt()))) { respond(exchange, 401, "{\"detail\":\"Invalid access credentials.\"}"); return; }
        setCookie(exchange, createSession(user)); respond(exchange, 200, userJson(user));
    }

    private static void session(HttpExchange exchange) throws IOException { User user = currentUser(exchange); if (user == null) { respond(exchange, 401, "{\"detail\":\"Authentication required.\"}"); return; } respond(exchange, 200, userJson(user)); }
    private static void logout(HttpExchange exchange) throws IOException { String token = cookie(exchange, "ultron_session"); if (token != null) SESSIONS.remove(token); exchange.getResponseHeaders().add("Set-Cookie", "ultron_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Strict"); respond(exchange, 200, "{\"ok\":true}"); }

    // Vite is a loopback proxy. All users behind it share the same budget.
    private static final int ALLOWANCE = Integer.parseInt(System.getenv().getOrDefault("GUEST_PER_DAY", "20"));
    private static final int RATE = Integer.parseInt(System.getenv().getOrDefault("GUEST_PER_MINUTE", "5"));
    private static final Map<String, Budget> BUDGETS = new ConcurrentHashMap<>();

    private static final class Budget {
        private final java.util.Deque<Long> attempts = new java.util.ArrayDeque<>();

        synchronized String reserve() {
            long now = System.currentTimeMillis();
            while (!attempts.isEmpty() && attempts.peek() <= now - 86_400_000L) attempts.remove();
            if (attempts.size() >= ALLOWANCE) return "Daily guest allowance reached. Sign in or try again later.";
            if (attempts.stream().filter(time -> time > now - 60_000L).count() >= RATE)
                return "Guest rate limit reached. Wait a minute before trying again.";
            attempts.add(now);
            return null;
        }
    }

    private static void guest(HttpExchange exchange) throws IOException {
        forward(exchange, true);
    }

    private static void chat(HttpExchange exchange) throws IOException {
        User user = currentUser(exchange);
        String expected = exchange.getRequestHeaders().getFirst("X-Ultron-Account");
        if (user == null || (expected != null && !user.username().equals(expected))) {
            respond(exchange, 401, "{\"detail\":\"Authentication required.\"}");
            return;
        }
        forward(exchange, false);
    }

    private static void forward(HttpExchange exchange, boolean guest) throws IOException {
        if (!"POST".equals(exchange.getRequestMethod())) {
            respond(exchange, 405, "{\"detail\":\"POST is required.\"}");
            return;
        }
        if (guest) {
            String peer = exchange.getRemoteAddress().getAddress().getHostAddress();
            String limit = BUDGETS.computeIfAbsent(peer, key -> new Budget()).reserve();
            if (limit != null) {
                respond(exchange, 429, "{\"detail\":\"" + limit + "\"}");
                return;
            }
        }
        int max = guest ? 49152 : 700000;
        byte[] body = exchange.getRequestBody().readNBytes(max + 1);
        if (body.length == 0 || body.length > max) {
            respond(exchange, 413, "{\"detail\":\"Request outside size limit. Shorten your message.\"}");
            return;
        }
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(AI_URL + (guest ? "/v1/guest" : "/v1/chat")))
                .timeout(java.time.Duration.ofSeconds(guest ? 30 : 50))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
            var response = CLIENT.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (var stream = response.body()) {
                if (response.headers().firstValue("Content-Type").orElse("").startsWith("application/x-ndjson")) {
                    exchange.getResponseHeaders().set("Content-Type", "application/x-ndjson");
                    exchange.getResponseHeaders().set("Cache-Control", "no-store");
                    exchange.sendResponseHeaders(200, 0);
                    try (var output = exchange.getResponseBody()) {
                        byte[] buffer = new byte[4096];
                        for (int count; (count = stream.read(buffer)) != -1;) {
                            output.write(buffer, 0, count);
                            output.flush();
                        }
                    } catch (IOException disconnected) { exchange.close(); }
                } else if (response.statusCode() == 422)
                    respond(exchange, 422, "{\"detail\":\"Invalid message format or length.\"}");
                else respond(exchange, response.statusCode(), new String(stream.readAllBytes(), StandardCharsets.UTF_8));
            }
        } catch (java.net.http.HttpTimeoutException error) {
            respond(exchange, 504, "{\"detail\":\"The engine timed out. Try again.\"}");
        } catch (Exception error) {
            if (error instanceof InterruptedException) Thread.currentThread().interrupt();
            respond(exchange, 503, "{\"detail\":\"Engine unavailable. Check the connection and retry.\"}");
        }
    }

    private static User currentUser(HttpExchange exchange) { String token = cookie(exchange, "ultron_session"); return token == null ? null : SESSIONS.get(token); }
    private static String createSession(User user) { String token = UUID.randomUUID().toString(); SESSIONS.put(token, user); return token; }
    private static void setCookie(HttpExchange exchange, String token) { exchange.getResponseHeaders().add("Set-Cookie", "ultron_session=" + token + "; HttpOnly; Path=/; SameSite=Strict"); }
    private static String cookie(HttpExchange exchange, String name) { for (String header : exchange.getRequestHeaders().getOrDefault("Cookie", List.of())) for (String item : header.split(";")) { String[] pair = item.trim().split("=", 2); if (pair.length == 2 && pair[0].equals(name)) return pair[1]; } return null; }
    private static Map<String, String> fields(String json) { Map<String, String> result = new java.util.HashMap<>(); Matcher matcher = FIELD.matcher(json); while (matcher.find()) result.put(matcher.group(1), matcher.group(2).replace("\\\"", "\"")); return result; }
    private static String userJson(User user) { return "{\"username\":\"" + json(user.username()) + "\",\"displayName\":\"" + json(user.displayName()) + "\",\"email\":\"" + json(user.email()) + "\"}"; }
    private static String json(String value) { return value.replace("\\", "\\\\").replace("\"", "\\\""); }
    private static byte[] hash(char[] password, byte[] salt) { try { PBEKeySpec spec = new PBEKeySpec(password, salt, 120_000, 256); return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); } catch (Exception error) { throw new IllegalStateException("Password hashing unavailable", error); } }
    private static void loadUsers() { try { if (!Files.exists(USER_FILE)) return; for (String line : Files.readAllLines(USER_FILE)) { String[] parts = line.split("\\|", -1); if (parts.length == 5) USERS.put(parts[0], new User(parts[0], decode(parts[1]), decode(parts[2]), Base64.getDecoder().decode(parts[3]), Base64.getDecoder().decode(parts[4]))); } } catch (IOException error) { throw new IllegalStateException("Could not load authentication store", error); } }
    private static void saveUsers() throws IOException { Files.createDirectories(USER_FILE.getParent()); StringBuilder output = new StringBuilder(); for (User user : USERS.values()) output.append(user.username()).append('|').append(encode(user.displayName())).append('|').append(encode(user.email())).append('|').append(Base64.getEncoder().encodeToString(user.salt())).append('|').append(Base64.getEncoder().encodeToString(user.hash())).append('\n'); Files.writeString(USER_FILE, output.toString(), StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING); }
    private static String encode(String value) { return Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8)); }
    private static String decode(String value) { return new String(Base64.getUrlDecoder().decode(value), StandardCharsets.UTF_8); }
    private static String readAll(InputStream input) throws IOException { return new String(input.readAllBytes(), StandardCharsets.UTF_8); }
    private static void respond(HttpExchange exchange, int status, String body) throws IOException { byte[] bytes = body.getBytes(StandardCharsets.UTF_8); exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8"); exchange.getResponseHeaders().set("Cache-Control", "no-store"); exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "http://127.0.0.1:5173"); exchange.sendResponseHeaders(status, bytes.length); try (var output = exchange.getResponseBody()) { output.write(bytes); } }
}
