package com.serenity.forum.feed;

import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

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

    public RssFeedService(ForumThreadRepository threads, PostRepository posts,
            @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl) {
        this.threads = threads;
        this.posts = posts;
        this.publicBaseUrl = publicBaseUrl;
    }

    /**
     * The whole RSS document: channel metadata plus one item per recent thread.
     */
    @Transactional(readOnly = true)
    public String render() {
        List<ForumThread> latest = threads.findTop20ByDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc();
        StringBuilder xml = new StringBuilder(4096);
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
                .append("<rss version=\"2.0\">\n<channel>\n")
                .append("  <title>Serenity — Foro de salud mental</title>\n")
                .append("  <link>").append(escape(publicBaseUrl)).append("</link>\n")
                .append("  <description>Lo último que se habla en la comunidad de Serenity.</description>\n")
                .append("  <language>es</language>\n");
        for (ForumThread thread : latest) {
            renderItem(xml, thread);
        }
        xml.append("</channel>\n</rss>\n");
        return xml.toString();
    }

    private void renderItem(StringBuilder xml, ForumThread thread) {
        String link = publicBaseUrl + "/t/" + thread.getId();
        xml.append("  <item>\n")
                .append("    <title>").append(escape(thread.getTitle())).append("</title>\n")
                .append("    <link>").append(escape(link)).append("</link>\n")
                .append("    <guid isPermaLink=\"true\">").append(escape(link)).append("</guid>\n")
                .append("    <pubDate>").append(RFC_822.format(thread.getLastPostAt())).append("</pubDate>\n")
                .append("    <description>").append(escape(descriptionOf(thread))).append("</description>\n")
                .append("  </item>\n");
    }

    private String descriptionOf(ForumThread thread) {
        String author = thread.getAuthor().getUsername();
        String board = thread.getCategory().getName();
        // The feed is read by nobody in particular, so it shows what a guest
        // would see: a first message still held in the quarantine is not quoted.
        String excerpt = posts.findFirstByThreadIdOrderByCreatedAtAsc(thread.getId())
                .filter(post -> !post.isQuarantined())
                .map(Post::getContent)
                .map(content -> content.length() > EXCERPT_LENGTH
                        ? content.substring(0, EXCERPT_LENGTH) + "…"
                        : content)
                .orElse("");
        return "Abierto por " + author + " en «" + board + "». " + excerpt;
    }

    private String escape(String raw) {
        return raw.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&apos;");
    }
}
