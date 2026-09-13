package com.serenity.forum.audit;

/**
 * One entry of the selector of the audit panel: what can be inspected and under
 * which name.
 *
 * @param entity table name, the value the other endpoints expect
 * @param title  human name in the language of the board
 */
public record RecordEntityDto(String entity, String title) {
}
