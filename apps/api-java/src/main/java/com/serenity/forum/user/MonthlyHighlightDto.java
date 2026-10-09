package com.serenity.forum.user;

/**
 * A member who contributed visibly during the current UTC calendar month.
 * Posts carry more weight than received reactions so a short, helpful reply
 * cannot be drowned out by a single popular message.
 *
 * @param period current UTC month in {@code yyyy-MM} form
 * @param member public member card
 * @param posts visible messages authored during the month
 * @param reactions reactions received by those messages during the month
 * @param score deterministic display score ({@code posts * 3 + reactions})
 */
public record MonthlyHighlightDto(String period, MemberCardDto member, long posts, long reactions, long score) {
}
