package com.serenity.forum.search;

import com.serenity.forum.category.Category;
import com.serenity.forum.post.Post;
import com.serenity.forum.tag.TagAlias;
import com.serenity.forum.tag.ThreadTag;
import com.serenity.forum.thread.ForumThread;
import jakarta.persistence.criteria.Fetch;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;

/**
 * Criteria for the filtered keyword search. One query per content type
 * whatever the filters, with the fetches the list mappers need; the count
 * variant skips the fetches because a count cannot carry them.
 */
final class SearchSpecifications {

    private SearchSpecifications() {
    }

    /**
     * Visible threads matching the keyword by title, by tag or by the name
     * of their forum, narrowed by the filters.
     */
    static Specification<ForumThread> threads(String pattern, Long categoryId, SearchFilters filters) {
        return (root, query, cb) -> {
            Join<ForumThread, Category> category;
            if (isCount(query.getResultType())) {
                category = root.join("category");
            } else {
                root.fetch("author");
                category = asJoin(root.fetch("category", JoinType.INNER));
            }
            List<Predicate> where = new ArrayList<>();
            where.add(cb.isFalse(root.get("deleted")));
            where.add(cb.isFalse(root.get("awaitingReview")));
            Subquery<Long> tagged = query.subquery(Long.class);
            Root<ThreadTag> threadTag = tagged.from(ThreadTag.class);
            tagged.select(threadTag.get("id")).where(
                    cb.equal(threadTag.get("thread"), root),
                    cb.or(cb.like(cb.lower(threadTag.get("tag").get("title")), pattern),
                            cb.like(cb.lower(threadTag.get("tag").get("slug")), pattern)));
            Subquery<Long> aliased = query.subquery(Long.class);
            Root<TagAlias> alias = aliased.from(TagAlias.class);
            Root<ThreadTag> aliasLink = aliased.from(ThreadTag.class);
            aliased.select(alias.get("id")).where(
                    cb.equal(aliasLink.get("thread"), root),
                    cb.equal(aliasLink.get("tag"), alias.get("tag")),
                    cb.like(cb.lower(alias.get("slug")), pattern));
            where.add(cb.or(cb.like(cb.lower(root.get("title")), pattern),
                    cb.exists(tagged),
                    cb.exists(aliased),
                    cb.like(cb.lower(category.get("name")), pattern)));
            if (categoryId != null) {
                where.add(cb.equal(category.get("id"), categoryId));
            }
            if (filters.since() != null) {
                where.add(cb.greaterThanOrEqualTo(root.get("lastPostAt"), filters.since()));
            }
            return cb.and(where.toArray(Predicate[]::new));
        };
    }

    /**
     * Messages whose text matches, in visible threads and out of the
     * quarantine, narrowed by forum and time window.
     */
    static Specification<Post> posts(String pattern, Long categoryId, SearchFilters filters) {
        return (root, query, cb) -> {
            Join<Post, ForumThread> thread;
            Join<ForumThread, Category> category;
            if (isCount(query.getResultType())) {
                thread = root.join("thread");
                category = thread.join("category");
            } else {
                root.fetch("author");
                thread = asJoin(root.fetch("thread", JoinType.INNER));
                category = asJoin(thread.fetch("category", JoinType.INNER));
            }
            List<Predicate> where = new ArrayList<>();
            where.add(cb.isFalse(thread.get("deleted")));
            where.add(cb.isFalse(root.get("quarantined")));
            where.add(cb.like(cb.lower(root.get("content")), pattern));
            if (categoryId != null) {
                where.add(cb.equal(category.get("id"), categoryId));
            }
            if (filters.since() != null) {
                where.add(cb.greaterThanOrEqualTo(root.get("createdAt"), filters.since()));
            }
            return cb.and(where.toArray(Predicate[]::new));
        };
    }

    /** Thread ordering for the public order key. */
    static Sort threadSort(String order) {
        return switch (order) {
            case "oldest" -> Sort.by(Sort.Direction.ASC, "lastPostAt");
            case "replies" -> Sort.by(Sort.Order.desc("replyCount"), Sort.Order.desc("lastPostAt"));
            default -> Sort.by(Sort.Direction.DESC, "lastPostAt");
        };
    }

    /** Message ordering: messages have no reply count, so "replies" falls back to newest. */
    static Sort postSort(String order) {
        return "oldest".equals(order) ? Sort.by(Sort.Direction.ASC, "createdAt")
                : Sort.by(Sort.Direction.DESC, "createdAt");
    }

    private static boolean isCount(Class<?> resultType) {
        return resultType == Long.class || resultType == long.class;
    }

    /** A JPA fetch is a join underneath; the cast is how Criteria lets a fetch take part in the WHERE. */
    @SuppressWarnings("unchecked")
    private static <X, Y> Join<X, Y> asJoin(Fetch<X, Y> fetch) {
        return (Join<X, Y>) fetch;
    }
}
