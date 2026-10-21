package com.serenity.forum.search;

import com.serenity.forum.category.Category;
import com.serenity.forum.post.Post;
import com.serenity.forum.tag.Tag;
import com.serenity.forum.tag.TagAlias;
import com.serenity.forum.tag.ThreadTag;
import com.serenity.forum.thread.ForumThread;
import org.hibernate.action.spi.AfterTransactionCompletionProcess;
import org.hibernate.action.spi.BeforeTransactionCompletionProcess;
import org.hibernate.engine.spi.SessionImplementor;
import org.hibernate.engine.spi.SharedSessionContractImplementor;
import org.hibernate.event.spi.EventSource;
import org.hibernate.event.spi.PostDeleteEvent;
import org.hibernate.event.spi.PostDeleteEventListener;
import org.hibernate.event.spi.PostInsertEvent;
import org.hibernate.event.spi.PostInsertEventListener;
import org.hibernate.event.spi.PostUpdateEvent;
import org.hibernate.event.spi.PostUpdateEventListener;
import org.hibernate.persister.entity.EntityPersister;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Keeps the search index in step with the forum without a single call site
 * knowing about it (ADR 0025). Hibernate tells it which thread, message, tag,
 * alias or forum was written; it notes the ids per session and, right before
 * that same transaction commits —after the flush, so the tables already hold
 * the new text—, rewrites their index rows on the same connection. A rollback
 * therefore drops the index change with the rest; nothing is ever indexed that
 * was not committed. Reads of what changed check the dirty properties, so a
 * view counter or a reaction count ticking does not touch the index.
 */
public final class SearchIndexListener implements PostInsertEventListener, PostUpdateEventListener,
        PostDeleteEventListener {

    private final SearchIndexWriter writer;
    private final Map<UUID, Pending> pendingBySession = new ConcurrentHashMap<>();

    public SearchIndexListener(SearchIndexWriter writer) {
        this.writer = writer;
    }

    @Override
    public void onPostInsert(PostInsertEvent event) {
        Object entity = event.getEntity();
        if (entity instanceof Post post) {
            pending(event.getSession()).postIds.add(post.getId());
        } else if (entity instanceof ForumThread thread) {
            pending(event.getSession()).threadIds.add(thread.getId());
        } else if (entity instanceof ThreadTag link) {
            pending(event.getSession()).threadIds.add(link.getThread().getId());
        } else if (entity instanceof TagAlias alias) {
            pending(event.getSession()).tagIds.add(alias.getTag().getId());
        }
    }

    @Override
    public void onPostUpdate(PostUpdateEvent event) {
        Object entity = event.getEntity();
        if (entity instanceof Post post) {
            if (changed(event, "content")) {
                pending(event.getSession()).postIds.add(post.getId());
            }
        } else if (entity instanceof ForumThread thread) {
            if (changed(event, "title", "category")) {
                pending(event.getSession()).threadIds.add(thread.getId());
            }
        } else if (entity instanceof ThreadTag link) {
            pending(event.getSession()).threadIds.add(link.getThread().getId());
        } else if (entity instanceof Tag tag) {
            if (changed(event, "title", "slug")) {
                pending(event.getSession()).tagIds.add(tag.getId());
            }
        } else if (entity instanceof TagAlias alias) {
            pending(event.getSession()).tagIds.add(alias.getTag().getId());
        } else if (entity instanceof Category category) {
            if (changed(event, "name")) {
                pending(event.getSession()).categoryIds.add(category.getId());
            }
        }
    }

    @Override
    public void onPostDelete(PostDeleteEvent event) {
        // Threads and messages cascade their rows in SQL; what needs a hand
        // is a tag link or an alias going away, which changes a thread's
        // document without touching the thread row.
        Object entity = event.getEntity();
        if (entity instanceof ThreadTag link) {
            pending(event.getSession()).threadIds.add(link.getThread().getId());
        } else if (entity instanceof TagAlias alias) {
            pending(event.getSession()).tagIds.add(alias.getTag().getId());
        }
    }

    @Override
    public boolean requiresPostCommitHandling(EntityPersister persister) {
        return false;
    }

    private static boolean changed(PostUpdateEvent event, String... properties) {
        int[] dirty = event.getDirtyProperties();
        if (dirty == null) {
            // Hibernate could not tell (a detached merge, for instance): be safe and re-index.
            return true;
        }
        String[] names = event.getPersister().getPropertyNames();
        return Arrays.stream(dirty).mapToObj(index -> names[index])
                .anyMatch(name -> Arrays.asList(properties).contains(name));
    }

    private Pending pending(EventSource session) {
        return pendingBySession.computeIfAbsent(session.getSessionIdentifier(), key -> {
            Pending created = new Pending(key);
            session.getActionQueue().registerProcess((BeforeTransactionCompletionProcess) created);
            session.getActionQueue().registerProcess((AfterTransactionCompletionProcess) created);
            return created;
        });
    }

    /** The ids one transaction touched, flushed to the index just before it commits. */
    private final class Pending implements BeforeTransactionCompletionProcess, AfterTransactionCompletionProcess {

        private final UUID sessionId;
        private final Set<Long> threadIds = new LinkedHashSet<>();
        private final Set<Long> postIds = new LinkedHashSet<>();
        private final Set<Long> tagIds = new LinkedHashSet<>();
        private final Set<Long> categoryIds = new LinkedHashSet<>();

        private Pending(UUID sessionId) {
            this.sessionId = sessionId;
        }

        @Override
        public void doBeforeTransactionCompletion(SessionImplementor session) {
            // Registered once per transaction: removing it here lets the next
            // transaction of the same session start a fresh set.
            pendingBySession.remove(sessionId);
            session.doWork(connection -> {
                JdbcTemplate jdbc = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
                writer.indexThreads(jdbc, threadIds);
                writer.indexPosts(jdbc, postIds);
                writer.indexThreadsOfTags(jdbc, tagIds);
                for (Long categoryId : categoryIds) {
                    writer.indexCategoryName(jdbc, categoryId);
                }
            });
        }

        @Override
        public void doAfterTransactionCompletion(boolean success, SharedSessionContractImplementor session) {
            // A rollback never reaches the step above; drop the note either way.
            pendingBySession.remove(sessionId);
        }
    }
}
