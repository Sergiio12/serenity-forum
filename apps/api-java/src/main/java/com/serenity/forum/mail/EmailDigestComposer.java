package com.serenity.forum.mail;

import com.serenity.forum.post.PostRepository;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.tag.TagWatch;
import com.serenity.forum.tag.TagWatchRepository;
import com.serenity.forum.tag.ThreadTagRepository;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.watch.ThreadWatch;
import com.serenity.forum.watch.ThreadWatchRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Writes the body of one member's weekly digest. Public titles only: what the
 * member watches, what is new under the tags they follow and what the whole
 * board talked about most. Never private messages, never safety matters, never
 * excerpts —a mailbox is not the forum and keeps things for longer. When
 * there is nothing to tell, there is no mail.
 */
@Component
public class EmailDigestComposer {

    private static final int MAX_WATCHED = 10;
    private static final int MAX_TAGGED = 8;
    private static final int MAX_TRENDING = 5;
    private static final int WATCH_SCAN = 100;

    private final ThreadWatchRepository threadWatches;
    private final TagWatchRepository tagWatches;
    private final ThreadTagRepository threadTags;
    private final PostRepository posts;
    private final ThreadService threads;
    private final SiteConfigService site;
    private final String publicBaseUrl;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public EmailDigestComposer(ThreadWatchRepository threadWatches, TagWatchRepository tagWatches,
            ThreadTagRepository threadTags, PostRepository posts, ThreadService threads, SiteConfigService site,
            @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl) {
        this.threadWatches = threadWatches;
        this.tagWatches = tagWatches;
        this.threadTags = threadTags;
        this.posts = posts;
        this.threads = threads;
        this.site = site;
        this.publicBaseUrl = publicBaseUrl.endsWith("/")
                ? publicBaseUrl.substring(0, publicBaseUrl.length() - 1) : publicBaseUrl;
    }

    /** One line of the digest: a thread and what happened to it. */
    public record Entry(long threadId, String title, String note) {
    }

    /** The digest, already split in its blocks, so a test can look at each. */
    public record Digest(List<Entry> watched, List<Entry> tagged, List<Entry> trending, long unread) {

        public boolean isEmpty() {
            return watched.isEmpty() && tagged.isEmpty() && trending.isEmpty();
        }
    }

    /**
     * Collects the member's digest since {@code since}. Empty when none of the
     * three blocks has anything, whatever the unread count says: a mail that
     * only says "you have notifications" is noise.
     */
    @Transactional(readOnly = true)
    public Optional<Digest> compose(ForumUser user, Instant since, long unread) {
        List<Entry> watched = watchedActivity(user, since);
        Set<Long> seen = new HashSet<>();
        watched.forEach(entry -> seen.add(entry.threadId()));
        List<Entry> tagged = newInWatchedTags(user, since, seen);
        List<Entry> trending = threads.trending(MAX_TRENDING).stream()
                .filter(item -> !seen.contains(item.id()))
                .map(item -> new Entry(item.id(), item.title(), replies(item)))
                .toList();
        Digest digest = new Digest(watched, tagged, trending, unread);
        return digest.isEmpty() ? Optional.empty() : Optional.of(digest);
    }

    /** Renders the digest as the plain-text body the member receives. */
    public String render(ForumUser user, Digest digest, String unsubscribeUrl) {
        String siteName = site.current().siteName();
        StringBuilder out = new StringBuilder();
        out.append("Hola ").append(user.getUsername()).append(",\n\n");
        out.append("Este es tu resumen semanal de ").append(siteName)
                .append(". Solo recoge conversaciones públicas: nunca mensajes privados.\n");
        block(out, "HILOS QUE SIGUES CON ACTIVIDAD", digest.watched());
        block(out, "NUEVOS HILOS EN LAS ETIQUETAS QUE SIGUES", digest.tagged());
        block(out, "LO MÁS COMENTADO ESTA SEMANA", digest.trending());
        if (digest.unread() > 0) {
            out.append('\n').append("Tienes ").append(digest.unread())
                    .append(digest.unread() == 1 ? " aviso sin leer: " : " avisos sin leer: ")
                    .append(publicBaseUrl).append("/notificaciones\n");
        }
        out.append('\n').append("Si una semana prefieres no mirar, no pasa nada: el foro seguirá aquí. ")
                .append("Si lo estás pasando mal ahora mismo, en ").append(publicBaseUrl)
                .append("/ayuda tienes recursos y teléfonos de apoyo.\n");
        out.append("\n--\n")
                .append("Recibes este correo porque lo pediste en Ajustes › Correo y confirmaste tu dirección.\n")
                .append("Darte de baja con un clic: ").append(unsubscribeUrl).append('\n')
                .append("Cambiar la preferencia: ").append(publicBaseUrl).append("/ajustes\n");
        return out.toString();
    }

    /** The subject line of the digest. */
    public String subject() {
        return "Tu resumen semanal de " + site.current().siteName();
    }

    private List<Entry> watchedActivity(ForumUser user, Instant since) {
        List<ThreadWatch> watches = threadWatches.findByUserId(user.getId(), PageRequest.of(0, WATCH_SCAN))
                .getContent();
        Map<Long, ForumThread> active = new HashMap<>();
        for (ThreadWatch watch : watches) {
            ForumThread thread = watch.getThread();
            if (!thread.isDeleted() && !thread.isAwaitingReview() && thread.getLastPostAt().isAfter(since)) {
                active.put(thread.getId(), thread);
            }
        }
        if (active.isEmpty()) {
            return List.of();
        }
        return posts.countNewByThreadIds(active.keySet(), since).stream()
                .map(row -> new Entry((Long) row[0], active.get((Long) row[0]).getTitle(),
                        messages(((Number) row[1]).longValue())))
                .sorted((a, b) -> Long.compare(b.threadId(), a.threadId()))
                .limit(MAX_WATCHED)
                .toList();
    }

    private List<Entry> newInWatchedTags(ForumUser user, Instant since, Set<Long> seen) {
        List<Long> tagIds = tagWatches.findByUserId(user.getId()).stream()
                .map(TagWatch::getTag).map(tag -> tag.getId()).toList();
        if (tagIds.isEmpty()) {
            return List.of();
        }
        return threadTags.findNewThreadsWithTagIds(tagIds, since, PageRequest.of(0, MAX_TAGGED)).stream()
                .filter(thread -> seen.add(thread.getId()))
                .map(thread -> new Entry(thread.getId(), thread.getTitle(), "en " + thread.getCategory().getName()))
                .toList();
    }

    private void block(StringBuilder out, String heading, List<Entry> entries) {
        if (entries.isEmpty()) {
            return;
        }
        out.append('\n').append(heading).append('\n');
        for (Entry entry : entries) {
            out.append("- ").append(entry.title()).append(" (").append(entry.note()).append(")\n  ")
                    .append(publicBaseUrl).append("/t/").append(entry.threadId()).append('\n');
        }
    }

    private static String messages(long count) {
        return count == 1 ? "1 respuesta nueva" : count + " respuestas nuevas";
    }

    private static String replies(ThreadListItemDto item) {
        return item.replyCount() == 1 ? "1 respuesta" : item.replyCount() + " respuestas";
    }
}
