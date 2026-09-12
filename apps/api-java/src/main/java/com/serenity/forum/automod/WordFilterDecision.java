package com.serenity.forum.automod;

/**
 * A message matched at least one enabled rule. The action applied is the
 * strictest of every rule that fired, so a single BLOCK always wins.
 *
 * @param action          what must happen to the message
 * @param matchedPattern  the rule that produced that action, for the audit trail
 */
public record WordFilterDecision(WordFilterAction action, String matchedPattern) {
}
