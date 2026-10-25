# Esquema de la base de datos de Serenity Forum

> **GENERADO AUTOMÁTICAMENTE por `tools/schema-map` — no editar a mano.**
> Regenera con:
> `PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map markdown --out docs/SCHEMA.md`

**57 migraciones (última V57) · 56 tablas de aplicación (+26 sombra `_aud`) · 698 columnas · 76 claves foráneas · 52 índices**

```mermaid
erDiagram
    bans ||--o{ appeals : "ban_id"
    users ||--o{ appeals : "user_id"
    users ||--o{ appeals : "assigned_to_id"
    users ||--o{ bans : "user_id"
    users ||--o{ bans : "issued_by_id"
    users ||--o{ bans : "lifted_by_id"
    users ||--o{ bookmarks : "user_id"
    forum_threads ||--|{ bookmarks : "thread_id"
    categories ||--o{ categories : "parent_id"
    users ||--o{ community_events : "organizer_id"
    conversations ||--o{ conversation_messages : "conversation_id"
    users ||--o{ conversation_messages : "author_id"
    conversations ||--o{ conversation_participants : "conversation_id"
    users ||--o{ conversation_participants : "user_id"
    users ||--o{ conversations : "created_by_id"
    users ||--o{ email_digest_subscriptions : "user_id"
    categories ||--o{ forum_resources : "category_id"
    users ||--o{ forum_resources : "author_id"
    categories ||--o{ forum_threads : "category_id"
    users ||--o{ forum_threads : "author_id"
    posts ||--o{ forum_threads : "best_answer_post_id"
    thread_prefixes ||--o{ forum_threads : "prefix_id"
    users ||--o{ member_notes : "user_id"
    users ||--o{ member_notes : "author_id"
    users ||--o{ moderation_log : "moderator_id"
    users ||--o{ notifications : "recipient_id"
    users ||--o{ notifications : "actor_id"
    users ||--|{ passkey_credentials : "user_id"
    polls ||--|{ poll_options : "poll_id"
    users ||--o{ poll_votes : "user_id"
    poll_options ||--|{ poll_votes : "option_id"
    polls ||--|{ poll_votes : "poll_id"
    forum_threads ||--|{ polls : "thread_id"
    posts ||--|{ post_edit_history : "post_id"
    users ||--o{ post_edit_history : "editor_id"
    posts ||--o{ post_reactions : "post_id"
    users ||--o{ post_reactions : "user_id"
    posts ||--o{ post_thanks : "post_id"
    users ||--o{ post_thanks : "user_id"
    forum_threads ||--o{ posts : "thread_id"
    users ||--o{ posts : "author_id"
    profile_posts ||--o{ profile_post_likes : "post_id"
    users ||--o{ profile_post_likes : "user_id"
    users ||--o{ profile_posts : "owner_id"
    users ||--o{ profile_posts : "author_id"
    users ||--o{ push_subscriptions : "user_id"
    users ||--o{ reports : "reporter_id"
    users ||--o{ reports : "handled_by_id"
    posts ||--|{ reports : "post_id"
    profile_posts ||--|{ reports : "profile_post_id"
    users ||--o{ safety_signals : "user_id"
    users ||--o{ safety_signals : "reporter_id"
    users ||--o{ safety_signals : "reviewed_by_id"
    posts ||--|{ search_post_terms : "post_id"
    forum_threads ||--|{ search_thread_terms : "thread_id"
    tags ||--|{ tag_aliases : "tag_id"
    tags ||--|{ tag_watches : "tag_id"
    users ||--o{ tag_watches : "user_id"
    forum_threads ||--|{ thread_tags : "thread_id"
    tags ||--|{ thread_tags : "tag_id"
    forum_threads ||--|{ thread_watches : "thread_id"
    users ||--o{ thread_watches : "user_id"
    users ||--o{ user_follows : "follower_id"
    users ||--o{ user_follows : "followed_id"
    users ||--|{ user_ignores : "ignorer_id"
    users ||--|{ user_ignores : "ignored_id"
    users ||--o{ user_isolations : "user_id"
    users ||--o{ user_isolations : "target_id"
    users ||--o{ user_isolations : "issued_by_id"
    users ||--o{ user_permissions : "user_id"
    users ||--o{ user_settings : "user_id"
    users ||--o{ user_trophies : "user_id"
    trophy_definitions ||--o{ user_trophies : "definition_id"
    users ||--o{ user_warnings : "user_id"
    users ||--o{ user_warnings : "issued_by_id"
    users ||--o{ word_filters : "created_by"
```

## `appeals` — 15 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `ban_id` | BIGINT | no | — |
| `user_id` | BIGINT | no | — |
| `message` | VARCHAR(1000) | no | — |
| `status` | VARCHAR(10) | no | — |
| `assigned_to_id` | BIGINT | sí | — |
| `resolution_note` | VARCHAR(400) | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `resolved_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `ban_id` → `bans` (`id`)
- `user_id` → `users` (`id`)
- `assigned_to_id` → `users` (`id`)

Índices:
- idx_appeals_status ON (status)

## `audit_log` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `actor` | VARCHAR(120) | no | — |
| `action` | VARCHAR(60) | no | — |
| `detail` | VARCHAR(400) | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Índices:
- idx_audit_log_created ON (created_at)

## `bans` — 15 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | — |
| `issued_by_id` | BIGINT | no | — |
| `reason` | VARCHAR(400) | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `expires_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `lifted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `lifted_by_id` | BIGINT | sí | — |
| `lift_note` | VARCHAR(400) | sí | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `issued_by_id` → `users` (`id`)
- `lifted_by_id` → `users` (`id`)

Índices:
- idx_bans_user ON (user_id)
- idx_bans_lifted ON (lifted_at)

## `bookmarks` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | UNICA |
| `thread_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `thread_id` → `forum_threads` (`id`), al borrar: CASCADE

Índices:
- idx_bookmarks_user ON (user_id, created_at)

## `categories` — 13 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `slug` | VARCHAR(60) | no | UNICA |
| `name` | VARCHAR(80) | no | — |
| `description` | VARCHAR(400) | sí | — |
| `position` | INT | no | por defecto `0` |
| `parent_id` | BIGINT | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `parent_id` → `categories` (`id`)

## `community_events` — 17 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `public_key` | VARCHAR(36) | no | UNICA |
| `organizer_id` | BIGINT | no | — |
| `title` | VARCHAR(150) | no | — |
| `description` | VARCHAR(4000) | no | — |
| `starts_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `ends_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `location` | VARCHAR(200) | sí | — |
| `meeting_url` | VARCHAR(500) | sí | — |
| `cancelled` | BOOLEAN | no | por defecto `FALSE` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `organizer_id` → `users` (`id`)

Índices:
- idx_community_events_dates ON (starts_at, ends_at, deleted)
- idx_community_events_organizer ON (organizer_id)

## `conversation_messages` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `conversation_id` | BIGINT | no | — |
| `author_id` | BIGINT | no | — |
| `body` | VARCHAR(5000) | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `conversation_id` → `conversations` (`id`)
- `author_id` → `users` (`id`)

Índices:
- idx_messages_conversation ON (conversation_id, id)
- idx_conversation_messages_deleted ON (deleted, deleted_at)

## `conversation_participants` — 13 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `conversation_id` | BIGINT | no | UNICA |
| `user_id` | BIGINT | no | UNICA |
| `joined_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `last_read_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `left_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `conversation_id` → `conversations` (`id`)
- `user_id` → `users` (`id`)

Índices:
- idx_participants_inbox ON (user_id, left_at)

## `conversations` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `title` | VARCHAR(150) | no | — |
| `created_by_id` | BIGINT | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `last_message_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |
| `public_key` | VARCHAR(36) | no | UNICA |

Relaciones:
- `created_by_id` → `users` (`id`)

## `email_digest_subscriptions` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | UNICA |
| `confirmed_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `last_sent_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)

Índices:
- idx_email_digest_subscriptions_due ON (deleted, confirmed_at, last_sent_at)

## `forum_resources` — 16 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `public_key` | VARCHAR(36) | no | UNICA |
| `category_id` | BIGINT | no | — |
| `author_id` | BIGINT | no | — |
| `title` | VARCHAR(150) | no | — |
| `summary` | VARCHAR(400) | no | — |
| `body` | VARCHAR(12000) | no | — |
| `external_url` | VARCHAR(500) | sí | — |
| `position` | INTEGER | no | por defecto `0` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `category_id` → `categories` (`id`)
- `author_id` → `users` (`id`)

Índices:
- idx_forum_resources_category_order ON (category_id, position, updated_at, deleted)
- idx_forum_resources_author ON (author_id)

## `forum_threads` — 20 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `category_id` | BIGINT | no | — |
| `author_id` | BIGINT | no | — |
| `title` | VARCHAR(150) | no | — |
| `sticky` | BOOLEAN | no | por defecto `FALSE` |
| `locked` | BOOLEAN | no | por defecto `FALSE` |
| `view_count` | BIGINT | no | por defecto `0` |
| `reply_count` | BIGINT | no | por defecto `0` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `last_post_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `best_answer_post_id` | BIGINT | sí | — |
| `prefix_id` | BIGINT | sí | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |
| `public_key` | VARCHAR(36) | no | UNICA |
| `awaiting_review` | BOOLEAN | no | por defecto `FALSE` |

Relaciones:
- `category_id` → `categories` (`id`)
- `author_id` → `users` (`id`)
- `best_answer_post_id` → `posts` (`id`)
- `prefix_id` → `thread_prefixes` (`id`)

Índices:
- idx_threads_category ON (category_id, sticky DESC, last_post_at DESC)
- idx_threads_last_post ON (last_post_at DESC)
- idx_threads_deleted ON (deleted, deleted_at)

## `forum_visits` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK |
| `user_id` | BIGINT | no | UNICA |
| `category_slug` | VARCHAR(60) | no | UNICA |
| `visited_at` | TIMESTAMP | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Índices:
- idx_forum_visits_user ON (user_id)

## `invite_codes` — 15 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `code` | VARCHAR(32) | no | UNICA |
| `note` | VARCHAR(200) | sí | — |
| `created_by_name` | VARCHAR(20) | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `expires_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `used_by` | VARCHAR(20) | sí | — |
| `used_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `revoked` | BOOLEAN | no | por defecto `FALSE` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

## `member_notes` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK |
| `user_id` | BIGINT | no | — |
| `author_id` | BIGINT | no | — |
| `note` | VARCHAR(1000) | no | — |
| `created_at` | TIMESTAMP | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `author_id` → `users` (`id`)

Índices:
- idx_member_notes_user ON (user_id, created_at DESC)

## `moderation_log` — 13 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `moderator_id` | BIGINT | no | — |
| `action` | VARCHAR(30) | no | — |
| `target_type` | VARCHAR(20) | no | — |
| `target_label` | VARCHAR(200) | no | — |
| `detail` | VARCHAR(400) | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `moderator_id` → `users` (`id`)

## `mood_entries` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK |
| `user_id` | BIGINT | no | UNICA |
| `entry_date` | DATE | no | UNICA |
| `mood` | INT | no | — |
| `note` | VARCHAR(500) | sí | — |
| `created_at` | TIMESTAMP | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Índices:
- idx_mood_user_date ON (user_id, entry_date DESC)

## `notifications` — 18 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `recipient_id` | BIGINT | no | — |
| `actor_id` | BIGINT | sí | — |
| `type` | VARCHAR(30) | no | — |
| `thread_id` | BIGINT | sí | — |
| `thread_title` | VARCHAR(150) | sí | — |
| `message` | VARCHAR(300) | no | — |
| `read_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |
| `post_id` | BIGINT | sí | — |
| `template` | VARCHAR(300) | sí | — |
| `args` | VARCHAR(600) | sí | — |

Relaciones:
- `recipient_id` → `users` (`id`)
- `actor_id` → `users` (`id`)

Índices:
- idx_notifications_recipient ON (recipient_id, created_at)
- idx_notifications_deleted ON (deleted, deleted_at)

## `passkey_credentials` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | — |
| `credential_id` | VARCHAR(1400) | no | UNICA |
| `public_key` | VARCHAR(1024) | no | — |
| `algorithm` | INTEGER | no | — |
| `sign_count` | BIGINT | no | por defecto `0` |
| `label` | VARCHAR(60) | no | — |
| `transports` | VARCHAR(120) | sí | — |
| `aaguid` | VARCHAR(32) | sí | — |
| `user_verified` | BOOLEAN | no | por defecto `FALSE` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `last_used_at` | TIMESTAMP WITH TIME ZONE | sí | — |

Relaciones:
- `user_id` → `users` (`id`), al borrar: CASCADE

Índices:
- idx_passkey_credentials_user ON (user_id)

## `poll_options` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `poll_id` | BIGINT | no | — |
| `label` | VARCHAR(120) | no | — |
| `position` | INT | no | por defecto `0` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `poll_id` → `polls` (`id`), al borrar: CASCADE

## `poll_votes` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `poll_id` | BIGINT | no | UNICA |
| `option_id` | BIGINT | no | — |
| `user_id` | BIGINT | no | UNICA |
| `voted_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `option_id` → `poll_options` (`id`), al borrar: CASCADE
- `poll_id` → `polls` (`id`), al borrar: CASCADE

## `polls` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `thread_id` | BIGINT | no | UNICA |
| `question` | VARCHAR(200) | no | — |
| `closed` | BOOLEAN | no | por defecto `FALSE` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `thread_id` → `forum_threads` (`id`), al borrar: CASCADE

## `post_edit_history` — 13 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `post_id` | BIGINT | no | — |
| `editor_id` | BIGINT | no | — |
| `previous_content` | TEXT | no | — |
| `edit_reason` | VARCHAR(200) | sí | — |
| `edited_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `post_id` → `posts` (`id`), al borrar: CASCADE
- `editor_id` → `users` (`id`)

## `post_reactions` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `post_id` | BIGINT | no | UNICA |
| `user_id` | BIGINT | no | UNICA |
| `type` | VARCHAR(20) | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `post_id` → `posts` (`id`)
- `user_id` → `users` (`id`)

Índices:
- idx_reactions_post ON (post_id)

## `post_thanks` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `post_id` | BIGINT | no | UNICA |
| `user_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `post_id` → `posts` (`id`)
- `user_id` → `users` (`id`)

Índices:
- idx_post_thanks_post ON (post_id)

## `posts` — 20 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `thread_id` | BIGINT | no | — |
| `author_id` | BIGINT | no | — |
| `content` | VARCHAR(20000) | no | — |
| `like_count` | INT | no | por defecto `0` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `pinned` | BOOLEAN | no | por defecto `FALSE` |
| `pinned_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `edit_count` | INT | no | por defecto `0` |
| `edit_reason` | VARCHAR(200) | sí | — |
| `sensitive_content` | BOOLEAN | no | por defecto `FALSE` |
| `quarantined` | BOOLEAN | no | por defecto `FALSE` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |
| `public_key` | VARCHAR(36) | no | UNICA |
| `thanks_count` | BIGINT | no | por defecto `0` |

Relaciones:
- `thread_id` → `forum_threads` (`id`)
- `author_id` → `users` (`id`)

Índices:
- idx_posts_thread ON (thread_id, created_at)
- idx_posts_author ON (author_id, created_at DESC)
- idx_posts_deleted ON (deleted, deleted_at)

## `profile_post_comment_likes` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `comment_id` | BIGINT | no | UNICA |
| `user_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

## `profile_post_comments` — 13 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `post_id` | BIGINT | no | — |
| `author_id` | BIGINT | no | — |
| `body` | VARCHAR(500) | no | — |
| `like_count` | BIGINT | no | por defecto `0` |
| `created_at` | TIMESTAMP | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |
| `public_key` | VARCHAR(36) | no | UNICA |

Índices:
- idx_profile_comments_deleted ON (deleted, deleted_at)

## `profile_post_likes` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `post_id` | BIGINT | no | UNICA |
| `user_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `post_id` → `profile_posts` (`id`)
- `user_id` → `users` (`id`)

## `profile_posts` — 13 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `owner_id` | BIGINT | no | — |
| `author_id` | BIGINT | no | — |
| `body` | VARCHAR(1000) | no | — |
| `like_count` | BIGINT | no | por defecto `0` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |
| `public_key` | VARCHAR(36) | no | UNICA |

Relaciones:
- `owner_id` → `users` (`id`)
- `author_id` → `users` (`id`)

Índices:
- idx_profile_posts_owner ON (owner_id, id)
- idx_profile_posts_deleted ON (deleted, deleted_at)

## `push_subscriptions` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | — |
| `endpoint` | VARCHAR(2048) | no | UNICA |
| `p256dh` | VARCHAR(200) | no | — |
| `auth` | VARCHAR(100) | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)

Índices:
- idx_push_subscriptions_user ON (user_id, deleted)

## `reports` — 17 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `post_id` | BIGINT | sí | — |
| `reporter_id` | BIGINT | no | — |
| `reason` | VARCHAR(400) | no | — |
| `status` | VARCHAR(12) | no | — |
| `resolution_note` | VARCHAR(400) | sí | — |
| `handled_by_id` | BIGINT | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `handled_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `category` | VARCHAR(20) | no | por defecto `'RULE_BREAK'` |
| `profile_post_id` | BIGINT | sí | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `reporter_id` → `users` (`id`)
- `handled_by_id` → `users` (`id`)
- `post_id` → `posts` (`id`), al borrar: SET NULL
- `profile_post_id` → `profile_posts` (`id`), al borrar: SET NULL

Índices:
- idx_reports_status ON (status)
- idx_reports_profile_post ON (profile_post_id)
- idx_reports_deleted ON (deleted, deleted_at)

## `revinfo` — 4 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `rev` | BIGINT | no | por defecto `IDENTITY` |
| `member_id` | BIGINT | sí | — |
| `revtimestamp` | BIGINT | no | — |
| `username` | CHARACTER VARYING(20) | no | — |

## `safety_signals` — 21 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `public_key` | VARCHAR(36) | no | UNICA |
| `user_id` | BIGINT | no | — |
| `source` | VARCHAR(20) | no | — |
| `severity` | VARCHAR(10) | no | — |
| `content_type` | VARCHAR(20) | no | — |
| `post_id` | BIGINT | sí | — |
| `profile_post_id` | BIGINT | sí | — |
| `profile_comment_id` | BIGINT | sí | — |
| `thread_id` | BIGINT | sí | — |
| `matched_terms` | VARCHAR(400) | sí | — |
| `reporter_id` | BIGINT | sí | — |
| `reporter_note` | VARCHAR(400) | sí | — |
| `status` | VARCHAR(12) | no | por defecto `'OPEN'` |
| `outcome` | VARCHAR(20) | sí | — |
| `review_note` | VARCHAR(1000) | sí | — |
| `reviewed_by_id` | BIGINT | sí | — |
| `reviewed_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `assessed_by` | VARCHAR(40) | sí | — |
| `assessment_note` | VARCHAR(200) | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `reporter_id` → `users` (`id`)
- `reviewed_by_id` → `users` (`id`)

Índices:
- idx_safety_signals_queue ON (status, severity, created_at)
- idx_safety_signals_user ON (user_id, created_at)
- idx_safety_signals_post ON (post_id)
- idx_safety_signals_profile_post ON (profile_post_id)

## `safety_terms` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `pattern` | VARCHAR(120) | no | — |
| `severity` | VARCHAR(10) | no | — |
| `enabled` | BOOLEAN | no | por defecto `TRUE` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Índices:
- UNIQUE uq_safety_terms_pattern ON (pattern)
- idx_safety_terms_enabled ON (enabled, deleted)

## `search_index_state` — 5 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | SMALLINT | no | — |
| `analyzer_version` | INTEGER | no | — |
| `rebuilt_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `thread_count` | BIGINT | no | — |
| `post_count` | BIGINT | no | — |

## `search_post_terms` — 3 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `post_id` | BIGINT | no | — |
| `term` | VARCHAR(40) | no | — |
| `weight` | SMALLINT | no | — |

Relaciones:
- `post_id` → `posts` (`id`), al borrar: CASCADE

Índices:
- idx_search_post_terms_term ON (term)

## `search_thread_terms` — 4 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `thread_id` | BIGINT | no | — |
| `term` | VARCHAR(40) | no | — |
| `source` | SMALLINT | no | — |
| `weight` | SMALLINT | no | — |

Relaciones:
- `thread_id` → `forum_threads` (`id`), al borrar: CASCADE

Índices:
- idx_search_thread_terms_term ON (term)

## `site_settings` — 9 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `setting_key` | VARCHAR(100) | no | PK |
| `setting_value` | VARCHAR(2000) | sí | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

## `tag_aliases` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `slug` | VARCHAR(60) | no | UNICA |
| `tag_id` | BIGINT | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `tag_id` → `tags` (`id`), al borrar: CASCADE

Índices:
- idx_tag_aliases_tag ON (tag_id)

## `tag_watches` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `tag_id` | BIGINT | no | UNICA |
| `user_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `tag_id` → `tags` (`id`), al borrar: CASCADE
- `user_id` → `users` (`id`)

Índices:
- idx_tag_watches_user ON (user_id)

## `tags` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `slug` | VARCHAR(60) | no | UNICA |
| `title` | VARCHAR(60) | no | — |
| `use_count` | BIGINT | no | por defecto `0` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

## `thread_prefixes` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `prefix_key` | VARCHAR(40) | no | UNICA |
| `title` | VARCHAR(60) | no | — |
| `css_class` | VARCHAR(40) | no | — |
| `display_order` | INT | no | por defecto `0` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

## `thread_tags` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `thread_id` | BIGINT | no | UNICA |
| `tag_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `thread_id` → `forum_threads` (`id`), al borrar: CASCADE
- `tag_id` → `tags` (`id`), al borrar: CASCADE

## `thread_watches` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `thread_id` | BIGINT | no | UNICA |
| `user_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `last_read_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `thread_id` → `forum_threads` (`id`), al borrar: CASCADE
- `user_id` → `users` (`id`)

## `trophy_definitions` — 14 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `code` | VARCHAR(40) | no | UNICA |
| `title` | VARCHAR(60) | no | — |
| `description` | VARCHAR(200) | no | — |
| `points` | INT | no | — |
| `metric` | VARCHAR(20) | no | — |
| `threshold` | BIGINT | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

## `user_follows` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `follower_id` | BIGINT | no | UNICA |
| `followed_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `follower_id` → `users` (`id`)
- `followed_id` → `users` (`id`)

Índices:
- idx_follows_follower ON (follower_id)
- idx_follows_followed ON (followed_id)

## `user_ignores` — 10 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `ignorer_id` | BIGINT | no | UNICA |
| `ignored_id` | BIGINT | no | UNICA |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `ignorer_id` → `users` (`id`), al borrar: CASCADE
- `ignored_id` → `users` (`id`), al borrar: CASCADE

## `user_isolations` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | UNICA |
| `target_id` | BIGINT | no | UNICA |
| `reason` | VARCHAR(400) | sí | — |
| `issued_by_id` | BIGINT | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `target_id` → `users` (`id`)
- `issued_by_id` → `users` (`id`)

## `user_login_ips` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK |
| `username` | VARCHAR(20) | no | — |
| `ip` | VARCHAR(45) | no | — |
| `used_at` | TIMESTAMP | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Índices:
- idx_login_ips_username ON (username)
- idx_login_ips_ip ON (ip)

## `user_permissions` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | UNICA |
| `permission` | VARCHAR(50) | no | UNICA |
| `allowed` | BOOLEAN | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)

## `user_settings` — 22 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | UNICA |
| `show_online` | BOOLEAN | no | por defecto `TRUE` |
| `dm_policy` | VARCHAR(10) | no | por defecto `'EVERYONE'` |
| `wall_policy` | VARCHAR(10) | no | por defecto `'EVERYONE'` |
| `notify_replies` | BOOLEAN | no | por defecto `TRUE` |
| `notify_mentions` | BOOLEAN | no | por defecto `TRUE` |
| `notify_likes` | BOOLEAN | no | por defecto `TRUE` |
| `notify_messages` | BOOLEAN | no | por defecto `TRUE` |
| `notify_follows` | BOOLEAN | no | por defecto `TRUE` |
| `signature_enabled` | BOOLEAN | no | por defecto `TRUE` |
| `cover_style` | VARCHAR(10) | no | por defecto `'AURORA'` |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |
| `quiet_until` | TIMESTAMP WITH TIME ZONE | sí | — |
| `lang` | VARCHAR(5) | sí | — |
| `show_birthday` | BOOLEAN | no | por defecto `TRUE` |

Relaciones:
- `user_id` → `users` (`id`)

## `user_trophies` — 11 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | UNICA |
| `definition_id` | BIGINT | no | UNICA |
| `awarded_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | por defecto `CURRENT_TIMESTAMP` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `definition_id` → `trophy_definitions` (`id`)

## `user_warnings` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `user_id` | BIGINT | no | — |
| `issued_by_id` | BIGINT | no | — |
| `reason` | VARCHAR(300) | no | — |
| `points` | INT | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `user_id` → `users` (`id`)
- `issued_by_id` → `users` (`id`)

Índices:
- idx_warnings_user ON (user_id)

## `users` — 33 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK · por defecto `IDENTITY` |
| `username` | VARCHAR(20) | no | UNICA |
| `email` | VARCHAR(120) | no | UNICA |
| `password_hash` | VARCHAR(100) | no | — |
| `bio` | VARCHAR(500) | sí | — |
| `role` | VARCHAR(10) | no | — |
| `created_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `last_seen_at` | TIMESTAMP WITH TIME ZONE | no | — |
| `post_count` | BIGINT | no | por defecto `0` |
| `likes_received` | BIGINT | no | por defecto `0` |
| `trophy_points` | INT | no | por defecto `0` |
| `banned` | BOOLEAN | no | por defecto `FALSE` |
| `ban_reason` | VARCHAR(300) | sí | — |
| `muted_until` | TIMESTAMP WITH TIME ZONE | sí | — |
| `muted_reason` | VARCHAR(300) | sí | — |
| `location` | VARCHAR(100) | sí | — |
| `signature` | VARCHAR(300) | sí | — |
| `birth_date` | DATE | sí | — |
| `deleted_at` | TIMESTAMP | sí | — |
| `gender` | VARCHAR(10) | sí | — |
| `last_section` | VARCHAR(80) | sí | — |
| `token_version` | INT | no | por defecto `0` |
| `last_ip` | VARCHAR(45) | sí | — |
| `totp_secret` | VARCHAR(64) | sí | — |
| `totp_enabled` | BOOLEAN | no | por defecto `FALSE` |
| `created_by` | BIGINT | sí | — |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_by` | BIGINT | sí | — |
| `avatar_key` | VARCHAR(80) | sí | — |
| `deletion_requested_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `email_verified_at` | TIMESTAMP(6) WITH TIME ZONE | sí | — |

Índices:
- idx_users_deleted ON (deleted, deleted_at)

## `word_filters` — 12 columnas

| Columna | Tipo | Nulo | Extra |
| ------- | ---- | ---- | ----- |
| `id` | BIGINT | no | PK |
| `pattern` | VARCHAR(80) | no | — |
| `action` | VARCHAR(12) | no | — |
| `enabled` | BOOLEAN | no | por defecto `TRUE` |
| `hits` | BIGINT | no | por defecto `0` |
| `created_by` | BIGINT | sí | — |
| `created_at` | TIMESTAMP | no | por defecto `CURRENT_TIMESTAMP` |
| `updated_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `updated_by` | BIGINT | sí | — |
| `deleted` | BOOLEAN | no | por defecto `FALSE` |
| `deleted_at` | TIMESTAMP WITH TIME ZONE | sí | — |
| `deleted_by` | BIGINT | sí | — |

Relaciones:
- `created_by` → `users` (`id`)

Índices:
- UNIQUE uq_word_filters_pattern ON (pattern)
- idx_word_filters_enabled ON (enabled)
