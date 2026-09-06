package com.serenity.forum.presence;

import com.serenity.forum.user.MemberCardDto;

/**
 * A member seen recently, flagged when it belongs to the staff.
 */
public record OnlineMemberDto(MemberCardDto card, boolean staff) {
}
