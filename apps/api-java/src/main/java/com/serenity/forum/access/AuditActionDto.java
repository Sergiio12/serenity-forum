package com.serenity.forum.access;

/**
 * One action code of the security trail with how many events it has produced.
 */
public record AuditActionDto(String action, long count) {
}
