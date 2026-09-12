package com.serenity.forum.trophy;

/**
 * Ordered ladder of member titles, resolved from trophy points exactly like XenForo boards do.
 */
public enum MemberTitle {

    NEW_MEMBER(0, "Nuevo miembro"),
    ACTIVE_MEMBER(15, "Miembro activo"),
    WELL_KNOWN_MEMBER(45, "Miembro conocido"),
    FORUM_VETERAN(90, "Veterano del foro"),
    FORUM_EXPERT(150, "Experto del foro"),
    FORUM_LEGEND(250, "Leyenda del foro");

    private final int requiredPoints;
    private final String displayName;

    MemberTitle(int requiredPoints, String displayName) {
        this.requiredPoints = requiredPoints;
        this.displayName = displayName;
    }

    public int getRequiredPoints() {
        return requiredPoints;
    }

    public String getDisplayName() {
        return displayName;
    }

    /**
     * Resolves the highest title the given amount of trophy points unlocks.
     */
    public static MemberTitle resolve(int trophyPoints) {
        MemberTitle result = NEW_MEMBER;
        for (MemberTitle title : values()) {
            if (trophyPoints >= title.requiredPoints) {
                result = title;
            }
        }
        return result;
    }
}
