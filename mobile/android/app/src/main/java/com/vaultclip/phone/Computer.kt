package com.vaultclip.phone

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * The computer this phone is connected to: where it can be ("192.168.1.4:47830", likeliest first), and its token.
 * Its `.local` name is among them; Android looks such names up from version 12 on, before that the numbers have to do.
 */
data class Computer(val hosts: List<String>, val token: String)

/** What the code on the computer's screen says: an address in this network and a one-time code. */
data class PairingCode(val host: String, val code: String) {
    companion object {
        /** `http://192.168.1.4:47830/#ABCD2345` */
        fun scanned(text: String): PairingCode? {
            val uri = runCatching { URI(text) }.getOrNull() ?: return null
            if (uri.scheme != "http" || uri.host == null) return null
            return typed(if (uri.port > 0) "${uri.host}:${uri.port}" else uri.host, uri.fragment ?: "")
        }

        fun typed(address: String, code: String): PairingCode? {
            var host = address.trim().lowercase().removePrefix("http://").removeSuffix("/")
            if (':' !in host) host += ":47830"
            val clean = code.uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }
            return if (clean.length == 8 && isAtHome(host)) PairingCode(host, clean) else null
        }

        /** Only addresses inside a private network: a code from somewhere else must not send this phone out. */
        fun isAtHome(host: String): Boolean {
            val (name, port) = host.split(':').takeIf { it.size == 2 } ?: return false
            if ((port.toIntOrNull() ?: 0) !in 1..65535) return false
            if (Regex("[a-z0-9-]{1,63}\\.local").matches(name)) return true
            val n = name.split('.').map { it.toIntOrNull()?.takeIf { v -> v in 0..255 } ?: return false }
            if (n.size != 4) return false
            return when (n[0]) {
                10, 127 -> true
                192 -> n[1] == 168
                169 -> n[1] == 254
                172 -> n[1] in 16..31
                100 -> n[1] in 64..127
                else -> false
            }
        }
    }
}

/** Private to the app and left out of backups (no_backup.xml). */
class Store(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("computer", Context.MODE_PRIVATE)

    var computer: Computer?
        get() {
            val token = prefs.getString("token", null) ?: return null
            val hosts = JSONArray(prefs.getString("hosts", "[]"))
            return Computer(List(hosts.length()) { hosts.getString(it) }, token)
        }
        set(value) = prefs.edit().apply {
            if (value == null) remove("token").remove("hosts")
            else putString("token", value.token).putString("hosts", JSONArray(value.hosts).toString())
        }.apply()

    /** Links shared while the computer was off. They go out the next time it is found. */
    var outbox: List<String>
        get() = JSONArray(prefs.getString("outbox", "[]")).let { list -> List(list.length()) { list.getString(it) } }
        set(value) = prefs.edit().putString("outbox", JSONArray(value.takeLast(100)).toString()).apply()

    fun keep(link: String) = synchronized(Store::class.java) { if (link !in outbox) outbox = outbox + link }
    fun drop(link: String) = synchronized(Store::class.java) { outbox = outbox - link }
}

sealed class ComputerException : IOException() {
    class Unreachable : ComputerException()
    class NotPaired : ComputerException()
    class WrongCode : ComputerException()
    class Expired : ComputerException()
    class SlowDown : ComputerException()
    /** The computer's own words, in its language. */
    class Said(val words: String) : ComputerException()
}

/** Blocking calls; run them off the main thread. */
object Client {
    private fun open(host: String, path: String, token: String?, timeoutMs: Int): HttpURLConnection {
        val connection = URL("http://$host$path").openConnection() as HttpURLConnection
        connection.connectTimeout = timeoutMs
        connection.readTimeout = timeoutMs
        connection.instanceFollowRedirects = false
        if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
        return connection
    }

    private class Answer(val status: Int, val json: JSONObject)

    private fun ask(host: String, path: String, token: String? = null, body: JSONObject? = null, timeoutMs: Int = 8000): Answer {
        var connection: HttpURLConnection? = null
        try {
            connection = open(host, path, token, timeoutMs)
            if (body != null) {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val status = connection.responseCode
            if (status == 401) throw ComputerException.NotPaired()
            val stream = if (status < 400) connection.inputStream else connection.errorStream
            return Answer(status, JSONObject(stream?.use { it.readBytes().decodeToString() } ?: "{}"))
        } catch (e: ComputerException) {
            throw e
        } catch (_: Exception) {
            // No answer, or something else answers at this address (a router's page, another program).
            throw ComputerException.Unreachable()
        } finally {
            connection?.disconnect()
        }
    }

    private fun hostsOf(answer: JSONObject, first: String, fallback: List<String> = emptyList()): List<String> {
        val list = answer.optJSONArray("hosts")?.let { a -> List(a.length()) { a.getString(it) } } ?: fallback
        return listOf(first) + list.filter { it != first && PairingCode.isAtHome(it) }
    }

    fun pair(code: PairingCode, name: String): Computer {
        val answer = ask(code.host, "/api/pair", body = JSONObject().put("code", code.code).put("name", name)).json
        val token = answer.optString("token")
        if (answer.optBoolean("ok") && token.isNotEmpty()) return Computer(hostsOf(answer, code.host), token)
        throw when (answer.optString("reason")) {
            "expired" -> ComputerException.Expired()
            "slow_down" -> ComputerException.SlowDown()
            else -> ComputerException.WrongCode()
        }
    }

    /**
     * Our computer, or something else that has its address on this network? It signs our question with what only
     * it knows about our token, so the token itself is never shown to a stranger.
     */
    private fun recognise(host: String, token: String) {
        fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
        fun sha256(text: String) = hex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))
        val hash = sha256(token)
        val nonce = hex(ByteArray(16).also { SecureRandom().nextBytes(it) })
        val answer = ask(host, "/api/hello?id=${sha256(hash).take(16)}&nonce=$nonce", timeoutMs = 5000)
        if (answer.status != 200 || answer.json.optString("app") != "VaultClip") throw ComputerException.Unreachable()
        if (!answer.json.optBoolean("known")) throw ComputerException.NotPaired()
        val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(hash.toByteArray(), "HmacSHA256")) }
        if (answer.json.optString("proof") != hex(mac.doFinal(nonce.toByteArray()))) throw ComputerException.Unreachable()
    }

    /** Asks all known addresses at once; the first that knows this phone is the computer. */
    fun find(computer: Computer): Pair<String, Computer> {
        val hosts = computer.hosts.filter(PairingCode::isAtHome)
        if (hosts.isEmpty()) throw ComputerException.Unreachable()
        val pool = Executors.newFixedThreadPool(hosts.size)
        try {
            val race = ExecutorCompletionService<Pair<String, Result<JSONObject>>>(pool)
            for (host in hosts) race.submit {
                host to runCatching {
                    recognise(host, computer.token)
                    ask(host, "/api/me", computer.token, timeoutMs = 5000).json
                }
            }
            var refused = false
            repeat(hosts.size) {
                val (host, result) = race.poll(24, TimeUnit.SECONDS)?.get() ?: throw ComputerException.Unreachable()
                result.onSuccess { return host to Computer(hostsOf(it, host, computer.hosts), computer.token) }
                if (result.exceptionOrNull() is ComputerException.NotPaired) refused = true
            }
            throw if (refused) ComputerException.NotPaired() else ComputerException.Unreachable()
        } finally {
            pool.shutdownNow()
        }
    }

    fun send(link: String, host: String, token: String) {
        val answer = ask(host, "/api/send", token, JSONObject().put("url", link), 12_000)
        if (answer.json.optBoolean("ok")) return
        // Too many at once, or trouble on the computer: the link is fine and can go later.
        if (answer.status == 429 || answer.status >= 500) throw ComputerException.Unreachable()
        throw ComputerException.Said(answer.json.optString("error"))
    }

    /** The clip's file as a stream; the caller closes it. */
    fun media(id: String, host: String, token: String): HttpURLConnection {
        val connection = open(host, "/api/media/$id?download", token, 60_000)
        if (connection.responseCode != 200) {
            connection.disconnect()
            throw ComputerException.Unreachable()
        }
        return connection
    }

    fun emptyOutbox(store: Store, host: String, token: String) {
        for (link in store.outbox) {
            try {
                send(link, host, token)
            } catch (_: ComputerException.Said) {
                // The computer looked at it and said no; asking again changes nothing.
            } catch (_: ComputerException) {
                return
            }
            store.drop(link)
        }
    }
}
