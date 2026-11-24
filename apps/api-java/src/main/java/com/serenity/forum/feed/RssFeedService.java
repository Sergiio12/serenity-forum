package com.serenity.forum.feed;

import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Builds the RSS 2.0 feed of the latest forum activity so members can follow
 * Serenity from any feed reader.
 */
@Service
public class RssFeedService {

    private static final int FEED_SIZE = 20;

    private static final int EXCERPT_LENGTH = 280;

    private static final DateTimeFormatter RFC_822 = DateTimeFormatter
            .ofPattern("EEE, dd MMM yyyy HH:mm:ss 'GMT'", Locale.US)
            .withZone(ZoneId.of("GMT"));

    private final ForumThreadRepository threads;
    private final PostRepository posts;
    private final String publicBaseUrl;
    private final ServerMessages messages;

    public RssFeedService(ForumThreadRepository threads, PostRepository posts,
            @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl,
            ServerMessages messages) {
        this.threads = threads;
        this.posts = posts;
        this.publicBaseUrl = publicBaseUrl;
        this.messages = messages;
    }

    /**
     * The whole RSS document: channel metadata plus one item per recent thread.
     * The fixed texts follow the request language (the titles and messages
     * are quoted as written); the controller marks the answer as varying on it.
     */
    @Transactional(readOnly = true)
    public String render() {
        Locale locale = LocaleContextHolder.getLocale();
        List<ForumThread> latest = threads.findLatestForFeed(PageRequest.of(0, FEED_SIZE));
        // The opening message of every item in one read; two openers with the
        // same instant (the demo seed) keep the first one seen.
        Map<Long, Post> openers = new HashMap<>();
        if (!latest.isEmpty()) {
            for (Post post : posts.findOpeningPosts(latest.stream().map(ForumThread::getId).toList())) {
                openers.putIfAbsent(post.getThread().getId(), post);
            }
        }
        StringBuilder xml = new StringBuilder(4096);
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<rss version=\"2.0\">\n<channel>\n")
                .append("  <title>").append(escape(messages.translate("Serenity — Foro de salud mental", locale)))
                .append("</title>\n")
                .append("  <link>").append(escape(publicBaseUrl)).append("</link>\n")
                .append("  <description>")
                .append(escape(messages.translate("Lo último que se habla en la comunidad de Serenity.", locale)))
                .append("</description>\n")
                .append("  <language>").append(locale.getLanguage()).append("</language>\n");
        for (ForumThread thread : latest) {
            renderItem(xml, thread, openers.get(thread.getId()), locale);
        }
        xml.append("</channel>\n</rss>\n");
        return xml.toString();
    }

    private void renderItem(StringBuilder xml, ForumThread thread, Post opener, Locale locale) {
        String link = publicBaseUrl + "/t/" + thread.getId();
        xml.append("  <item>\n")
                .append("    <title>").append(escape(thread.getTitle())).append("</title>\n")
                .append("    <link>").append(escape(link)).append("</link>\n")
                .append("    <guid isPermaLink=\"true\">").append(escape(link)).append("</guid>\n")
                .append("    <pubDate>").append(RFC_822.format(thread.getLastPostAt())).append("</pubDate>\n")
                .append("    <description>").append(escape(descriptionOf(thread, opener, locale)))
                .append("</description>\n")
                .append("  </item>\n");
    }

    private String descriptionOf(ForumThread thread, Post opener, Locale locale) {
        String author = thread.getAuthor().getUsername();
        String board = thread.getCategory().getName();
        // The feed is read by nobody in particular, so it shows what a guest
        // would see: a first message still held in the quarantine is not quoted,
        // and one its author covered as sensitive keeps the cover (S-113) —the
        // reader opens it in the forum, where the warning comes first.
        String excerpt = Optional.ofNullable(opener)
                .filter(post -> !post.isQuarantined())
                .map(post -> post.isSensitiveContent()
                        ? messages.translate(
                                "Su autor marcó el mensaje como contenido sensible: léelo en el foro cuando quieras.",
                                locale)
                        : clip(post.getContent()))
                .orElse("");
        return messages.translate("Abierto por {0} en «{1}».", locale, author, board) + " " + excerpt;
    }

    private static String clip(String content) {
        return content.length() > EXCERPT_LENGTH ? content.substring(0, EXCERPT_LENGTH) + "…" : content;
    }

    private String escape(String raw) {
        return raw.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&apos;");
    }
}
