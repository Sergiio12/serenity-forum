package com.serenity.forum.presence;

import java.util.List;

/**
 * The who-is-online summary: visible members, total and how many are staff.
 */
public record PresenceSummaryDto(List<OnlineMemberDto> members, long total, long staff) {
}
